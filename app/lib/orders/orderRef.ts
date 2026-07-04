import { randomBytes } from "crypto";

/**
 * Generate a collision-resistant, non-enumerable order reference.
 *
 * Format: `ORD-<base36 timestamp>-<6 hex random>`.
 * The timestamp keeps refs roughly sortable; the crypto-random suffix makes
 * collisions astronomically unlikely and the ref unguessable (so it can't be
 * enumerated to probe other customers' orders).
 */
export function generateOrderRef(): string {
  const ts = Date.now().toString(36).toUpperCase();
  const rand = randomBytes(3).toString("hex").toUpperCase(); // 6 hex chars
  return `ORD-${ts}-${rand}`;
}
