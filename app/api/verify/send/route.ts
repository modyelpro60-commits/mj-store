import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { normalizeEmail, sendEmailOtp } from "../../../lib/email/otp";
import { getClientIp, rateLimit, tooManyRequests } from "../../../lib/security/rateLimit";

function svc() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );
}

/* POST /api/verify/send  { email } → send an email OTP (rate-limited).
   Protections: per-IP cap, per-email 60s cooldown, per-email hourly cap. */
export async function POST(req: Request) {
  const raw = (await req.json().catch(() => ({}))) as { email?: string };
  const email = normalizeEmail(raw.email ?? "");

  if (!email) {
    return NextResponse.json({ success: false, error: "اكتب إيميل صحيح" }, { status: 400 });
  }

  const db = svc();
  const ip = getClientIp(req);

  // Per-IP: max 10 sends / hour (email-bomb / automated abuse).
  const ipLimit = await rateLimit(db, "otp_send:ip", ip, 10, 3600);
  if (!ipLimit.ok) {
    return tooManyRequests(ipLimit.retryAfter, `Too many codes requested from your network. Try again in ${ipLimit.retryAfter}s.`);
  }

  // Per-email: 60s cooldown between sends (resend abuse).
  const cooldown = await rateLimit(db, "otp_send:email:cooldown", email, 1, 60);
  if (!cooldown.ok) {
    return tooManyRequests(cooldown.retryAfter, `Please wait ${cooldown.retryAfter}s before requesting another code.`);
  }

  // Per-email: max 5 sends / hour.
  const hourly = await rateLimit(db, "otp_send:email:hourly", email, 5, 3600);
  if (!hourly.ok) {
    return tooManyRequests(hourly.retryAfter, `Too many codes requested for this email. Try again in ${Math.ceil(hourly.retryAfter / 60)} min.`);
  }

  const result = await sendEmailOtp(email);
  if (!result.ok) {
    return NextResponse.json({ success: false, error: result.error ?? "تعذّر الإرسال" }, { status: 502 });
  }

  return NextResponse.json({ success: true });
}
