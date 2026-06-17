/**
 * lib/avatars/resolveAvatar.ts
 *
 * Pure resolution of a user's BASE avatar image from the admin-assigned
 * avatar_assignments (Role / VIP / Loyalty), mirroring the Frames priority model.
 *
 * Priority (highest wins):
 *   1. Role     (staff roles only — 'user' never matches a role avatar)
 *   2. VIP tier
 *   3. Loyalty level
 *   4. null → caller falls back to the built-in role artwork
 *
 * Dependency-free — safe on server and client.
 */

export type AvatarAssignment = {
  assignment_type: "role" | "vip" | "loyalty";
  assignment_key: string;
  image_url: string;
};

export function pickAvatarUrl(
  assignments: AvatarAssignment[] | null | undefined,
  opts: { role?: string | null; vipTier?: string | null; loyaltyLevel?: string | null }
): string | null {
  if (!assignments || assignments.length === 0) return null;

  const find = (type: AvatarAssignment["assignment_type"], key: string | null | undefined): string | null =>
    key
      ? assignments.find((a) => a.assignment_type === type && a.assignment_key === key)?.image_url ?? null
      : null;

  const role = opts.role && opts.role !== "user" ? opts.role : null;

  return find("role", role) ?? find("vip", opts.vipTier) ?? find("loyalty", opts.loyaltyLevel) ?? null;
}
