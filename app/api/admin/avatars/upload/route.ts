import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requirePermission } from "../../../../lib/auth/requireAuthContext";

const ALLOWED_TYPES = new Set([
  "image/png", "image/webp", "image/gif",
  "image/apng", "image/vnd.mozilla.apng", "image/jpeg",
]);
const MAX_BYTES = 5 * 1024 * 1024; // 5 MB

const VALID_TYPES = new Set(["role", "vip", "loyalty"]);
// VIP + loyalty keys are canonical; role keys are validated dynamically against
// the DB `roles` table so newly-created roles work without code changes.
const VALID_KEYS: Record<string, Set<string>> = {
  vip:     new Set(["vip", "trusted", "verified"]),
  loyalty: new Set(["bronze", "silver", "gold", "platinum", "diamond", "elite"]),
};

function svc() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );
}

/* ── POST /api/admin/avatars/upload ──────────────────────────────────────────
   FormData: file, type ("role"|"vip"|"loyalty"), key (e.g. "owner"|"vip"|"gold")
   Uploads the image to the "avatars" bucket and upserts the (type,key) row.
   Returns { success, url }.                                                   */
export async function POST(req: Request) {
  try { await requirePermission(req, "manage_frames"); }
  catch (e) { if (e instanceof Response) return e; return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 }); }

  const formData = await req.formData();
  const file = formData.get("file") as File | null;
  const type = (formData.get("type") as string | null)?.trim() ?? "";
  const key  = (formData.get("key")  as string | null)?.trim() ?? "";

  if (!file) return NextResponse.json({ success: false, error: "No file provided" }, { status: 400 });
  if (!VALID_TYPES.has(type) || !key)
    return NextResponse.json({ success: false, error: "Invalid type/key" }, { status: 400 });
  if (!ALLOWED_TYPES.has(file.type))
    return NextResponse.json({ success: false, error: "Unsupported format. Use PNG, WEBP, GIF, APNG, or JPEG." }, { status: 415 });
  if (file.size > MAX_BYTES)
    return NextResponse.json({ success: false, error: "File too large (max 5 MB)" }, { status: 413 });

  const db = svc();

  // Validate the key: role keys come from the DB roles table (dynamic);
  // vip/loyalty keys are the canonical fixed sets.
  if (type === "role") {
    const { data: roleRow } = await db.from("roles").select("slug").eq("slug", key).maybeSingle();
    if (!roleRow) return NextResponse.json({ success: false, error: "Unknown role" }, { status: 400 });
  } else if (!VALID_KEYS[type]?.has(key)) {
    return NextResponse.json({ success: false, error: "Invalid type/key" }, { status: 400 });
  }
  const bytes  = await file.arrayBuffer();
  const buffer = Buffer.from(bytes);
  const ext    = file.name.split(".").pop() ?? "png";
  const path   = `avatar-${type}-${key}-${Date.now()}.${ext}`;

  const { error: uploadErr } = await db.storage
    .from("avatars")
    .upload(path, buffer, { contentType: file.type, upsert: true });

  if (uploadErr) return NextResponse.json({ success: false, error: uploadErr.message }, { status: 500 });

  const { data: { publicUrl } } = db.storage.from("avatars").getPublicUrl(path);

  const { error: upsertErr } = await db
    .from("avatar_assignments")
    .upsert(
      { assignment_type: type, assignment_key: key, image_url: publicUrl, updated_at: new Date().toISOString() },
      { onConflict: "assignment_type,assignment_key" }
    );

  if (upsertErr) return NextResponse.json({ success: false, error: upsertErr.message }, { status: 500 });

  return NextResponse.json({ success: true, url: publicUrl });
}
