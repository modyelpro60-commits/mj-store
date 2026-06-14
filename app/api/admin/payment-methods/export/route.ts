import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requirePermission } from "../../../../lib/auth/requireAuthContext";
import {
  normalizePaymentMethod,
  normalizePaymentCategory,
  normalizePaymentMethodAccount,
} from "../../../../lib/payment/methods";

const supabaseService = () =>
  createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );

// ── GET /api/admin/payment-methods/export ─────────────────────────────────────
// Returns a portable JSON snapshot of categories + methods + accounts.
export async function GET(req: Request) {
  try {
    await requirePermission(req, "manage_payment_methods");
  } catch (err) {
    if (err instanceof Response) return err;
    return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });
  }

  try {
    const supabase = supabaseService();
    const [catsRes, methodsRes, accountsRes] = await Promise.all([
      supabase.from("payment_categories").select("*").order("sort_order", { ascending: true }),
      supabase.from("payment_methods").select("*").order("sort_order", { ascending: true }),
      supabase.from("payment_method_accounts").select("*").order("sort_order", { ascending: true }),
    ]);

    const categories = (catsRes.data ?? []).map(normalizePaymentCategory);
    const methods = (methodsRes.data ?? []).map(normalizePaymentMethod);
    const accounts = (accountsRes.data ?? []).map(normalizePaymentMethodAccount);

    // Map by slug so an import can re-link without relying on UUIDs.
    const methodSlugById = new Map(methods.map((m) => [m.id, m.slug]));
    const categorySlugById = new Map(categories.map((c) => [c.id, c.slug]));

    const payload = {
      version: 2,
      exported_at: new Date().toISOString(),
      categories: categories.map((c) => ({
        name: c.name, slug: c.slug, description: c.description, icon: c.icon,
        color: c.color, sort_order: c.sort_order, is_active: c.is_active,
      })),
      methods: methods.map((m) => ({
        name: m.name, slug: m.slug,
        category_slug: m.category_id ? categorySlugById.get(m.category_id) ?? null : null,
        description: m.description, type: m.type, icon_url: m.icon_url, qr_image_url: m.qr_image_url,
        theme_color: m.theme_color, account_label: m.account_label, account_value: m.account_value,
        instructions: m.instructions, instruction_blocks: m.instruction_blocks,
        requires_receipt: m.requires_receipt, is_active: m.is_active, is_featured: m.is_featured,
        sort_order: m.sort_order, rotation_mode: m.rotation_mode,
        accounts: accounts
          .filter((a) => a.method_id === m.id)
          .map((a) => ({
            label: a.label, account_value: a.account_value, qr_image_url: a.qr_image_url,
            is_active: a.is_active, sort_order: a.sort_order,
          })),
      })),
      _method_slugs: Array.from(methodSlugById.values()),
    };

    return new NextResponse(JSON.stringify(payload, null, 2), {
      headers: {
        "Content-Type": "application/json",
        "Content-Disposition": `attachment; filename="payment-methods-export-${Date.now()}.json"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
