import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getClientIp, peekRateLimit, recordRateHit, tooManyRequests } from "../../../lib/security/rateLimit";

/* POST /api/auth/login  { email, password }
   Rate-limited server-side sign-in (brute-force / credential-stuffing
   resistance). On success returns the session tokens for the client to
   establish its Supabase session. Only FAILED attempts count toward the limit. */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { email?: string; password?: string };
  const email = (body.email ?? "").trim().toLowerCase();
  const password = String(body.password ?? "");

  if (!email || !password) {
    return NextResponse.json({ success: false, error: "Email and password are required." }, { status: 400 });
  }

  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
  const ip = getClientIp(req);

  // Per-IP: 20 failed / 10 min (credential stuffing). Per-email: 8 failed / 10 min (brute force).
  const ipL = await peekRateLimit(db, "login:ip", ip, 20, 600);
  if (!ipL.ok) return tooManyRequests(ipL.retryAfter, `Too many login attempts. Try again in ${ipL.retryAfter}s.`);
  const emL = await peekRateLimit(db, "login:email", email, 8, 600);
  if (!emL.ok) return tooManyRequests(emL.retryAfter, `Too many login attempts for this account. Try again in ${emL.retryAfter}s.`);

  const anon = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
  const { data, error } = await anon.auth.signInWithPassword({ email, password });

  if (error || !data.session) {
    // Count only failures. Generic message (no user enumeration).
    await recordRateHit(db, "login:ip", ip);
    await recordRateHit(db, "login:email", email);
    return NextResponse.json({ success: false, error: "Invalid email or password." }, { status: 401 });
  }

  return NextResponse.json({
    success: true,
    access_token: data.session.access_token,
    refresh_token: data.session.refresh_token,
  });
}
