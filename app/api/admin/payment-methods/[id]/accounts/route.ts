import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requirePermission } from "../../../../../lib/auth/requireAuthContext";
import { logActivity } from "../../../../../lib/logs/logActivity";
import {
  normalizePaymentMethodAccount,
  type PaymentMethodAccountInput,
} from "../../../../../lib/payment/methods";

const supabaseService = () =>
  createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );

// ── GET /api/admin/payment-methods/[id]/accounts ──────────────────────────────
export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  try {
    await requirePermission(req, "manage_payment_methods");
  } catch (err) {
    if (err instanceof Response) return err;
    return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });
  }

  try {
    const supabase = supabaseService();
    const { data, error } = await supabase
      .from("payment_method_accounts")
      .select("*")
      .eq("method_id", id)
      .order("sort_order", { ascending: true });
    if (error) return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    return NextResponse.json({ success: true, data: (data ?? []).map(normalizePaymentMethodAccount) });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

// ── POST /api/admin/payment-methods/[id]/accounts ─────────────────────────────
export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  let ctx: Awaited<ReturnType<typeof requirePermission>>;
  try {
    ctx = await requirePermission(req, "manage_payment_methods");
  } catch (err) {
    if (err instanceof Response) return err;
    return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });
  }

  try {
    const body = (await req.json()) as PaymentMethodAccountInput;
    const accountValue = (body.account_value ?? "").trim();
    if (!accountValue) {
      return NextResponse.json({ success: false, error: "Account value is required" }, { status: 400 });
    }

    const supabase = supabaseService();

    const { data: maxRow } = await supabase
      .from("payment_method_accounts")
      .select("sort_order")
      .eq("method_id", id)
      .order("sort_order", { ascending: false })
      .limit(1)
      .maybeSingle();
    const sortOrder =
      typeof body.sort_order === "number"
        ? body.sort_order
        : (((maxRow as { sort_order?: number } | null)?.sort_order ?? 0) + 1);

    const { data: created, error } = await supabase
      .from("payment_method_accounts")
      .insert({
        method_id: id,
        label: body.label?.trim() || "Account",
        account_value: accountValue,
        qr_image_url: body.qr_image_url?.trim() || null,
        is_active: body.is_active !== false,
        sort_order: sortOrder,
      })
      .select("*")
      .single();

    if (error || !created) {
      return NextResponse.json({ success: false, error: error?.message ?? "Create failed" }, { status: 500 });
    }

    await logActivity({
      actorId: ctx.userId,
      action: "payment_account.create",
      targetType: "payment_method_account",
      targetId: created.id as string,
      targetLabel: (created.label as string) ?? null,
    });

    return NextResponse.json({ success: true, data: normalizePaymentMethodAccount(created) });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
