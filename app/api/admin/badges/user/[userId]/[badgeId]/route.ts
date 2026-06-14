import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requirePermission } from "../../../../../../lib/auth/requireAuthContext";

function svc() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );
}

type Params = { params: Promise<{ userId: string; badgeId: string }> };

/* ── POST /api/admin/badges/user/[userId]/[badgeId] ──────────────────────────
   Assigns badge to user. No-op if already assigned (UNIQUE constraint).    */
export async function POST(req: Request, { params }: Params) {
  let assignedBy: string;
  try {
    const ctx = await requirePermission(req, "manage_badges");
    assignedBy = ctx.userId;
  } catch (e) {
    if (e instanceof Response) return e;
    return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });
  }

  const { userId, badgeId } = await params;
  const db = svc();

  const { data, error } = await db
    .from("user_badges")
    .upsert(
      { user_id: userId, badge_id: Number(badgeId), assigned_by: assignedBy, assigned_at: new Date().toISOString() },
      { onConflict: "user_id,badge_id" }
    )
    .select()
    .single();

  if (error) return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  return NextResponse.json({ success: true, data }, { status: 201 });
}

/* ── DELETE /api/admin/badges/user/[userId]/[badgeId] ────────────────────────
   Removes badge assignment from user.                                       */
export async function DELETE(req: Request, { params }: Params) {
  try { await requirePermission(req, "manage_badges"); }
  catch (e) { if (e instanceof Response) return e; return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 }); }

  const { userId, badgeId } = await params;
  const db = svc();
  const { error } = await db
    .from("user_badges")
    .delete()
    .eq("user_id", userId)
    .eq("badge_id", Number(badgeId));

  if (error) return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  return NextResponse.json({ success: true });
}
