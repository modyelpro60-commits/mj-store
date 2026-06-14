import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requirePermission } from "../../../../../lib/auth/requireAuthContext";

function svc() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );
}

type Params = { params: Promise<{ userId: string }> };

/* ── GET /api/admin/badges/user/[userId] ─────────────────────────────────────
   Returns all badges currently assigned to a user.                          */
export async function GET(req: Request, { params }: Params) {
  try { await requirePermission(req, "manage_badges"); }
  catch (e) { if (e instanceof Response) return e; return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 }); }

  const { userId } = await params;
  const db = svc();

  const { data, error } = await db
    .from("user_badges")
    .select("id, assigned_at, badges(id, name, slug, icon_url, description, color, is_active)")
    .eq("user_id", userId)
    .order("assigned_at", { ascending: true });

  if (error) return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  return NextResponse.json({ success: true, data: data ?? [] });
}
