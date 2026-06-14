import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requirePermission } from "../../../lib/auth/requireAuthContext";
import { normalizePaymentMethod, normalizePaymentCategory } from "../../../lib/payment/methods";

const supabaseService = () =>
  createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );

export type MethodAnalytics = {
  method_id: string;
  name: string;
  slug: string;
  theme_color: string;
  category_id: string | null;
  orders: number;
  completed: number;
  revenue: number;
  usage_pct: number;     // share of total orders
};

export type CategoryAnalytics = {
  category_id: string;
  name: string;
  color: string;
  orders: number;
  completed: number;
  revenue: number;
  conversion_rate: number; // completed / orders
  revenue_pct: number;     // share of total revenue
};

export type PaymentAnalytics = {
  totals: { orders: number; completed: number; revenue: number; conversion_rate: number };
  methods: MethodAnalytics[];
  categories: CategoryAnalytics[];
  top_methods: MethodAnalytics[];
};

type AggRow = {
  method_id: string;
  method_slug: string;
  orders_count: number;
  completed_count: number;
  revenue: number;
};

// ── GET /api/admin/payment-analytics ──────────────────────────────────────────
export async function GET(req: Request) {
  try {
    await requirePermission(req, "manage_payment_methods");
  } catch (err) {
    if (err instanceof Response) return err;
    return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });
  }

  try {
    const supabase = supabaseService();

    const [methodsRes, catsRes, aggRes] = await Promise.all([
      supabase.from("payment_methods").select("*"),
      supabase.from("payment_categories").select("*"),
      supabase.rpc("payment_method_analytics"),
    ]);

    const methods = (methodsRes.data ?? []).map(normalizePaymentMethod);
    const categories = (catsRes.data ?? []).map(normalizePaymentCategory);

    // Aggregates keyed by method id. If the RPC isn't available yet, default to zeros.
    const aggByMethod = new Map<string, AggRow>();
    if (!aggRes.error && Array.isArray(aggRes.data)) {
      for (const r of aggRes.data as AggRow[]) {
        aggByMethod.set(String(r.method_id), {
          method_id: String(r.method_id),
          method_slug: r.method_slug,
          orders_count: Number(r.orders_count ?? 0),
          completed_count: Number(r.completed_count ?? 0),
          revenue: Number(r.revenue ?? 0),
        });
      }
    }

    const totalOrders = Array.from(aggByMethod.values()).reduce((s, r) => s + r.orders_count, 0);
    const totalCompleted = Array.from(aggByMethod.values()).reduce((s, r) => s + r.completed_count, 0);
    const totalRevenue = Array.from(aggByMethod.values()).reduce((s, r) => s + r.revenue, 0);

    const methodAnalytics: MethodAnalytics[] = methods.map((m) => {
      const a = aggByMethod.get(m.id);
      const orders = a?.orders_count ?? 0;
      return {
        method_id: m.id,
        name: m.name,
        slug: m.slug,
        theme_color: m.theme_color,
        category_id: m.category_id,
        orders,
        completed: a?.completed_count ?? 0,
        revenue: a?.revenue ?? 0,
        usage_pct: totalOrders > 0 ? Math.round((orders / totalOrders) * 1000) / 10 : 0,
      };
    });

    // Per-category roll-up
    const catMap = new Map<string, CategoryAnalytics>();
    for (const c of categories) {
      catMap.set(c.id, {
        category_id: c.id,
        name: c.name,
        color: c.color,
        orders: 0,
        completed: 0,
        revenue: 0,
        conversion_rate: 0,
        revenue_pct: 0,
      });
    }
    // Bucket for uncategorized methods
    const UNCATEGORIZED = "__uncategorized__";
    catMap.set(UNCATEGORIZED, {
      category_id: UNCATEGORIZED, name: "Uncategorized", color: "#6b7280",
      orders: 0, completed: 0, revenue: 0, conversion_rate: 0, revenue_pct: 0,
    });

    for (const m of methodAnalytics) {
      const key = m.category_id && catMap.has(m.category_id) ? m.category_id : UNCATEGORIZED;
      const c = catMap.get(key)!;
      c.orders += m.orders;
      c.completed += m.completed;
      c.revenue += m.revenue;
    }

    const categoryAnalytics: CategoryAnalytics[] = Array.from(catMap.values())
      .filter((c) => c.orders > 0 || c.revenue > 0)
      .map((c) => ({
        ...c,
        conversion_rate: c.orders > 0 ? Math.round((c.completed / c.orders) * 1000) / 10 : 0,
        revenue_pct: totalRevenue > 0 ? Math.round((c.revenue / totalRevenue) * 1000) / 10 : 0,
      }))
      .sort((a, b) => b.revenue - a.revenue);

    const topMethods = [...methodAnalytics].sort((a, b) => b.revenue - a.revenue || b.orders - a.orders).slice(0, 5);

    const data: PaymentAnalytics = {
      totals: {
        orders: totalOrders,
        completed: totalCompleted,
        revenue: totalRevenue,
        conversion_rate: totalOrders > 0 ? Math.round((totalCompleted / totalOrders) * 1000) / 10 : 0,
      },
      methods: methodAnalytics.sort((a, b) => b.revenue - a.revenue),
      categories: categoryAnalytics,
      top_methods: topMethods,
    };

    return NextResponse.json({ success: true, data });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
