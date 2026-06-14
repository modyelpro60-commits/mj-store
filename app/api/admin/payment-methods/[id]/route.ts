import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requirePermission } from "../../../../lib/auth/requireAuthContext";
import { logActivity } from "../../../../lib/logs/logActivity";
import {
  normalizePaymentMethod,
  normalizeInstructionBlocks,
  slugify,
  type PaymentMethodInput,
} from "../../../../lib/payment/methods";

const supabaseService = () =>
  createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );

function sanitizeInstructions(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((s): s is string => typeof s === "string")
    .map((s) => s.trim())
    .filter((s) => s.length > 0)
    .slice(0, 30);
}

// ── GET /api/admin/payment-methods/[id] ───────────────────────────────────────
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
      .from("payment_methods")
      .select("*")
      .eq("id", id)
      .single();

    if (error || !data) {
      return NextResponse.json({ success: false, error: "Not found" }, { status: 404 });
    }
    return NextResponse.json({ success: true, data: normalizePaymentMethod(data) });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

// ── PATCH /api/admin/payment-methods/[id] ─────────────────────────────────────
// Handles edits, enable/disable, featured toggle, and reorder (sort_order).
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
      .from("payment_methods")
      .select("*")
      .eq("id", id)
      .single();
    if (fetchErr || !existing) {
      return NextResponse.json({ success: false, error: "Not found" }, { status: 404 });
    }

    const body = (await req.json()) as PaymentMethodInput;
    const updates: Record<string, unknown> = {};

    if (body.name !== undefined) {
      const n = body.name.trim();
      if (n.length < 2) {
        return NextResponse.json({ success: false, error: "Name must be at least 2 characters" }, { status: 400 });
      }
      updates.name = n;
    }
    if (body.slug !== undefined) {
      let slug = slugify(body.slug);
      if (slug && slug !== (existing as { slug: string }).slug) {
        const { data: dup } = await supabase
          .from("payment_methods")
          .select("id")
          .eq("slug", slug)
          .neq("id", id)
          .maybeSingle();
        if (dup) slug = `${slug}_${Date.now().toString().slice(-4)}`;
        updates.slug = slug;
      }
    }
    if (body.category_id !== undefined) updates.category_id = body.category_id ?? null;
    if (body.description !== undefined) updates.description = body.description?.trim() || null;
    if (body.type !== undefined) updates.type = body.type === "gateway" ? "gateway" : "manual";
    if (body.icon_url !== undefined) updates.icon_url = body.icon_url?.trim() || null;
    if (body.qr_image_url !== undefined) updates.qr_image_url = body.qr_image_url?.trim() || null;
    if (body.theme_color !== undefined) updates.theme_color = body.theme_color?.trim() || "#a855f7";
    if (body.account_label !== undefined) updates.account_label = body.account_label?.trim() || null;
    if (body.account_value !== undefined) updates.account_value = body.account_value?.trim() || null;
    if (body.instructions !== undefined) updates.instructions = sanitizeInstructions(body.instructions);
    if (body.instruction_blocks !== undefined) updates.instruction_blocks = normalizeInstructionBlocks(body.instruction_blocks);
    if (body.requires_receipt !== undefined) updates.requires_receipt = !!body.requires_receipt;
    if (body.is_active !== undefined) updates.is_active = !!body.is_active;
    if (body.is_featured !== undefined) updates.is_featured = !!body.is_featured;
    if (body.sort_order !== undefined && Number.isFinite(body.sort_order)) updates.sort_order = body.sort_order;
    if (body.rotation_mode !== undefined) {
      const rm = String(body.rotation_mode);
      updates.rotation_mode = ["manual", "round_robin", "random", "least_used"].includes(rm) ? rm : "manual";
    }
    if (body.active_account_id !== undefined) updates.active_account_id = body.active_account_id || null;

    if (Object.keys(updates).length === 0) {
      return NextResponse.json({ success: false, error: "No fields to update" }, { status: 400 });
    }

    const { data: updated, error } = await supabase
      .from("payment_methods")
      .update(updates)
      .eq("id", id)
      .select("*")
      .single();

    if (error || !updated) {
      return NextResponse.json({ success: false, error: error?.message ?? "Update failed" }, { status: 500 });
    }

    // Human-readable action for the activity log
    let action = "payment_method.update";
    if (body.is_active !== undefined && Object.keys(updates).length === 1) {
      action = body.is_active ? "payment_method.enable" : "payment_method.disable";
    }

    await logActivity({
      actorId: ctx.userId,
      action,
      targetType: "payment_method",
      targetId: id,
      targetLabel: (updated.name as string) ?? (existing as { name: string }).name,
    });

    return NextResponse.json({ success: true, data: normalizePaymentMethod(updated) });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

// ── DELETE /api/admin/payment-methods/[id] ────────────────────────────────────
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
      .from("payment_methods")
      .select("name")
      .eq("id", id)
      .maybeSingle();

    const { error } = await supabase.from("payment_methods").delete().eq("id", id);
    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    await logActivity({
      actorId: ctx.userId,
      action: "payment_method.delete",
      targetType: "payment_method",
      targetId: id,
      targetLabel: (existing as { name?: string } | null)?.name ?? null,
    });

    return NextResponse.json({ success: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
