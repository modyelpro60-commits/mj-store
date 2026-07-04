/**
 * Escape a user-supplied value before embedding it in a PostgREST `.or()` /
 * `.filter()` string (e.g. `col.ilike.%value%`).
 *
 * The `.or()` grammar uses `,` to separate conditions and `()` to group /
 * embed, so an un-escaped value like `x,role.eq.owner` would inject an extra
 * condition. We strip the structural metacharacters and the `ilike` wildcards
 * (`%`, `*`) so the term is matched literally. Length is also bounded.
 */
export function sanitizeOrValue(input: string, maxLen = 100): string {
  return input
    .slice(0, maxLen)
    .replace(/[,()*%\\]/g, " ")
    .trim();
}
