import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { checkEmailOtp, normalizeEmail } from "../../../lib/email/otp";
import { getClientIp, rateLimit, tooManyRequests } from "../../../lib/security/rateLimit";

/* POST /api/verify/check  { email, code } → verify the email OTP (rate-limited) */
export async function POST(req: Request) {
  const raw = (await req.json().catch(() => ({}))) as { email?: string; code?: string };
  const email = normalizeEmail(raw.email ?? "");
  const code = (raw.code ?? "").trim();

  if (!email) {
    return NextResponse.json({ success: false, error: "إيميل غير صحيح" }, { status: 400 });
  }
  if (!/^\d{4,8}$/.test(code)) {
    return NextResponse.json({ success: false, error: "اكتب الكود" }, { status: 400 });
  }

  // Brute-force resistance on the code: cap attempts per IP and per email.
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
  const ip = getClientIp(req);
  const ipLimit = await rateLimit(db, "otp_check:ip", ip, 30, 600);          // 30 / 10 min per IP
  if (!ipLimit.ok) return tooManyRequests(ipLimit.retryAfter, `Too many attempts. Try again in ${ipLimit.retryAfter}s.`);
  const emailLimit = await rateLimit(db, "otp_check:email", email, 10, 600); // 10 / 10 min per email
  if (!emailLimit.ok) return tooManyRequests(emailLimit.retryAfter, `Too many attempts for this email. Try again in ${emailLimit.retryAfter}s.`);

  const result = await checkEmailOtp(email, code);
  if (!result.ok) {
    return NextResponse.json({ success: false, error: result.error ?? "الكود غير صحيح" }, { status: 400 });
  }

  return NextResponse.json({ success: true });
}
