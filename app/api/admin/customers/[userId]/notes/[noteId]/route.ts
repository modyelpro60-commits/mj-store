import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requirePermission } from "../../../../../../lib/auth/requireAuthContext";

function svc() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );
}

/* ── DELETE /api/admin/customers/[userId]/notes/[noteId] ─────────────────── */
export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ userId: string; noteId: string }> }
) {
  const { noteId } = await params;

  try {
    await requirePermission(req, "view_users");
  } catch (err) {
    if (err instanceof Response) return err;
    return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });
  }

  const db = svc();
  const { error } = await db
    .from("customer_notes")
    .delete()
    .eq("id", Number(noteId));

  if (error) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }

  return NextResponse.json({ success: true });
}
