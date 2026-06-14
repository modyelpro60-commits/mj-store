import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requireActiveUser } from "../../../lib/auth/requireAuthContext";
import { computeCustomerLevel } from "../../../../lib/loyalty/levels";
import { loadLoyaltyThresholds } from "../../../lib/loyalty/thresholds";

/* ─── GET /api/account/stats ──────────────────────────────────────────────────
 * Returns the signed-in customer's order stats + derived loyalty level,
 * computed live from their order history.
 * ─────────────────────────────────────────────────────────────────────────── */
export async function GET(req: Request) {
  let ctx;
  try {
    ctx = await requireActiveUser(req);
  } catch (err) {
    if (err instanceof Response) return err;
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    );

    const { data, error } = await supabase
      .from("orders")
      .select("price, status, created_at")
      .eq("user_id", ctx.userId);

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    const rows = (data ?? []) as Array<{ price: number | null; status: string | null; created_at: string | null }>;
    let orders = 0;
    let completed = 0;
    let spent = 0;
    let last: string | null = null;
    let first: string | null = null;
    for (const r of rows) {
      orders++;
      if (r.status === "Completed") {
        completed++;
        spent += Number(r.price) || 0;
      }
      if (r.created_at) {
        const t = new Date(r.created_at).getTime();
        if (!last || t > new Date(last).getTime()) last = r.created_at;
        if (!first || t < new Date(first).getTime()) first = r.created_at;
      }
    }

    const thresholds = await loadLoyaltyThresholds(supabase);
    const level = computeCustomerLevel(completed, thresholds);

    return NextResponse.json({
      success: true,
      data: {
        orders,
        completed,
        total_spent: spent,
        first_order_at: first,
        last_order_at: last,
        level: level.key,
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
