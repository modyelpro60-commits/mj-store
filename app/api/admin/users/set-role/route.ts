import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requireAdmin } from "../../../../lib/auth/requireAdmin";
import { createNotification } from "../../../../../lib/notifications/createNotification";

const LEGACY_POSITION: Record<string, number> = {
  owner: 100, admin: 80, moderator: 60, helper: 40, user: 10,
};
function posOf(row: { position?: number } | null, slug: string): number {
  return typeof row?.position === "number" ? row.position : (LEGACY_POSITION[slug] ?? 50);
}

/* ── POST /api/admin/users/set-role ──────────────────────────────────────────
   Assigns a (dynamic) role to a user. Roles are resolved from the DB `roles`
   table — no hardcoded role list. Hierarchy rules:
     • You can only assign a role STRICTLY below your own position.
     • You cannot change a user who currently holds a role at/above your rank.
     • Only an Owner may assign or remove the Owner role.
     • You cannot demote yourself out of Owner/Admin.
   ─────────────────────────────────────────────────────────────────────────── */
export async function POST(req: Request) {
  try {
    const admin = await requireAdmin(req);

    const body = (await req.json()) as { userId?: string; role?: unknown };
    const targetUserId = body.userId?.trim();
    const nextSlug = typeof body.role === "string" ? body.role.trim().toLowerCase() : null;

    if (!targetUserId) {
      return NextResponse.json({ success: false, error: "Missing userId" }, { status: 400 });
    }
    if (!nextSlug) {
      return NextResponse.json({ success: false, error: "Invalid role" }, { status: 400 });
    }

    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    );

    // Resolve the target role from the DB (dynamic — supports custom roles).
    const { data: nextRole } = await supabase
      .from("roles")
      .select("id, slug, name, position")
      .eq("slug", nextSlug)
      .maybeSingle();

    if (!nextRole) {
      return NextResponse.json({ success: false, error: "Unknown role" }, { status: 400 });
    }

    const { data: targetProfile, error: targetError } = await supabase
      .from("profiles")
      .select("id, role")
      .eq("id", targetUserId)
      .single();

    if (targetError || !targetProfile) {
      return NextResponse.json(
        { success: false, error: targetError?.message || "User not found" },
        { status: 404 }
      );
    }

    const currentSlug = (typeof targetProfile.role === "string" ? targetProfile.role : "user").toLowerCase();

    // Positions for hierarchy checks.
    const [{ data: curRoleRow }, { data: actorRoleRow }] = await Promise.all([
      supabase.from("roles").select("position").eq("slug", currentSlug).maybeSingle(),
      supabase.from("roles").select("position").eq("slug", admin.role).maybeSingle(),
    ]);

    const isOwner   = admin.role === "owner";
    const actorPos  = isOwner ? Number.MAX_SAFE_INTEGER : posOf(actorRoleRow, admin.role);
    const nextPos   = posOf(nextRole as { position?: number }, nextSlug);
    const currentPos = posOf(curRoleRow, currentSlug);

    // ── Security rules ──────────────────────────────────────────────────────

    // 1. Only owner can assign or remove the "owner" role.
    if (nextSlug === "owner" && !isOwner) {
      return NextResponse.json({ success: false, error: "Only an Owner can assign the Owner role." }, { status: 403 });
    }
    if (currentSlug === "owner" && !isOwner) {
      return NextResponse.json({ success: false, error: "Only an Owner can change another Owner's role." }, { status: 403 });
    }
    // 1b. The Owner can NEVER be demoted — by anyone, including the Owner.
    if (currentSlug === "owner" && nextSlug !== "owner") {
      return NextResponse.json({ success: false, error: "The Owner account cannot be demoted." }, { status: 403 });
    }

    // 2/3. Self-demotion guards.
    if (targetUserId === admin.userId && admin.role === "owner" && nextSlug !== "owner") {
      return NextResponse.json({ success: false, error: "Owners cannot remove their own Owner role." }, { status: 403 });
    }
    if (targetUserId === admin.userId && admin.role === "admin" && nextSlug !== "admin") {
      return NextResponse.json({ success: false, error: "Admins cannot remove their own Admin role." }, { status: 403 });
    }

    // 4. Hierarchy: cannot assign a role HIGHER than your own rank, nor re-rank
    //    a user who already holds a role higher than yours.
    if (!isOwner && (nextPos > actorPos || currentPos > actorPos)) {
      return NextResponse.json(
        { success: false, error: "You cannot assign a role higher than your own rank." },
        { status: 403 }
      );
    }

    // ── Apply update (role slug + role_id stay in sync) ──────────────────────
    const { error: updateError } = await supabase
      .from("profiles")
      .update({ role: nextRole.slug, role_id: nextRole.id })
      .eq("id", targetUserId);

    if (updateError) {
      return NextResponse.json({ success: false, error: updateError.message }, { status: 500 });
    }

    if (targetUserId !== admin.userId) {
      void createNotification({
        userId:  targetUserId,
        type:    "role_changed",
        title:   "Account Role Updated 🔑",
        message: `Your account role has been changed to "${nextRole.name}".`,
        link:    "/account",
      });
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    if (err instanceof Response) return err;
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
