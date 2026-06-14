import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requireActiveUser } from "../../../../lib/auth/requireAuthContext";
import {
  normalizePaymentMethod,
  normalizePaymentMethodAccount,
  pickRotationAccount,
} from "../../../../lib/payment/methods";

/* ─── GET /api/payment-methods/[id]/account ───────────────────────────────────
 * Resolves the account a customer should pay to for this method, honoring the
 * method's rotation_mode. Does NOT record usage (that happens at order time).
 * Falls back to the method's own account_value when no accounts exist.
 * ─────────────────────────────────────────────────────────────────────────── */
export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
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

  const { data: methodRow, error: mErr } = await supabase
    .from("payment_methods")
    .select("*")
    .eq("id", id)
    .eq("is_active", true)
    .maybeSingle();

  if (mErr || !methodRow) {
    return NextResponse.json({ success: false, error: "Method not found" }, { status: 404 });
  }

  const method = normalizePaymentMethod(methodRow);

  const { data: accRows } = await supabase
    .from("payment_method_accounts")
    .select("*")
    .eq("method_id", id);

  const accounts = (accRows ?? []).map(normalizePaymentMethodAccount);
  const picked = pickRotationAccount(accounts, method.rotation_mode, method.active_account_id);

  const account = picked
    ? {
        id: picked.id,
        label: picked.label,
        account_value: picked.account_value,
        qr_image_url: picked.qr_image_url,
      }
    : {
        // Backward-compat: method's own single account
        id: null as string | null,
        label: method.account_label,
        account_value: method.account_value,
        qr_image_url: method.qr_image_url,
      };

  return NextResponse.json(
    { success: true, data: account },
    { headers: { "Cache-Control": "no-store" } }
  );
}
