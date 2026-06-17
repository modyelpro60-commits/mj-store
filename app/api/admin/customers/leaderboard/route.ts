import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requirePermission } from "../../../../lib/auth/requireAuthContext";
import { computeCustomerLevel } from "../../../../../lib/loyalty/levels";
import { loadLoyaltyThresholds } from "../../../../lib/loyalty/thresholds";

const supabaseService = () =>
  createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );

export type LeaderboardEntry = {
  user_id: string;
  name: string;
  username: string | null;
  vip_tier: string | null;
  level: string;
  orders: number;
  completed: number;
  total_spent: number;
};

type AggRow = {
  user_id: string;
  orders_count: number;
  completed_count: number;
  total_spent: number;
};

// ── GET /api/admin/customers/leaderboard?range=all|month&metric=revenue|orders
export async function GET(req: Request) {
  try {
    await requirePermission(req, "view_users");
  } catch (err) {
    if (err instanceof Response) return err;
    return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });
  }

  try {
    const { searchParams } = new URL(req.url);
    const rangeParam = searchParams.get("range");
    const range = rangeParam === "month" || rangeParam === "30d" ? rangeParam : "all";
    const metric = searchParams.get("metric") === "orders" ? "orders" : "revenue";

    let since: string | null = null;
    if (range === "month") {
      const now = new Date();
      since = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
    } else if (range === "30d") {
      since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
    }

    const supabase = supabaseService();
    const thresholds = await loadLoyaltyThresholds(supabase);
    const { data: aggData, error } = await supabase.rpc("customer_leaderboard", { p_since: since });
    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    const rows = (aggData ?? []) as AggRow[];
    if (rows.length === 0) {
      return NextResponse.json({ success: true, data: [] });
    }

    // Resolve names + VIP tiers in one query
    const ids = rows.map((r) => String(r.user_id));
    const profMap = new Map<string, { name: string; username: string | null; vip: string | null }>();
    const { data: profs } = await supabase
      .from("profiles")
      .select("id, full_name, email, username, vip_tier")
      .in("id", ids);
    for (const p of (profs ?? []) as Array<{ id: string; full_name: string | null; email: string | null; username: string | null; vip_tier: string | null }>) {
      profMap.set(p.id, { name: p.full_name ?? p.email ?? "—", username: p.username ?? null, vip: p.vip_tier ?? null });
    }

    const entries: LeaderboardEntry[] = rows.map((r) => {
      const orders = Number(r.orders_count ?? 0);
      const completed = Number(r.completed_count ?? 0);
      const spent = Number(r.total_spent ?? 0);
      const prof = profMap.get(String(r.user_id));
      return {
        user_id:  String(r.user_id),
        name:     prof?.name     ?? "—",
        username: prof?.username ?? null,
        vip_tier: prof?.vip      ?? null,
        level:    computeCustomerLevel(completed, thresholds).key,
        orders,
        completed,
        total_spent: spent,
      };
    });

    entries.sort((a, b) =>
      metric === "orders"
        ? b.orders - a.orders || b.total_spent - a.total_spent
        : b.total_spent - a.total_spent || b.orders - a.orders
    );

    return NextResponse.json({ success: true, data: entries.slice(0, 25) });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
