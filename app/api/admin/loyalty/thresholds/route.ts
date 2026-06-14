import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requirePermission } from "../../../../lib/auth/requireAuthContext";
import { logActivity } from "../../../../lib/logs/logActivity";
import { CUSTOMER_LEVELS } from "../../../../../lib/loyalty/levels";

const supabaseService = () =>
  createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );

// ── GET /api/admin/loyalty/thresholds ─────────────────────────────────────────
// Returns each level's presentation + its current min_completed_orders threshold.
export async function GET(req: Request) {
  try {
    await requirePermission(req, "manage_settings");
  } catch (err) {
    if (err instanceof Response) return err;
    return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });
  }

  try {
    const supabase = supabaseService();
    const { data } = await supabase.from("loyalty_thresholds").select("level_key, min_completed_orders");
    const dbMap = new Map<string, number>();
    for (const r of (data ?? []) as Array<{ level_key: string; min_completed_orders: number }>) {
      dbMap.set(r.level_key, Number(r.min_completed_orders));
    }

    const levels = CUSTOMER_LEVELS.map((l) => ({
      key: l.key,
      label: l.label,
      emoji: l.emoji,
      color: l.color,
      min_completed_orders: dbMap.has(l.key) ? dbMap.get(l.key)! : l.minCompletedOrders,
    }));

    return NextResponse.json({ success: true, data: levels });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}

// ── PUT /api/admin/loyalty/thresholds ─────────────────────────────────────────
// Body: { thresholds: { bronze: 0, silver: 5, ... } }
export async function PUT(req: Request) {
  let ctx: Awaited<ReturnType<typeof requirePermission>>;
  try {
    ctx = await requirePermission(req, "manage_settings");
  } catch (err) {
    if (err instanceof Response) return err;
    return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });
  }

  try {
    const body = (await req.json()) as { thresholds?: Record<string, unknown> };
    const incoming = body.thresholds ?? {};

    const rows: Array<{ level_key: string; min_completed_orders: number }> = [];
    for (const l of CUSTOMER_LEVELS) {
      const raw = incoming[l.key];
      let n = typeof raw === "number" ? raw : Number(raw);
      if (!Number.isFinite(n) || n < 0) n = l.minCompletedOrders;
      // The base tier always starts at 0.
      if (l.key === "bronze") n = 0;
      rows.push({ level_key: l.key, min_completed_orders: Math.floor(n) });
    }

    const supabase = supabaseService();
    const { error } = await supabase
      .from("loyalty_thresholds")
      .upsert(
        rows.map((r) => ({ ...r, updated_at: new Date().toISOString() })),
        { onConflict: "level_key" }
      );

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    await logActivity({
      actorId: ctx.userId,
      action: "loyalty.thresholds_updated",
      targetType: "loyalty",
      targetId: "thresholds",
      targetLabel: rows.map((r) => `${r.level_key}:${r.min_completed_orders}`).join(", "),
    });

    return NextResponse.json({ success: true, data: rows });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
