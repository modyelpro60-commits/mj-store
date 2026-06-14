import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requirePermission } from "../../../../lib/auth/requireAuthContext";
import { logActivity } from "../../../../lib/logs/logActivity";
import {
  normalizePaymentCategory,
  slugify,
  type PaymentCategoryInput,
} from "../../../../lib/payment/methods";

const supabaseService = () =>
  createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );

// ── GET /api/admin/payment-categories/[id] ────────────────────────────────────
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
      .from("payment_categories")
      .select("*")
      .eq("id", id)
      .single();
    if (error || !data) return NextResponse.json({ success: false, error: "Not found" }, { status: 404 });
    return NextResponse.json({ success: true, data: normalizePaymentCategory(data) });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

// ── PATCH /api/admin/payment-categories/[id] ──────────────────────────────────
export async function PATCH(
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
    const supabase = supabaseService();
    const { data: existing, error: fetchErr } = await supabase
      .from("payment_categories")
      .select("*")
      .eq("id", id)
      .single();
    if (fetchErr || !existing) return NextResponse.json({ success: false, error: "Not found" }, { status: 404 });

    const body = (await req.json()) as PaymentCategoryInput;
    const updates: Record<string, unknown> = {};

    if (body.name !== undefined) {
      const n = body.name.trim();
      if (n.length < 2) return NextResponse.json({ success: false, error: "Name must be at least 2 characters" }, { status: 400 });
      updates.name = n;
    }
    if (body.slug !== undefined) {
      let slug = slugify(body.slug);
      if (slug && slug !== (existing as { slug: string }).slug) {
        const { data: dup } = await supabase
          .from("payment_categories").select("id").eq("slug", slug).neq("id", id).maybeSingle();
        if (dup) slug = `${slug}_${Date.now().toString().slice(-4)}`;
        updates.slug = slug;
      }
    }
    if (body.description !== undefined) updates.description = body.description?.trim() || null;
    if (body.icon !== undefined) updates.icon = body.icon?.trim() || "💳";
    if (body.color !== undefined) updates.color = body.color?.trim() || "#a855f7";
    if (body.is_active !== undefined) updates.is_active = !!body.is_active;
    if (body.sort_order !== undefined && Number.isFinite(body.sort_order)) updates.sort_order = body.sort_order;

    if (Object.keys(updates).length === 0) {
      return NextResponse.json({ success: false, error: "No fields to update" }, { status: 400 });
    }

    const { data: updated, error } = await supabase
      .from("payment_categories").update(updates).eq("id", id).select("*").single();
    if (error || !updated) return NextResponse.json({ success: false, error: error?.message ?? "Update failed" }, { status: 500 });

    await logActivity({
      actorId: ctx.userId,
      action: "payment_category.update",
      targetType: "payment_category",
      targetId: id,
      targetLabel: (updated.name as string) ?? null,
    });

    return NextResponse.json({ success: true, data: normalizePaymentCategory(updated) });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

// ── DELETE /api/admin/payment-categories/[id] ─────────────────────────────────
// Methods in the category are NOT deleted — their category_id is set NULL by FK.
export async function DELETE(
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
    const supabase = supabaseService();
    const { data: existing } = await supabase
      .from("payment_categories").select("name").eq("id", id).maybeSingle();

    const { error } = await supabase.from("payment_categories").delete().eq("id", id);
    if (error) return NextResponse.json({ success: false, error: error.message }, { status: 500 });

    await logActivity({
      actorId: ctx.userId,
      action: "payment_category.delete",
      targetType: "payment_category",
      targetId: id,
      targetLabel: (existing as { name?: string } | null)?.name ?? null,
    });

    return NextResponse.json({ success: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
