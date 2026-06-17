import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requireActiveUser } from "../../../lib/auth/requireAuthContext";

/* ── Privacy shape ────────────────────────────────────────────────────────── */
const DEFAULT_PRIVACY = {
  show_orders_count:     true,
  show_total_spent:      true,
  show_reviews:          true,
  show_recent_purchases: true,
} as const;

type PrivacyKey = keyof typeof DEFAULT_PRIVACY;
const ALLOWED_KEYS = new Set<string>(Object.keys(DEFAULT_PRIVACY));

function svc() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );
}

/* ── GET /api/account/privacy ─────────────────────────────────────────────── */
export async function GET(req: Request) {
  let ctx;
  try { ctx = await requireActiveUser(req); }
  catch (e) { if (e instanceof Response) return e; return NextResponse.json({ success: false }, { status: 401 }); }

  const { data } = await svc()
    .from("profiles")
    .select("profile_privacy")
    .eq("id", ctx.userId)
    .maybeSingle();

  const privacy = (data as { profile_privacy?: Record<string, boolean> } | null)?.profile_privacy ?? DEFAULT_PRIVACY;
  return NextResponse.json({ success: true, privacy: { ...DEFAULT_PRIVACY, ...privacy } });
}

/* ── PATCH /api/account/privacy ───────────────────────────────────────────── */
export async function PATCH(req: Request) {
  let ctx;
  try { ctx = await requireActiveUser(req); }
  catch (e) { if (e instanceof Response) return e; return NextResponse.json({ success: false }, { status: 401 }); }

  let body: Record<string, unknown>;
  try { body = await req.json(); }
  catch { return NextResponse.json({ success: false, error: "Invalid JSON" }, { status: 400 }); }

  // Build patch — only boolean values for allowed keys
  const patch: Record<string, boolean> = {};
  for (const [k, v] of Object.entries(body)) {
    if (ALLOWED_KEYS.has(k) && typeof v === "boolean") {
      patch[k as PrivacyKey] = v;
    }
  }
  if (Object.keys(patch).length === 0) {
    return NextResponse.json({ success: false, error: "No valid fields" }, { status: 400 });
  }

  // Read current then merge
  const db = svc();
  const { data: current } = await db
    .from("profiles")
    .select("profile_privacy")
    .eq("id", ctx.userId)
    .maybeSingle();

  const currentPrivacy = (current as { profile_privacy?: Record<string, boolean> } | null)?.profile_privacy ?? DEFAULT_PRIVACY;
  const merged = { ...DEFAULT_PRIVACY, ...currentPrivacy, ...patch };

  const { error } = await db
    .from("profiles")
    .update({ profile_privacy: merged })
    .eq("id", ctx.userId);

  if (error) return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  return NextResponse.json({ success: true, privacy: merged });
}
