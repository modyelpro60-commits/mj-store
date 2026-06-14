import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requirePermission } from "../../../../../lib/auth/requireAuthContext";

function svc() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );
}

type Params = { params: Promise<{ userId: string }> };

/* ── GET /api/admin/frames/user/[userId] ─────────────────────────────────────
   Returns the manual frame override for a user (null if none set).          */
export async function GET(req: Request, { params }: Params) {
  try { await requirePermission(req, "manage_frames"); }
  catch (e) { if (e instanceof Response) return e; return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 }); }

  const { userId } = await params;
  const db = svc();

  const { data, error } = await db
    .from("user_frames")
    .select("user_id, frame_id, assigned_at, frames(id, name, slug, image_url, preview_url, frame_type, rarity, is_active)")
    .eq("user_id", userId)
    .maybeSingle();

  if (error) return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  return NextResponse.json({ success: true, data: data ?? null });
}

/* ── POST /api/admin/frames/user/[userId] ────────────────────────────────────
   Body: { frame_id }
   Sets or replaces the manual frame override for the given user.            */
export async function POST(req: Request, { params }: Params) {
  let assignedBy: string;
  try {
    const ctx = await requirePermission(req, "manage_frames");
    assignedBy = ctx.userId;
  } catch (e) {
    if (e instanceof Response) return e;
    return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });
  }

  const { userId } = await params;
  const body = await req.json() as { frame_id?: number };
  const { frame_id } = body;

  if (!frame_id) return NextResponse.json({ success: false, error: "frame_id is required" }, { status: 400 });

  const db = svc();
  const { data, error } = await db
    .from("user_frames")
    .upsert({ user_id: userId, frame_id, assigned_by: assignedBy, assigned_at: new Date().toISOString() },
             { onConflict: "user_id" })
    .select()
    .single();

  if (error) return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  return NextResponse.json({ success: true, data }, { status: 201 });
}

/* ── DELETE /api/admin/frames/user/[userId] ──────────────────────────────────
   Removes the manual frame override, reverting the user to rule-based resolution. */
export async function DELETE(req: Request, { params }: Params) {
  try { await requirePermission(req, "manage_frames"); }
  catch (e) { if (e instanceof Response) return e; return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 }); }

  const { userId } = await params;
  const db = svc();
  const { error } = await db.from("user_frames").delete().eq("user_id", userId);
  if (error) return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  return NextResponse.json({ success: true });
}
