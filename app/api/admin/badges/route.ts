import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requirePermission } from "../../../lib/auth/requireAuthContext";

function svc() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );
}

/* ── GET /api/admin/badges ───────────────────────────────────────────────────
   Returns all badges ordered by name.                                       */
export async function GET(req: Request) {
  try { await requirePermission(req, "manage_badges"); }
  catch (e) { if (e instanceof Response) return e; return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 }); }

  const db = svc();
  const { data, error } = await db
    .from("badges")
    .select("id, name, slug, icon_url, description, color, is_active, created_at, updated_at")
    .order("name", { ascending: true });

  if (error) return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  return NextResponse.json({ success: true, data: data ?? [] });
}

/* ── POST /api/admin/badges ─────────────────────────────────────────────────
   Body: { name, slug, icon_url?, description?, color? }                    */
export async function POST(req: Request) {
  try { await requirePermission(req, "manage_badges"); }
  catch (e) { if (e instanceof Response) return e; return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 }); }

  const body = await req.json() as Record<string, unknown>;
  const { name, slug, icon_url, description, color } = body;

  if (!name || typeof name !== "string" || !name.trim())
    return NextResponse.json({ success: false, error: "Name is required" }, { status: 400 });
  if (!slug || typeof slug !== "string" || !/^[a-z0-9-]+$/.test(String(slug).trim()))
    return NextResponse.json({ success: false, error: "Slug must be lowercase letters, numbers, and hyphens" }, { status: 400 });

  const db = svc();
  const { data, error } = await db
    .from("badges")
    .insert({
      name:        String(name).trim(),
      slug:        String(slug).trim(),
      icon_url:    icon_url    ? String(icon_url)    : null,
      description: description ? String(description) : null,
      color:       color       ? String(color)       : "#6366f1",
    })
    .select()
    .single();

  if (error) {
    if (error.code === "23505") return NextResponse.json({ success: false, error: "A badge with that slug already exists." }, { status: 409 });
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
  return NextResponse.json({ success: true, data }, { status: 201 });
}
