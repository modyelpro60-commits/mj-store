import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requirePermission } from "../../../../lib/auth/requireAuthContext";

function svc() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );
}

type Params = { params: Promise<{ badgeId: string }> };

/* ── GET /api/admin/badges/[badgeId] ─────────────────────────────────────── */
export async function GET(req: Request, { params }: Params) {
  try { await requirePermission(req, "manage_badges"); }
  catch (e) { if (e instanceof Response) return e; return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 }); }

  const { badgeId } = await params;
  const db = svc();
  const { data, error } = await db
    .from("badges")
    .select("*")
    .eq("id", Number(badgeId))
    .single();

  if (error || !data) return NextResponse.json({ success: false, error: "Badge not found" }, { status: 404 });
  return NextResponse.json({ success: true, data });
}

/* ── PATCH /api/admin/badges/[badgeId] ──────────────────────────────────────
   Accepts any subset of badge fields.                                       */
export async function PATCH(req: Request, { params }: Params) {
  try { await requirePermission(req, "manage_badges"); }
  catch (e) { if (e instanceof Response) return e; return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 }); }

  const { badgeId } = await params;
  const body = await req.json() as Record<string, unknown>;

  const allowed = ["name","slug","icon_url","description","color","is_active"] as const;
  const patch: Record<string, unknown> = {};
  for (const key of allowed) {
    if (key in body) patch[key] = body[key] ?? null;
  }
  if (Object.keys(patch).length === 0)
    return NextResponse.json({ success: false, error: "No fields to update" }, { status: 400 });

  patch.updated_at = new Date().toISOString();

  const db = svc();
  const { data, error } = await db
    .from("badges")
    .update(patch)
    .eq("id", Number(badgeId))
    .select()
    .single();

  if (error) {
    if (error.code === "23505") return NextResponse.json({ success: false, error: "Slug already in use" }, { status: 409 });
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
  return NextResponse.json({ success: true, data });
}

/* ── DELETE /api/admin/badges/[badgeId] ─────────────────────────────────── */
export async function DELETE(req: Request, { params }: Params) {
  try { await requirePermission(req, "manage_badges"); }
  catch (e) { if (e instanceof Response) return e; return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 }); }

  const { badgeId } = await params;
  const db = svc();
  const { error } = await db.from("badges").delete().eq("id", Number(badgeId));
  if (error) return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  return NextResponse.json({ success: true });
}
