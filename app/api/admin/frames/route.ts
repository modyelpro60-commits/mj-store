import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requirePermission } from "../../../lib/auth/requireAuthContext";

function svc() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );
}

/* ── GET /api/admin/frames ───────────────────────────────────────────────────
   Returns all frames, ordered by sort_order then created_at.               */
export async function GET(req: Request) {
  try { await requirePermission(req, "manage_frames"); }
  catch (e) { if (e instanceof Response) return e; return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 }); }

  const db = svc();
  const { data, error } = await db
    .from("frames")
    .select("id, name, slug, description, image_url, preview_url, frame_type, category, rarity, is_active, sort_order, created_at, updated_at")
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: false });

  if (error) return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  return NextResponse.json({ success: true, data: data ?? [] });
}

/* ── POST /api/admin/frames ─────────────────────────────────────────────────
   Body: { name, slug, description?, image_url?, preview_url?,
           frame_type?, category?, rarity?, sort_order? }                   */
export async function POST(req: Request) {
  try { await requirePermission(req, "manage_frames"); }
  catch (e) { if (e instanceof Response) return e; return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 }); }

  const body = await req.json() as Record<string, unknown>;
  const { name, slug, description, image_url, preview_url, frame_type, category, rarity, sort_order } = body;

  if (!name || typeof name !== "string" || !name.trim())
    return NextResponse.json({ success: false, error: "Name is required" }, { status: 400 });
  if (!slug || typeof slug !== "string" || !/^[a-z0-9-]+$/.test(slug.trim()))
    return NextResponse.json({ success: false, error: "Slug must be lowercase letters, numbers, and hyphens" }, { status: 400 });

  const db = svc();
  const { data, error } = await db
    .from("frames")
    .insert({
      name:        String(name).trim(),
      slug:        String(slug).trim(),
      description: description ? String(description).trim() : null,
      image_url:   image_url   ? String(image_url)   : null,
      preview_url: preview_url ? String(preview_url) : null,
      frame_type:  frame_type  ? String(frame_type)  : "static",
      category:    category    ? String(category)    : "special",
      rarity:      rarity      ? String(rarity)      : "common",
      sort_order:  typeof sort_order === "number" ? sort_order : 0,
    })
    .select()
    .single();

  if (error) {
    if (error.code === "23505") return NextResponse.json({ success: false, error: "A frame with that slug already exists." }, { status: 409 });
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
  return NextResponse.json({ success: true, data }, { status: 201 });
}
