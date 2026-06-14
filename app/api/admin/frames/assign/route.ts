import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requirePermission } from "../../../../lib/auth/requireAuthContext";

function svc() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );
}

/* ── GET /api/admin/frames/assign ───────────────────────────────────────────
   Returns all rule-based assignments (loyalty / vip / role).              */
export async function GET(req: Request) {
  try { await requirePermission(req, "manage_frames"); }
  catch (e) { if (e instanceof Response) return e; return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 }); }

  const db = svc();
  const { data, error } = await db
    .from("frame_assignments")
    .select("id, frame_id, assignment_type, assignment_key, created_at, frames(id, name, slug, image_url, preview_url, rarity, is_active)")
    .order("assignment_type")
    .order("assignment_key");

  if (error) return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  return NextResponse.json({ success: true, data: data ?? [] });
}

/* ── POST /api/admin/frames/assign ──────────────────────────────────────────
   Body: { frame_id, assignment_type: "loyalty"|"vip"|"role", assignment_key }
   Upserts — replaces any existing assignment for the same (type, key).    */
export async function POST(req: Request) {
  try { await requirePermission(req, "manage_frames"); }
  catch (e) { if (e instanceof Response) return e; return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 }); }

  const body = await req.json() as { frame_id?: number; assignment_type?: string; assignment_key?: string };
  const { frame_id, assignment_type, assignment_key } = body;

  if (!frame_id || !assignment_type || !assignment_key)
    return NextResponse.json({ success: false, error: "frame_id, assignment_type, and assignment_key are required" }, { status: 400 });

  if (!["loyalty","vip","role"].includes(assignment_type))
    return NextResponse.json({ success: false, error: "assignment_type must be loyalty, vip, or role" }, { status: 400 });

  const db = svc();
  const { data, error } = await db
    .from("frame_assignments")
    .upsert(
      { frame_id, assignment_type, assignment_key },
      { onConflict: "assignment_type,assignment_key" }
    )
    .select()
    .single();

  if (error) return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  return NextResponse.json({ success: true, data }, { status: 201 });
}

/* ── DELETE /api/admin/frames/assign?type=loyalty&key=bronze ────────────── */
export async function DELETE(req: Request) {
  try { await requirePermission(req, "manage_frames"); }
  catch (e) { if (e instanceof Response) return e; return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 }); }

  const { searchParams } = new URL(req.url);
  const type = searchParams.get("type");
  const key  = searchParams.get("key");
  const id   = searchParams.get("id");

  const db = svc();
  if (id) {
    const { error } = await db.from("frame_assignments").delete().eq("id", Number(id));
    if (error) return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  } else if (type && key) {
    const { error } = await db.from("frame_assignments").delete().eq("assignment_type", type).eq("assignment_key", key);
    if (error) return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  } else {
    return NextResponse.json({ success: false, error: "Provide id or type+key" }, { status: 400 });
  }
  return NextResponse.json({ success: true });
}
