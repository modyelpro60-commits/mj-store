import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Shared protection for user-mutation endpoints (set-status / set-role /
 * set-vip / set-verified). Enforces:
 *   • The Owner account is absolutely protected — only the Owner may act on it,
 *     and even then it can never be suspended/banned/demoted (route-specific).
 *   • Hierarchy — a non-owner actor may only modify users STRICTLY below their
 *     own position. Peers and superiors are protected.
 */

const LEGACY_POSITION: Record<string, number> = {
  owner: 100, admin: 80, moderator: 60, helper: 40, user: 10,
};

export type TargetRank = { slug: string; position: number; isOwner: boolean };

export async function loadTargetRank(
  db: SupabaseClient,
  userId: string
): Promise<TargetRank | null> {
  const { data: prof } = await db
    .from("profiles")
    .select("role, role_id")
    .eq("id", userId)
    .maybeSingle();
  if (!prof) return null;

  const rawSlug = ((): string => {
    const v = (typeof prof.role === "string" ? prof.role : "user").trim().toLowerCase();
    return v === "customer" || v === "member" ? "user" : (v || "user");
  })();

  let slug = rawSlug;
  let position = LEGACY_POSITION[rawSlug] ?? 50;

  const base = db.from("roles").select("slug, position");
  const { data: roleRow } = prof.role_id
    ? await base.eq("id", prof.role_id as string).maybeSingle()
    : await base.eq("slug", rawSlug).maybeSingle();
  if (roleRow) {
    slug = (roleRow as { slug?: string }).slug ?? rawSlug;
    const pos = (roleRow as { position?: number }).position;
    if (typeof pos === "number") position = pos;
  }

  return { slug, position, isOwner: slug === "owner" };
}

/**
 * Returns an error message if `actor` may NOT modify `target`, else null.
 * Owner-on-owner is allowed here (returns null) — the caller still applies its
 * own rule (e.g. "owner cannot be suspended/demoted") on top.
 */
export function guardTargetModification(
  actor: { role: string; position: number },
  target: TargetRank
): string | null {
  if (target.isOwner) {
    if (actor.role !== "owner") {
      return "The Owner account is protected and cannot be modified.";
    }
    return null;
  }
  if (actor.role === "owner") return null;
  if (actor.position <= target.position) {
    return "You cannot modify a user at or above your own rank.";
  }
  return null;
}
