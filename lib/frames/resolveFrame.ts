/**
 * lib/frames/resolveFrame.ts
 *
 * Server-side helpers for resolving a user's active frame and badges.
 * Called from API routes — never imported in client components.
 *
 * Priority order (highest wins):
 *   1. Manual user override  (user_frames table)
 *   2. Role-based assignment (frame_assignments WHERE type='role')
 *   3. VIP tier assignment   (frame_assignments WHERE type='vip')
 *   4. Loyalty level         (frame_assignments WHERE type='loyalty')
 */

import type { SupabaseClient } from "@supabase/supabase-js";

// ─── Shared types ─────────────────────────────────────────────────────────────

export type FrameDef = {
  id: number;
  name: string;
  slug: string;
  image_url: string | null;
  preview_url: string | null;
  frame_type: "static" | "animated";
  category: string;
  rarity: string;
};

export type BadgeDef = {
  id: number;
  name: string;
  slug: string;
  icon_url: string | null;
  description: string | null;
  color: string;
};

// ─── Internal helpers ─────────────────────────────────────────────────────────

const FRAME_SELECT =
  "id, name, slug, image_url, preview_url, frame_type, category, rarity";

async function fetchActiveFrame(
  db: SupabaseClient,
  frameId: number
): Promise<FrameDef | null> {
  const { data } = await db
    .from("frames")
    .select(FRAME_SELECT)
    .eq("id", frameId)
    .eq("is_active", true)
    .maybeSingle();
  return (data as FrameDef | null) ?? null;
}

async function getAssignedFrameId(
  db: SupabaseClient,
  type: "loyalty" | "vip" | "role",
  key: string
): Promise<number | null> {
  const { data } = await db
    .from("frame_assignments")
    .select("frame_id")
    .eq("assignment_type", type)
    .eq("assignment_key", key)
    .maybeSingle();
  return (data as { frame_id: number } | null)?.frame_id ?? null;
}

// ─── Public API ───────────────────────────────────────────────────────────────

/**
 * Resolve the single active frame a user should display.
 * Returns null when no frame is configured anywhere in the priority chain.
 */
export async function resolveUserFrame(
  db: SupabaseClient,
  userId: string,
  opts: {
    role: string;
    vip_tier: string | null;
    loyalty_level: string | null; // canonical key: "bronze" | "silver" | …
  }
): Promise<FrameDef | null> {
  // ── 1. Manual user override ──────────────────────────────────────────────
  const { data: uf } = await db
    .from("user_frames")
    .select("frame_id")
    .eq("user_id", userId)
    .maybeSingle();

  if (uf?.frame_id) {
    const frame = await fetchActiveFrame(db, (uf as { frame_id: number }).frame_id);
    if (frame) return frame;
  }

  // ── 2. Role assignment ───────────────────────────────────────────────────
  if (opts.role && opts.role !== "user") {
    const fid = await getAssignedFrameId(db, "role", opts.role);
    if (fid) {
      const frame = await fetchActiveFrame(db, fid);
      if (frame) return frame;
    }
  }

  // ── 3. VIP tier ──────────────────────────────────────────────────────────
  if (opts.vip_tier) {
    const fid = await getAssignedFrameId(db, "vip", opts.vip_tier);
    if (fid) {
      const frame = await fetchActiveFrame(db, fid);
      if (frame) return frame;
    }
  }

  // ── 4. Loyalty level ─────────────────────────────────────────────────────
  if (opts.loyalty_level) {
    const fid = await getAssignedFrameId(db, "loyalty", opts.loyalty_level);
    if (fid) {
      const frame = await fetchActiveFrame(db, fid);
      if (frame) return frame;
    }
  }

  return null;
}

/**
 * Fetch all active badges assigned to a user, ordered by assignment date.
 */
export async function getUserBadges(
  db: SupabaseClient,
  userId: string
): Promise<BadgeDef[]> {
  const { data } = await db
    .from("user_badges")
    .select("assigned_at, badges(id, name, slug, icon_url, description, color, is_active)")
    .eq("user_id", userId)
    .order("assigned_at", { ascending: true });

  if (!data) return [];

  return (data as unknown as Array<{ badges: (BadgeDef & { is_active: boolean }) | null }>)
    .filter((row) => row.badges?.is_active)
    .map((row) => ({
      id:          row.badges!.id,
      name:        row.badges!.name,
      slug:        row.badges!.slug,
      icon_url:    row.badges!.icon_url,
      description: row.badges!.description,
      color:       row.badges!.color,
    }));
}
