import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requireActiveUser } from "../../lib/auth/requireAuthContext";
import {
  normalizePaymentCategory,
  comparePaymentCategories,
} from "../../lib/payment/methods";

/* ─── GET /api/payment-categories ─────────────────────────────────────────────
 * Active categories for the checkout flow, sorted. Requires an active session.
 * ─────────────────────────────────────────────────────────────────────────── */
export async function GET(req: Request) {
  try {
    await requireActiveUser(req);
  } catch (err) {
    if (err instanceof Response) return err;
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );

  const { data, error } = await supabase
    .from("payment_categories")
    .select("*")
    .eq("is_active", true)
    .order("sort_order", { ascending: true });

  if (error) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }

  const categories = (data ?? []).map(normalizePaymentCategory).sort(comparePaymentCategories);
  return NextResponse.json(
    { success: true, data: categories },
    { headers: { "Cache-Control": "no-store" } }
  );
}
