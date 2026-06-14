import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requireActiveUser } from "../../lib/auth/requireAuthContext";
import {
  normalizePaymentMethod,
  comparePaymentMethods,
} from "../../lib/payment/methods";

/* ─── GET /api/payment-methods ────────────────────────────────────────────────
 * Returns ACTIVE payment methods for the checkout flow, ordered featured-first
 * then by sort_order. Requires an active (non-banned) user session.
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
    .from("payment_methods")
    .select("*")
    .eq("is_active", true)
    .order("sort_order", { ascending: true });

  if (error) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }

  const methods = (data ?? []).map(normalizePaymentMethod).sort(comparePaymentMethods);

  return NextResponse.json(
    { success: true, data: methods },
    { headers: { "Cache-Control": "no-store" } }
  );
}
