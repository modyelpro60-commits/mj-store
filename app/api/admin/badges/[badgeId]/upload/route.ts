import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requirePermission } from "../../../../../lib/auth/requireAuthContext";

const ALLOWED_TYPES = new Set([
  "image/png", "image/webp", "image/gif",
  "image/apng", "image/vnd.mozilla.apng",
]);
const MAX_BYTES = 2 * 1024 * 1024; // 2 MB

function svc() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );
}

/* ── POST /api/admin/badges/[badgeId]/upload ────────────────────────────────
   FormData: { file }
   Uploads badge icon to `badges` storage bucket, updates icon_url in DB.   */
export async function POST(
  req: Request,
  { params }: { params: Promise<{ badgeId: string }> }
) {
  try { await requirePermission(req, "manage_badges"); }
  catch (e) { if (e instanceof Response) return e; return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 }); }

  const { badgeId } = await params;
  const formData = await req.formData();
  const file = formData.get("file") as File | null;

  if (!file) return NextResponse.json({ success: false, error: "No file provided" }, { status: 400 });
  if (!ALLOWED_TYPES.has(file.type))
    return NextResponse.json({ success: false, error: "Unsupported format. Use PNG, WEBP, GIF, or APNG." }, { status: 415 });
  if (file.size > MAX_BYTES)
    return NextResponse.json({ success: false, error: "File too large (max 2 MB)" }, { status: 413 });

  const db = svc();
  const bytes  = await file.arrayBuffer();
  const buffer = Buffer.from(bytes);
  const ext    = file.name.split(".").pop() ?? "png";
  const path   = `badge-${badgeId}-${Date.now()}.${ext}`;

  const { error: uploadErr } = await db.storage
    .from("badges")
    .upload(path, buffer, { contentType: file.type, upsert: true });

  if (uploadErr) return NextResponse.json({ success: false, error: uploadErr.message }, { status: 500 });

  const { data: { publicUrl } } = db.storage.from("badges").getPublicUrl(path);

  const { error: updateErr } = await db
    .from("badges")
    .update({ icon_url: publicUrl, updated_at: new Date().toISOString() })
    .eq("id", Number(badgeId));

  if (updateErr) return NextResponse.json({ success: false, error: updateErr.message }, { status: 500 });

  return NextResponse.json({ success: true, url: publicUrl });
}
