import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requirePermission } from "../../../../lib/auth/requireAuthContext";
import { logActivity } from "../../../../lib/logs/logActivity";

const supabaseService = () =>
  createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );

type BulkAction = "enable" | "disable" | "delete" | "move_category";

// ── POST /api/admin/payment-methods/bulk ──────────────────────────────────────
// Body: { action, ids: string[], category_id?: string | null }
export async function POST(req: Request) {
  let ctx: Awaited<ReturnType<typeof requirePermission>>;
  try {
    ctx = await requirePermission(req, "manage_payment_methods");
  } catch (err) {
    if (err instanceof Response) return err;
    return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });
  }

  try {
    const body = (await req.json()) as { action?: BulkAction; ids?: string[]; category_id?: string | null };
    const action = body.action;
    const ids = Array.isArray(body.ids) ? body.ids.filter((s) => typeof s === "string") : [];

    if (!action || !["enable", "disable", "delete", "move_category"].includes(action)) {
      return NextResponse.json({ success: false, error: "Invalid action" }, { status: 400 });
    }
    if (ids.length === 0) {
      return NextResponse.json({ success: false, error: "No methods selected" }, { status: 400 });
    }

    const supabase = supabaseService();
    let affected = 0;

    if (action === "delete") {
      const { error, count } = await supabase
        .from("payment_methods")
        .delete({ count: "exact" })
        .in("id", ids);
      if (error) return NextResponse.json({ success: false, error: error.message }, { status: 500 });
      affected = count ?? ids.length;
    } else if (action === "enable" || action === "disable") {
      const { error, count } = await supabase
        .from("payment_methods")
        .update({ is_active: action === "enable" }, { count: "exact" })
        .in("id", ids);
      if (error) return NextResponse.json({ success: false, error: error.message }, { status: 500 });
      affected = count ?? ids.length;
    } else if (action === "move_category") {
      const categoryId = body.category_id ?? null;
      const { error, count } = await supabase
        .from("payment_methods")
        .update({ category_id: categoryId }, { count: "exact" })
        .in("id", ids);
      if (error) return NextResponse.json({ success: false, error: error.message }, { status: 500 });
      affected = count ?? ids.length;
    }

    await logActivity({
      actorId: ctx.userId,
      action: `payment_method.bulk_${action}`,
      targetType: "payment_method",
      targetId: null,
      targetLabel: `${affected} method(s)`,
    });

    return NextResponse.json({ success: true, affected });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
