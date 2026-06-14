import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requirePermission } from "../../../../../lib/auth/requireAuthContext";

const VALID_COLORS = ["purple","blue","green","amber","red","pink","cyan","orange"] as const;
type TagColor = (typeof VALID_COLORS)[number];

function svc() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );
}

/* ── POST /api/admin/customers/[userId]/tags ─────────────────────────────── */
export async function POST(
  req: Request,
  { params }: { params: Promise<{ userId: string }> }
) {
  const { userId } = await params;

  try {
    await requirePermission(req, "view_users");
  } catch (err) {
    if (err instanceof Response) return err;
    return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });
  }

  const body = (await req.json()) as { tag?: string; color?: string };
  const tag   = body.tag?.trim().toLowerCase().slice(0, 50) ?? "";
  const color = (VALID_COLORS.includes(body.color as TagColor) ? body.color : "purple") as TagColor;

  if (!tag || tag.length < 1) {
    return NextResponse.json({ success: false, error: "Tag is required." }, { status: 422 });
  }

  const db = svc();

  const { data, error } = await db
    .from("customer_tags")
    .insert({ customer_id: userId, tag, color })
    .select("id,tag,color,created_at")
    .single();

  if (error) {
    // Unique violation → tag already exists
    if (error.code === "23505") {
      return NextResponse.json(
        { success: false, error: "Tag already exists for this customer." },
        { status: 409 }
      );
    }
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }

  return NextResponse.json({ success: true, data });
}
