/* ════════════════════════════════════════════════════════════════════════════
 *  Customer Levels (Loyalty)
 *  Levels are AUTOMATIC and based ONLY on the number of COMPLETED orders.
 *  Thresholds default here but can be overridden from the DB (admin-configurable)
 *  via the optional `thresholds` argument. Presentation (label/emoji/color) is
 *  static. Dependency-free — safe to import on server and client.
 * ════════════════════════════════════════════════════════════════════════════ */

export type CustomerLevelKey =
  | "bronze" | "silver" | "gold" | "platinum" | "diamond" | "elite";

export interface CustomerLevelDef {
  key: CustomerLevelKey;
  label: string;
  emoji: string;
  color: string;
  minCompletedOrders: number; // default threshold (DB can override)
}

/** Ordered low → high. Default thresholds (completed orders). */
export const CUSTOMER_LEVELS: CustomerLevelDef[] = [
  { key: "bronze",   label: "Bronze",   emoji: "🥉", color: "#b45309", minCompletedOrders: 0 },
  { key: "silver",   label: "Silver",   emoji: "⚪", color: "#94a3b8", minCompletedOrders: 5 },
  { key: "gold",     label: "Gold",     emoji: "🥇", color: "#f59e0b", minCompletedOrders: 15 },
  { key: "platinum", label: "Platinum", emoji: "💠", color: "#22d3ee", minCompletedOrders: 30 },
  { key: "diamond",  label: "Diamond",  emoji: "💎", color: "#60a5fa", minCompletedOrders: 60 },
  { key: "elite",    label: "Elite",    emoji: "👑", color: "#a855f7", minCompletedOrders: 100 },
];

const LEVEL_BY_KEY = new Map(CUSTOMER_LEVELS.map((l) => [l.key, l]));

/** Optional DB threshold overrides: { silver: 5, gold: 15, ... }. */
export type ThresholdMap = Partial<Record<CustomerLevelKey, number>>;

function thresholdFor(def: CustomerLevelDef, thresholds?: ThresholdMap): number {
  const v = thresholds?.[def.key];
  return typeof v === "number" && Number.isFinite(v) ? v : def.minCompletedOrders;
}

/** Highest tier whose completed-orders threshold is satisfied. */
export function computeCustomerLevel(completedOrders: number, thresholds?: ThresholdMap): CustomerLevelDef {
  const n = Math.max(0, Number(completedOrders) || 0);
  let current = CUSTOMER_LEVELS[0];
  for (const l of CUSTOMER_LEVELS) {
    if (n >= thresholdFor(l, thresholds)) current = l;
  }
  return current;
}

export function getLevelDef(key: string | null | undefined): CustomerLevelDef {
  return (key && LEVEL_BY_KEY.get(key as CustomerLevelKey)) || CUSTOMER_LEVELS[0];
}

/** The next tier above the current one, or null if already at the top. */
export function nextCustomerLevel(current: CustomerLevelKey): CustomerLevelDef | null {
  const idx = CUSTOMER_LEVELS.findIndex((l) => l.key === current);
  return idx >= 0 && idx < CUSTOMER_LEVELS.length - 1 ? CUSTOMER_LEVELS[idx + 1] : null;
}

/** Progress (0–1) from the current tier floor toward the next tier floor. */
export function levelProgress(completedOrders: number, thresholds?: ThresholdMap): number {
  const n = Math.max(0, Number(completedOrders) || 0);
  const current = computeCustomerLevel(n, thresholds);
  const next = nextCustomerLevel(current.key);
  if (!next) return 1;
  const floor = thresholdFor(current, thresholds);
  const ceil = thresholdFor(next, thresholds);
  if (ceil <= floor) return 1;
  return Math.max(0, Math.min(1, (n - floor) / (ceil - floor)));
}
