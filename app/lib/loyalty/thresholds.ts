import type { ThresholdMap } from "../../../lib/loyalty/levels";

/**
 * Loads admin-configured loyalty thresholds from the DB.
 * Returns an empty map (→ code defaults are used) if the table is missing or empty,
 * so the system keeps working before the migration is applied.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function loadLoyaltyThresholds(supabase: any): Promise<ThresholdMap> {
  try {
    const { data } = await supabase
      .from("loyalty_thresholds")
      .select("level_key, min_completed_orders");
    if (!Array.isArray(data)) return {};
    const map: ThresholdMap = {};
    for (const r of data as Array<{ level_key: string; min_completed_orders: number }>) {
      map[r.level_key as keyof ThresholdMap] = Number(r.min_completed_orders);
    }
    return map;
  } catch {
    return {};
  }
}
