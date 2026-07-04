import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requireRole, type UserRole } from "../../lib/auth/requireAuthContext";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

const PRODUCT_IMAGE_ROLES: UserRole[] = ["admin", "moderator"];
const MAX_BYTES = 8 * 1024 * 1024; // 8 MB

export async function POST(req: Request) {
  // Admin + Moderator
  try {
    await requireRole(req, PRODUCT_IMAGE_ROLES);
  } catch (err) {
    if (err instanceof Response) return err;
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
    const formData = await req.formData();
    const file = formData.get("file") as File | null;

    if (!file) {
      console.warn("[upload-image] No file uploaded");
      return NextResponse.json(
        { success: false, error: "No file uploaded" },
        { status: 400 }
      );
    }

    if (!file.type.startsWith("image/")) {
      return NextResponse.json(
        { success: false, error: "File must be an image" },
        { status: 400 }
      );
    }
    if (file.size > MAX_BYTES) {
      return NextResponse.json(
        { success: false, error: "Image too large (max 8MB)" },
        { status: 400 }
      );
    }

    console.log("[upload-image] Received file:", file.name, "size:", file.size, "type:", file.type);

    const bytes = await file.arrayBuffer();
    const buffer = Buffer.from(bytes);

    // Sanitize the filename — never trust the client-supplied name in a storage key.
    const safeName = file.name.replace(/[^\w.\-]/g, "_");
    const fileName = `${Date.now()}-${safeName}`;

    console.log("[upload-image] Uploading to storage as:", fileName);

    const { error: uploadError } = await supabase.storage
      .from("product-images")
      .upload(fileName, buffer, {
        contentType: file.type,
        upsert: false,
      });

    if (uploadError) {
      console.error("[upload-image] Storage upload failed:", uploadError.message);
      return NextResponse.json({
        success: false,
        error: uploadError.message,
      });
    }

    const {
      data: { publicUrl },
    } = supabase.storage.from("product-images").getPublicUrl(fileName);

    console.log("[upload-image] Upload successful, public URL:", publicUrl);

    return NextResponse.json({
      success: true,
      url: publicUrl,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    console.error("[upload-image] Unexpected error:", message);
    return NextResponse.json({
      success: false,
      error: message,
    });
  }
}
