import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requirePermission } from "../../../../../lib/auth/requireAuthContext";

function svc() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );
}

/* ── POST /api/admin/customers/[userId]/notes ────────────────────────────── */
export async function POST(
  req: Request,
  { params }: { params: Promise<{ userId: string }> }
) {
  const { userId } = await params;

  let ctx;
  try {
    ctx = await requirePermission(req, "view_users");
  } catch (err) {
    if (err instanceof Response) return err;
    return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });
  }

  const body = (await req.json()) as { body?: string };
  const noteBody = body.body?.trim() ?? "";

  if (!noteBody || noteBody.length < 1 || noteBody.length > 2000) {
    return NextResponse.json(
      { success: false, error: "Note must be 1–2000 characters." },
      { status: 422 }
    );
  }

  const db = svc();

  // Verify customer exists
  const { data: customer } = await db
    .from("profiles")
    .select("id")
    .eq("id", userId)
    .maybeSingle();

  if (!customer) {
    return NextResponse.json({ success: false, error: "Customer not found" }, { status: 404 });
  }

  const { data: note, error } = await db
    .from("customer_notes")
    .insert({ customer_id: userId, staff_id: ctx.userId, body: noteBody })
    .select("id,body,created_at,staff_id")
    .single();

  if (error) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }

  // Enrich with staff name
  const { data: staffProf } = await db
    .from("profiles")
    .select("full_name")
    .eq("id", ctx.userId)
    .maybeSingle();

  return NextResponse.json({
    success: true,
    data: {
      ...(note as object),
      staffName: (staffProf as { full_name: string | null } | null)?.full_name ?? "Staff",
    },
  });
}
