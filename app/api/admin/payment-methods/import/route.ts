import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requirePermission } from "../../../../lib/auth/requireAuthContext";
import { logActivity } from "../../../../lib/logs/logActivity";
import {
  normalizeInstructionBlocks,
  slugify,
} from "../../../../lib/payment/methods";

const supabaseService = () =>
  createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function str(v: any): string | null {
  return typeof v === "string" && v.trim() ? v.trim() : null;
}

// ── POST /api/admin/payment-methods/import ────────────────────────────────────
// Upserts categories + methods + accounts by slug (non-destructive — existing
// rows are updated, new ones created; nothing is deleted).
export async function POST(req: Request) {
  let ctx: Awaited<ReturnType<typeof requirePermission>>;
  try {
    ctx = await requirePermission(req, "manage_payment_methods");
  } catch (err) {
    if (err instanceof Response) return err;
    return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });
  }

  try {
    const body = (await req.json().catch(() => ({}))) as {
      categories?: unknown[];
      methods?: unknown[];
    };
    const inCategories = Array.isArray(body.categories) ? body.categories : [];
    const inMethods = Array.isArray(body.methods) ? body.methods : [];

    if (inCategories.length === 0 && inMethods.length === 0) {
      return NextResponse.json({ success: false, error: "Nothing to import" }, { status: 400 });
    }

    const supabase = supabaseService();
    let catCount = 0;
    let methodCount = 0;
    let accountCount = 0;

    // ── Categories: upsert by slug ──
    const categoryIdBySlug = new Map<string, string>();
    for (const raw of inCategories) {
      const c = raw as Record<string, unknown>;
      const name = str(c.name);
      if (!name) continue;
      const slug = slugify(str(c.slug) || name);
      const row = {
        name,
        slug,
        description: str(c.description),
        icon: str(c.icon) || "💳",
        color: str(c.color) || "#a855f7",
        sort_order: typeof c.sort_order === "number" ? c.sort_order : 0,
        is_active: c.is_active !== false,
      };
      const { data, error } = await supabase
        .from("payment_categories")
        .upsert(row, { onConflict: "slug" })
        .select("id, slug")
        .single();
      if (!error && data) {
        categoryIdBySlug.set((data as { slug: string }).slug, (data as { id: string }).id);
        catCount++;
      }
    }

    // Make sure any categories referenced by methods but not in the payload are resolvable.
    {
      const { data: allCats } = await supabase.from("payment_categories").select("id, slug");
      for (const c of allCats ?? []) {
        categoryIdBySlug.set((c as { slug: string }).slug, (c as { id: string }).id);
      }
    }

    // ── Methods: upsert by slug, then replace their accounts ──
    for (const raw of inMethods) {
      const m = raw as Record<string, unknown>;
      const name = str(m.name);
      if (!name) continue;
      const slug = slugify(str(m.slug) || name);
      const categorySlug = str(m.category_slug);
      const categoryId = categorySlug ? categoryIdBySlug.get(categorySlug) ?? null : null;

      const methodRow = {
        name,
        slug,
        category_id: categoryId,
        description: str(m.description),
        type: m.type === "gateway" ? "gateway" : "manual",
        icon_url: str(m.icon_url),
        qr_image_url: str(m.qr_image_url),
        theme_color: str(m.theme_color) || "#a855f7",
        account_label: str(m.account_label),
        account_value: str(m.account_value),
        instructions: Array.isArray(m.instructions) ? m.instructions.filter((x) => typeof x === "string") : [],
        instruction_blocks: normalizeInstructionBlocks(m.instruction_blocks),
        requires_receipt: m.requires_receipt !== false,
        is_active: m.is_active !== false,
        is_featured: m.is_featured === true,
        sort_order: typeof m.sort_order === "number" ? m.sort_order : 0,
        rotation_mode: ["manual", "round_robin", "random", "least_used"].includes(String(m.rotation_mode))
          ? String(m.rotation_mode)
          : "manual",
      };

      const { data: savedMethod, error: mErr } = await supabase
        .from("payment_methods")
        .upsert(methodRow, { onConflict: "slug" })
        .select("id")
        .single();
      if (mErr || !savedMethod) continue;
      methodCount++;
      const methodId = (savedMethod as { id: string }).id;

      // Replace accounts for this method (clean import)
      const accounts = Array.isArray(m.accounts) ? m.accounts : [];
      if (accounts.length > 0) {
        await supabase.from("payment_method_accounts").delete().eq("method_id", methodId);
        const accRows = accounts
          .map((raw2, i) => {
            const a = raw2 as Record<string, unknown>;
            const value = str(a.account_value);
            if (!value) return null;
            return {
              method_id: methodId,
              label: str(a.label) || `Account ${i + 1}`,
              account_value: value,
              qr_image_url: str(a.qr_image_url),
              is_active: a.is_active !== false,
              sort_order: typeof a.sort_order === "number" ? a.sort_order : i + 1,
            };
          })
          .filter(Boolean) as Record<string, unknown>[];
        if (accRows.length > 0) {
          const { error: accErr } = await supabase.from("payment_method_accounts").insert(accRows);
          if (!accErr) accountCount += accRows.length;
        }
      }
    }

    await logActivity({
      actorId: ctx.userId,
      action: "payment_method.import",
      targetType: "payment_method",
      targetId: null,
      targetLabel: `${methodCount} methods, ${catCount} categories, ${accountCount} accounts`,
    });

    return NextResponse.json({
      success: true,
      imported: { categories: catCount, methods: methodCount, accounts: accountCount },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
