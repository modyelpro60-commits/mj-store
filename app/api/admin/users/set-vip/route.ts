import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requirePermission } from "../../../../lib/auth/requireAuthContext";
import { loadTargetRank, guardTargetModification } from "../../../../lib/auth/userTargetGuard";
import { logActivity } from "../../../../lib/logs/logActivity";
import { isValidVipTier } from "../../../../../lib/loyalty/vip";

// ── POST /api/admin/users/set-vip ─────────────────────────────────────────────
// Owner/Admin assigns or clears a customer's VIP tier.
// Body: { userId, vip_tier: "vip" | "trusted" | "verified" | null }
export async function POST(req: Request) {
  let admin: Awaited<ReturnType<typeof requirePermission>>;
  try {
    admin = await requirePermission(req, "edit_users");
  } catch (err) {
    if (err instanceof Response) return err;
    return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });
  }

  try {
    const body = (await req.json()) as { userId?: string; vip_tier?: unknown };
    const userId = body.userId?.trim();
    if (!userId) {
      return NextResponse.json({ success: false, error: "Missing userId" }, { status: 400 });
    }

    const tier =
      body.vip_tier === null || body.vip_tier === "" || body.vip_tier === undefined
        ? null
        : isValidVipTier(body.vip_tier)
        ? body.vip_tier
        : undefined;

    if (tier === undefined) {
      return NextResponse.json({ success: false, error: "Invalid VIP tier" }, { status: 400 });
    }

    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    );

    // ── Owner protection + hierarchy ──────────────────────────────────────────
    const target = await loadTargetRank(supabase, userId);
    if (!target) {
      return NextResponse.json({ success: false, error: "User not found" }, { status: 404 });
    }
    const guardErr = guardTargetModification(admin, target);
    if (guardErr) {
      return NextResponse.json({ success: false, error: guardErr }, { status: 403 });
    }

    const { error } = await supabase
      .from("profiles")
      .update({ vip_tier: tier })
      .eq("id", userId);

    if (error) {
      return NextResponse.json({ success: false, error: error.message }, { status: 500 });
    }

    await logActivity({
      actorId: admin.userId,
      action: tier ? "user.vip_assigned" : "user.vip_removed",
      targetType: "user",
      targetId: userId,
      targetLabel: tier ?? "none",
    });

    return NextResponse.json({ success: true, vip_tier: tier });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
