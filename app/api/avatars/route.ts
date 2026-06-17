import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

/* ── GET /api/avatars ────────────────────────────────────────────────────────
   Public, unauthenticated. Returns all rule-based avatar assignments so the
   client can resolve a user's base avatar by Role / VIP / Loyalty.
   The data is non-sensitive (image URLs keyed by role/tier/level).
   ─────────────────────────────────────────────────────────────────────────── */
export async function GET() {
  const db = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );

  const { data, error } = await db
    .from("avatar_assignments")
    .select("assignment_type, assignment_key, image_url");

  if (error) {
    // Table may not exist yet (migration not applied) — degrade gracefully.
    return NextResponse.json({ success: true, data: [] });
  }

  return NextResponse.json({ success: true, data: data ?? [] });
}
