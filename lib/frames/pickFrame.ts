/**
 * lib/frames/pickFrame.ts
 *
 * Pure, client-safe resolution of an avatar FRAME from the rule-based
 * frame_assignments dataset (Role / VIP / Loyalty). Mirrors the base-avatar
 * resolver (lib/avatars/resolveAvatar) so <UserAvatar/> can pick a frame from
 * props it already receives, with a single shared /api/frames fetch.
 *
 * Per-user overrides (user_frames) are resolved server-side via
 * lib/frames/resolveFrame.ts — they are intentionally NOT handled here, because
 * the global client component renders by role/vip/loyalty only.
 *
 * Priority (highest wins): Role (staff only) → VIP tier → Loyalty level → null.
 */

export type FrameRule = {
  assignment_type: "role" | "vip" | "loyalty";
  assignment_key: string;
  slug: string;
  image_url: string | null;
  rarity: string;
  frame_type: string;
};

export function pickFrameRule(
  rules: FrameRule[] | null | undefined,
  opts: { role?: string | null; vipTier?: string | null; loyaltyLevel?: string | null }
): FrameRule | null {
  if (!rules || rules.length === 0) return null;

  const find = (type: FrameRule["assignment_type"], key: string | null | undefined): FrameRule | null =>
    key ? rules.find((r) => r.assignment_type === type && r.assignment_key === key) ?? null : null;

  const role = opts.role && opts.role !== "user" ? opts.role : null;

  return find("role", role) ?? find("vip", opts.vipTier) ?? find("loyalty", opts.loyaltyLevel) ?? null;
}
