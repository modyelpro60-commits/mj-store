import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requirePermission } from "../../../lib/auth/requireAuthContext";

function svc() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );
}

/* ── GET /api/admin/avatars ──────────────────────────────────────────────────
   Returns all avatar assignments (role / vip / loyalty → image_url).         */
export async function GET(req: Request) {
  try { await requirePermission(req, "manage_frames"); }
  catch (e) { if (e instanceof Response) return e; return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 }); }

  const db = svc();
  const { data, error } = await db
    .from("avatar_assignments")
    .select("id, assignment_type, assignment_key, image_url, updated_at")
    .order("assignment_type")
    .order("assignment_key");

  if (error) return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  return NextResponse.json({ success: true, data: data ?? [] });
}

/* ── DELETE /api/admin/avatars?type=role&key=owner ──────────────────────────
   Removes the avatar assigned to a given (type, key).                        */
export async function DELETE(req: Request) {
  try { await requirePermission(req, "manage_frames"); }
  catch (e) { if (e instanceof Response) return e; return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 }); }

  const { searchParams } = new URL(req.url);
  const type = searchParams.get("type");
  const key  = searchParams.get("key");

  if (!type || !key) {
    return NextResponse.json({ success: false, error: "type and key are required" }, { status: 400 });
  }

  const db = svc();
  const { error } = await db
    .from("avatar_assignments")
    .delete()
    .eq("assignment_type", type)
    .eq("assignment_key", key);

  if (error) return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  return NextResponse.json({ success: true });
}
