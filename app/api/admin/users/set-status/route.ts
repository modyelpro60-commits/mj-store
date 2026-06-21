import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requirePermission } from "../../../../lib/auth/requireAuthContext";
import { loadTargetRank, guardTargetModification } from "../../../../lib/auth/userTargetGuard";
import { createNotification } from "../../../../../lib/notifications/createNotification";

const STATUS_OPTIONS = ["Active", "Suspended", "Banned"] as const;
type StatusOption = (typeof STATUS_OPTIONS)[number];

function parseStatus(value: unknown): StatusOption | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim();
  return (STATUS_OPTIONS as readonly string[]).includes(normalized)
    ? (normalized as StatusOption)
    : null;
}

export async function POST(req: Request) {
  try {
    let admin: Awaited<ReturnType<typeof requirePermission>>;
    try {
      admin = await requirePermission(req, "ban_users");
    } catch (err) {
      if (err instanceof Response) return err;
      return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });
    }

    const body = (await req.json()) as { userId?: string; status?: unknown };
    const targetUserId = body.userId?.trim();
    const nextStatus = parseStatus(body.status);

    if (!targetUserId) {
      return NextResponse.json({ success: false, error: "Missing userId" }, { status: 400 });
    }
    if (!nextStatus) {
      return NextResponse.json({ success: false, error: "Invalid status" }, { status: 400 });
    }

    // Actor cannot suspend/ban themselves.
    if (targetUserId === admin.userId && nextStatus !== "Active") {
      return NextResponse.json(
        { success: false, error: "You cannot suspend or ban yourself." },
        { status: 403 }
      );
    }

    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    );

    // ── Owner protection + hierarchy ──────────────────────────────────────────
    const target = await loadTargetRank(supabase, targetUserId);
    if (!target) {
      return NextResponse.json({ success: false, error: "User not found" }, { status: 404 });
    }
    // The Owner can NEVER be suspended or banned — by anyone, including the Owner.
    if (target.isOwner && nextStatus !== "Active") {
      return NextResponse.json(
        { success: false, error: "The Owner account cannot be suspended or banned." },
        { status: 403 }
      );
    }
    const guardErr = guardTargetModification(admin, target);
    if (guardErr) {
      return NextResponse.json({ success: false, error: guardErr }, { status: 403 });
    }

    const { error: updateError } = await supabase
      .from("profiles")
      .update({ status: nextStatus })
      .eq("id", targetUserId);

    if (updateError) {
      return NextResponse.json({ success: false, error: updateError.message }, { status: 500 });
    }

    // — Notification (additive) ————————————————————————————————————
    if (targetUserId !== admin.userId) {
      const statusMsg =
        nextStatus === "Active"    ? "Your account has been reactivated." :
        nextStatus === "Suspended" ? "Your account has been suspended. Contact support for help." :
                                     "Your account has been banned.";
      void createNotification({
        userId:  targetUserId,
        type:    "status_changed",
        title:   `Account Status: ${nextStatus}`,
        message: statusMsg,
        link:    "/account",
      });
    }
    // ——————————————————————————————————————————————————————————————

    return NextResponse.json({ success: true });
  } catch (err) {
    if (err instanceof Response) return err;
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
