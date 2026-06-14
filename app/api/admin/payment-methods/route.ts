import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requirePermission } from "../../../lib/auth/requireAuthContext";
import { logActivity } from "../../../lib/logs/logActivity";
import {
  normalizePaymentMethod,
  normalizeInstructionBlocks,
  comparePaymentMethods,
  slugify,
  type PaymentMethodInput,
} from "../../../lib/payment/methods";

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

// ── GET /api/admin/payment-methods ────────────────────────────────────────────
// Returns ALL methods (active + disabled) for the admin manager.
export async function GET(req: Request) {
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
      .order("sort_order", { ascending: true });

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    const methods = (data ?? []).map(normalizePaymentMethod).sort(comparePaymentMethods);
    return NextResponse.json({ success: true, data: methods });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

// ── POST /api/admin/payment-methods ───────────────────────────────────────────
// Creates a new method (also used by the "Duplicate" action).
export async function POST(req: Request) {
  let ctx: Awaited<ReturnType<typeof requirePermission>>;
  try {
    ctx = await requirePermission(req, "manage_payment_methods");
  } catch (err) {
    if (err instanceof Response) return err;
    return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });
  }

  try {
    const body = (await req.json()) as PaymentMethodInput;

    const name = (body.name ?? "").trim();
    if (name.length < 2) {
      return NextResponse.json({ success: false, error: "Name must be at least 2 characters" }, { status: 400 });
    }

    const supabase = supabaseService();

    // Resolve a unique slug
    let slug = slugify(body.slug?.trim() || name);
    if (!slug) slug = `method_${Date.now()}`;
    {
      const { data: existing } = await supabase
        .from("payment_methods")
        .select("slug")
        .eq("slug", slug)
        .maybeSingle();
      if (existing) slug = `${slug}_${Date.now().toString().slice(-4)}`;
    }

    // Default sort_order = max + 1
    const { data: maxRow } = await supabase
      .from("payment_methods")
      .select("sort_order")
      .order("sort_order", { ascending: false })
      .limit(1)
      .maybeSingle();
    const sortOrder =
      typeof body.sort_order === "number"
        ? body.sort_order
        : (((maxRow as { sort_order?: number } | null)?.sort_order ?? 0) + 1);

    const insertRow = {
      name,
      slug,
      category_id: body.category_id ?? null,
      description: body.description?.trim() || null,
      type: body.type === "gateway" ? "gateway" : "manual",
      icon_url: body.icon_url?.trim() || null,
      qr_image_url: body.qr_image_url?.trim() || null,
      theme_color: body.theme_color?.trim() || "#a855f7",
      account_label: body.account_label?.trim() || null,
      account_value: body.account_value?.trim() || null,
      instructions: sanitizeInstructions(body.instructions),
      instruction_blocks: normalizeInstructionBlocks(body.instruction_blocks),
      requires_receipt: body.requires_receipt !== false,
      is_active: body.is_active !== false,
      is_featured: body.is_featured === true,
      sort_order: sortOrder,
    };

    const { data: created, error } = await supabase
      .from("payment_methods")
      .insert(insertRow)
      .select("*")
      .single();

    if (error || !created) {
      return NextResponse.json({ success: false, error: error?.message ?? "Create failed" }, { status: 500 });
    }

    await logActivity({
      actorId: ctx.userId,
      action: "payment_method.create",
      targetType: "payment_method",
      targetId: created.id as string,
      targetLabel: name,
    });

    return NextResponse.json({ success: true, data: normalizePaymentMethod(created) });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
