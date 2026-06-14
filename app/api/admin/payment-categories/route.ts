import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requirePermission } from "../../../lib/auth/requireAuthContext";
import { logActivity } from "../../../lib/logs/logActivity";
import {
  normalizePaymentCategory,
  comparePaymentCategories,
  slugify,
  type PaymentCategoryInput,
} from "../../../lib/payment/methods";

const supabaseService = () =>
  createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );

// ── GET /api/admin/payment-categories ─────────────────────────────────────────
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
      .from("payment_categories")
      .select("*")
      .order("sort_order", { ascending: true });
    if (error) return NextResponse.json({ success: false, error: error.message }, { status: 500 });

    const categories = (data ?? []).map(normalizePaymentCategory).sort(comparePaymentCategories);

    // Attach a method count per category (cheap, for the admin list)
    const { data: methodRows } = await supabase
      .from("payment_methods")
      .select("category_id");
    const counts: Record<string, number> = {};
    for (const r of methodRows ?? []) {
      const cid = (r as { category_id: string | null }).category_id;
      if (cid) counts[cid] = (counts[cid] ?? 0) + 1;
    }
    const enriched = categories.map((c) => ({ ...c, method_count: counts[c.id] ?? 0 }));

    return NextResponse.json({ success: true, data: enriched });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

// ── POST /api/admin/payment-categories ────────────────────────────────────────
export async function POST(req: Request) {
  let ctx: Awaited<ReturnType<typeof requirePermission>>;
  try {
    ctx = await requirePermission(req, "manage_payment_methods");
  } catch (err) {
    if (err instanceof Response) return err;
    return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });
  }

  try {
    const body = (await req.json()) as PaymentCategoryInput;
    const name = (body.name ?? "").trim();
    if (name.length < 2) {
      return NextResponse.json({ success: false, error: "Name must be at least 2 characters" }, { status: 400 });
    }

    const supabase = supabaseService();

    let slug = slugify(body.slug?.trim() || name);
    if (!slug) slug = `category_${Date.now()}`;
    {
      const { data: existing } = await supabase
        .from("payment_categories")
        .select("slug")
        .eq("slug", slug)
        .maybeSingle();
      if (existing) slug = `${slug}_${Date.now().toString().slice(-4)}`;
    }

    const { data: maxRow } = await supabase
      .from("payment_categories")
      .select("sort_order")
      .order("sort_order", { ascending: false })
      .limit(1)
      .maybeSingle();
    const sortOrder =
      typeof body.sort_order === "number"
        ? body.sort_order
        : (((maxRow as { sort_order?: number } | null)?.sort_order ?? 0) + 1);

    const { data: created, error } = await supabase
      .from("payment_categories")
      .insert({
        name,
        slug,
        description: body.description?.trim() || null,
        icon: body.icon?.trim() || "💳",
        color: body.color?.trim() || "#a855f7",
        sort_order: sortOrder,
        is_active: body.is_active !== false,
      })
      .select("*")
      .single();

    if (error || !created) {
      return NextResponse.json({ success: false, error: error?.message ?? "Create failed" }, { status: 500 });
    }

    await logActivity({
      actorId: ctx.userId,
      action: "payment_category.create",
      targetType: "payment_category",
      targetId: created.id as string,
      targetLabel: name,
    });

    return NextResponse.json({ success: true, data: normalizePaymentCategory(created) });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
