import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getClientIp, rateLimit, tooManyRequests } from "../../../lib/security/rateLimit";

/* POST /api/auth/reset  { email, redirectTo? }
   Rate-limited password-reset request. Always returns a generic success so it
   cannot be used to enumerate accounts. */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { email?: string; redirectTo?: string };
  const email = (body.email ?? "").trim().toLowerCase();

  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    return NextResponse.json({ success: false, error: "Enter a valid email." }, { status: 400 });
  }

  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
  const ip = getClientIp(req);

  // Per-IP: 10 / hour. Per-email: 3 / hour (reset abuse / inbox spam).
  const ipL = await rateLimit(db, "reset:ip", ip, 10, 3600);
  if (!ipL.ok) return tooManyRequests(ipL.retryAfter, `Too many reset requests. Try again in ${Math.ceil(ipL.retryAfter / 60)} min.`);
  const emL = await rateLimit(db, "reset:email", email, 3, 3600);
  if (!emL.ok) return tooManyRequests(emL.retryAfter, `Too many reset requests for this email. Try again later.`);

  const anon = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
  // Only allow same-origin redirects — never a client-supplied external URL
  // (open-redirect / phishing guard on the reset link).
  const redirectTo = (() => {
    if (typeof body.redirectTo !== "string") return undefined;
    try {
      const target = new URL(body.redirectTo);
      const self = new URL(req.url);
      return target.origin === self.origin ? target.toString() : undefined;
    } catch {
      return undefined;
    }
  })();
  // Fire-and-forget result; never reveal whether the email exists.
  await anon.auth.resetPasswordForEmail(email, redirectTo ? { redirectTo } : undefined).catch(() => {});

  return NextResponse.json({ success: true });
}
