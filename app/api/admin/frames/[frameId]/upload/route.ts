import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requirePermission } from "../../../../../lib/auth/requireAuthContext";

const ALLOWED_TYPES = new Set([
  "image/png", "image/webp", "image/gif",
  "image/apng", "image/vnd.mozilla.apng",
]);
const MAX_BYTES = 5 * 1024 * 1024; // 5 MB

function svc() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );
}

/* ── POST /api/admin/frames/[frameId]/upload ────────────────────────────────
   FormData fields:
     file      — the frame image (PNG/WEBP/GIF/APNG, max 5 MB)
     slot      — "image" (default) | "preview"

   Returns { success, url } where url is the public Supabase storage URL.   */
export async function POST(
  req: Request,
  { params }: { params: Promise<{ frameId: string }> }
) {
  try { await requirePermission(req, "manage_frames"); }
  catch (e) { if (e instanceof Response) return e; return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 }); }

  const { frameId } = await params;
  const formData = await req.formData();
  const file = formData.get("file") as File | null;
  const slot = (formData.get("slot") as string | null) ?? "image"; // "image" | "preview"

  if (!file) return NextResponse.json({ success: false, error: "No file provided" }, { status: 400 });
  if (!ALLOWED_TYPES.has(file.type))
    return NextResponse.json({ success: false, error: "Unsupported format. Use PNG, WEBP, GIF, or APNG." }, { status: 415 });
  if (file.size > MAX_BYTES)
    return NextResponse.json({ success: false, error: "File too large (max 5 MB)" }, { status: 413 });

  const db = svc();
  const bytes  = await file.arrayBuffer();
  const buffer = Buffer.from(bytes);
  const ext    = file.name.split(".").pop() ?? "png";
  const path   = `frame-${frameId}-${slot}-${Date.now()}.${ext}`;

  const { error: uploadErr } = await db.storage
    .from("frames")
    .upload(path, buffer, { contentType: file.type, upsert: true });

  if (uploadErr) return NextResponse.json({ success: false, error: uploadErr.message }, { status: 500 });

  const { data: { publicUrl } } = db.storage.from("frames").getPublicUrl(path);

  // Persist the URL back to the frames row
  const field = slot === "preview" ? "preview_url" : "image_url";
  const { error: updateErr } = await db
    .from("frames")
    .update({ [field]: publicUrl, updated_at: new Date().toISOString() })
    .eq("id", Number(frameId));

  if (updateErr) return NextResponse.json({ success: false, error: updateErr.message }, { status: 500 });

  return NextResponse.json({ success: true, url: publicUrl });
}
