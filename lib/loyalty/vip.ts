/* ════════════════════════════════════════════════════════════════════════════
 *  VIP tiers (Loyalty Phase 2) — manually assigned by Owner/Admin.
 *  Dependency-free; safe on server and client.
 * ════════════════════════════════════════════════════════════════════════════ */

export type VipTier = "vip" | "trusted" | "verified";

export interface VipDef {
  key: VipTier;
  label: string;
  emoji: string;
  color: string;
}

export const VIP_TIERS: VipDef[] = [
  { key: "vip",      label: "VIP",               emoji: "⭐", color: "#f59e0b" },
  { key: "trusted",  label: "Trusted Buyer",     emoji: "🤝", color: "#10b981" },
  { key: "verified", label: "Verified Customer", emoji: "✔️", color: "#3b82f6" },
];

const VIP_BY_KEY = new Map(VIP_TIERS.map((v) => [v.key, v]));

export function getVipDef(key: string | null | undefined): VipDef | null {
  if (!key) return null;
  return VIP_BY_KEY.get(key as VipTier) ?? null;
}

export function isValidVipTier(key: unknown): key is VipTier {
  return typeof key === "string" && VIP_BY_KEY.has(key as VipTier);
}
