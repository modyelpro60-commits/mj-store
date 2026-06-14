import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requirePermission } from "../../../../../../lib/auth/requireAuthContext";
import { logActivity } from "../../../../../../lib/logs/logActivity";
import {
  normalizePaymentMethodAccount,
  type PaymentMethodAccountInput,
} from "../../../../../../lib/payment/methods";

const supabaseService = () =>
  createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );

// ── PATCH /api/admin/payment-methods/[id]/accounts/[accountId] ────────────────
export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string; accountId: string }> }
) {
  const { id, accountId } = await params;
  let ctx: Awaited<ReturnType<typeof requirePermission>>;
  try {
    ctx = await requirePermission(req, "manage_payment_methods");
  } catch (err) {
    if (err instanceof Response) return err;
    return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });
  }

  try {
    const supabase = supabaseService();
    const body = (await req.json()) as PaymentMethodAccountInput;
    const updates: Record<string, unknown> = {};

    if (body.label !== undefined) updates.label = body.label.trim() || "Account";
    if (body.account_value !== undefined) {
      const v = body.account_value.trim();
      if (!v) return NextResponse.json({ success: false, error: "Account value is required" }, { status: 400 });
      updates.account_value = v;
    }
    if (body.qr_image_url !== undefined) updates.qr_image_url = body.qr_image_url?.trim() || null;
    if (body.is_active !== undefined) updates.is_active = !!body.is_active;
    if (body.sort_order !== undefined && Number.isFinite(body.sort_order)) updates.sort_order = body.sort_order;

    if (Object.keys(updates).length === 0) {
      return NextResponse.json({ success: false, error: "No fields to update" }, { status: 400 });
    }

    const { data: updated, error } = await supabase
      .from("payment_method_accounts")
      .update(updates)
      .eq("id", accountId)
      .eq("method_id", id)
      .select("*")
      .single();

    if (error || !updated) {
      return NextResponse.json({ success: false, error: error?.message ?? "Update failed" }, { status: 500 });
    }

    await logActivity({
      actorId: ctx.userId,
      action: "payment_account.update",
      targetType: "payment_method_account",
      targetId: accountId,
      targetLabel: (updated.label as string) ?? null,
    });

    return NextResponse.json({ success: true, data: normalizePaymentMethodAccount(updated) });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

// ── DELETE /api/admin/payment-methods/[id]/accounts/[accountId] ───────────────
export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string; accountId: string }> }
) {
  const { id, accountId } = await params;
  let ctx: Awaited<ReturnType<typeof requirePermission>>;
  try {
    ctx = await requirePermission(req, "manage_payment_methods");
  } catch (err) {
    if (err instanceof Response) return err;
    return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });
  }

  try {
    const supabase = supabaseService();
    const { data: existing } = await supabase
      .from("payment_method_accounts")
      .select("label")
      .eq("id", accountId)
      .eq("method_id", id)
      .maybeSingle();

    const { error } = await supabase
      .from("payment_method_accounts")
      .delete()
      .eq("id", accountId)
      .eq("method_id", id);

    if (error) return NextResponse.json({ success: false, error: error.message }, { status: 500 });

    await logActivity({
      actorId: ctx.userId,
      action: "payment_account.delete",
      targetType: "payment_method_account",
      targetId: accountId,
      targetLabel: (existing as { label?: string } | null)?.label ?? null,
    });

    return NextResponse.json({ success: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
