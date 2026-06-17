"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import Link from "next/link";
import {
  ArrowLeft, ArrowRight, Check, Eye, EyeOff, Info, Loader2, Lock, Mail,
  MailCheck, Pencil, RotateCcw, User,
} from "lucide-react";
import { toast } from "sonner";
import AuthShell from "../../components/auth/AuthShell";
import AuthPreview from "../../components/auth/AuthPreview";
import OtpInput from "../../components/auth/OtpInput";
import { getSupabaseBrowserClient } from "../../lib/supabase-browser";

const RESEND_SECONDS = 60;

/* ════════════════════════════════════════════════════════════════
   PAGE
════════════════════════════════════════════════════════════════ */
export default function RegisterPage() {
  const router = useRouter();

  const [step, setStep] = useState<"details" | "verify">("details");
  const [name, setName]         = useState("");
  const [email, setEmail]       = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow]         = useState(false);
  const [code, setCode]         = useState("");

  const [sending, setSending]   = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [verified, setVerified] = useState(false);   // success animation
  const [creating, setCreating] = useState(false);
  const [error, setError]       = useState<string | null>(null);
  const [resendIn, setResendIn] = useState(0);

  const createdRef = useRef(false);

  // resend countdown
  useEffect(() => {
    if (resendIn <= 0) return;
    const t = setInterval(() => setResendIn((s) => (s <= 1 ? 0 : s - 1)), 1000);
    return () => clearInterval(t);
  }, [resendIn]);

  async function sendCode(initial: boolean) {
    if (sending) return;
    if (initial) {
      if (!name.trim())          { setError("Please enter your full name."); return; }
      if (!/.+@.+\..+/.test(email)) { setError("Please enter a valid email."); return; }
      if (password.length < 6)   { setError("Password must be at least 6 characters."); return; }
    }
    setSending(true); setError(null);
    try {
      const res = await fetch("/api/verify/send", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const d = await res.json();
      if (d.success) {
        setStep("verify");
        setResendIn(RESEND_SECONDS);
        if (!initial) toast.success("A new code is on its way.");
      } else {
        setError(d.error ?? "Couldn't send the code. Try again.");
      }
    } catch {
      setError("Couldn't send the code. Check your connection.");
    } finally {
      setSending(false);
    }
  }

  async function verifyCode(full?: string) {
    const c = (full ?? code).trim();
    if (verifying || c.length < 6) return;
    setVerifying(true); setError(null);
    try {
      const res = await fetch("/api/verify/check", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, code: c }),
      });
      const d = await res.json();
      if (d.success) {
        setVerified(true);
        void createAccount();
      } else {
        setError(d.error ?? "Invalid or expired code.");
        setCode("");
      }
    } catch {
      setError("Verification failed. Try again.");
    } finally {
      setVerifying(false);
    }
  }

  async function createAccount() {
    if (createdRef.current) return;
    createdRef.current = true;
    setCreating(true);
    try {
      const res = await fetch("/api/register", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, password }),
      });
      const d = await res.json();
      if (!d.success) {
        setError(d.error ?? "Could not create your account.");
        setVerified(false); setCreating(false); createdRef.current = false;
        return;
      }
      const { error: signInErr } = await getSupabaseBrowserClient().auth.signInWithPassword({ email, password });
      if (signInErr) { toast.success("Account created — please sign in."); router.push("/login"); return; }
      toast.success("Welcome to MJ Store! 🎉");
      router.push("/account");
    } catch {
      setError("Could not create your account.");
      setVerified(false); setCreating(false); createdRef.current = false;
    }
  }

  function changeEmail() {
    setStep("details"); setCode(""); setError(null); setResendIn(0);
  }

  return (
    <AuthShell
      brand={
        <AuthPreview
          headline={<>One account for <span className="bg-gradient-to-r from-purple-300 to-fuchsia-300 bg-clip-text text-transparent">everything</span></>}
          subline="Track purchases, get support, earn rewards, and build your profile."
        />
      }
    >
      <AnimatePresence mode="wait">
        {step === "details" ? (
          /* ───────────── STEP 1 · DETAILS ───────────── */
          <motion.div
            key="details"
            initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -16 }}
            transition={{ duration: 0.3 }}
          >
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-[11px] font-bold uppercase tracking-widest text-white/40">
              Create account
            </span>
            <h2 className="mt-4 text-3xl font-black tracking-tight">Create your account</h2>
            <p className="mt-1.5 text-sm text-white/40">Join the MJ Store community in under a minute.</p>

            <form onSubmit={(e) => { e.preventDefault(); void sendCode(true); }} className="mt-7 space-y-4" noValidate>
              {/* Full name */}
              <div>
                <label htmlFor="name" className="mb-1.5 block text-[13px] font-bold text-white/70">Full name</label>
                <div className="flex items-center gap-2.5 rounded-2xl border border-white/10 bg-white/[0.03] px-3.5 transition-colors focus-within:border-purple-400/50 focus-within:bg-purple-500/[0.04]">
                  <User className="h-4 w-4 text-white/30" />
                  <input id="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" autoComplete="name"
                    className="h-12 w-full bg-transparent text-sm text-white outline-none placeholder:text-white/25" />
                </div>
              </div>

              {/* Email */}
              <div>
                <label htmlFor="r-email" className="mb-1.5 block text-[13px] font-bold text-white/70">Email</label>
                <div className="flex items-center gap-2.5 rounded-2xl border border-white/10 bg-white/[0.03] px-3.5 transition-colors focus-within:border-purple-400/50 focus-within:bg-purple-500/[0.04]">
                  <Mail className="h-4 w-4 text-white/30" />
                  <input id="r-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" autoComplete="email"
                    className="h-12 w-full bg-transparent text-sm text-white outline-none placeholder:text-white/25" />
                </div>
              </div>

              {/* Password */}
              <div>
                <label htmlFor="r-pass" className="mb-1.5 block text-[13px] font-bold text-white/70">Password</label>
                <div className="flex items-center gap-2.5 rounded-2xl border border-white/10 bg-white/[0.03] px-3.5 transition-colors focus-within:border-purple-400/50 focus-within:bg-purple-500/[0.04]">
                  <Lock className="h-4 w-4 text-white/30" />
                  <input id="r-pass" type={show ? "text" : "password"} value={password} onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 6 characters" autoComplete="new-password"
                    className="h-12 w-full bg-transparent text-sm text-white outline-none placeholder:text-white/25" />
                  <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? "Hide password" : "Show password"}
                    className="rounded-lg p-1 text-white/30 transition-colors hover:text-white/70">
                    {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {/* Username auto-generated helper */}
              <div className="flex items-start gap-2 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2.5">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-purple-400/70" />
                <p className="text-[12px] leading-relaxed text-white/40">
                  Your username will be generated automatically and can be changed later.
                </p>
              </div>

              {error && (
                <div className="rounded-2xl border border-red-500/25 bg-red-500/10 px-4 py-3 text-sm text-red-200">{error}</div>
              )}

              <motion.button
                type="submit" disabled={sending} aria-busy={sending}
                whileHover={sending ? undefined : { y: -2, boxShadow: "0 14px 50px rgba(168,85,247,0.45)" }}
                whileTap={{ scale: 0.99 }}
                className="flex w-full items-center justify-center gap-2 rounded-2xl py-3.5 text-[15px] font-black text-white transition-all disabled:opacity-60"
                style={{ background: "linear-gradient(135deg,#7c3aed,#a855f7 55%,#d946ef)" }}
              >
                {sending ? <Loader2 className="h-5 w-5 animate-spin" /> : null}
                {sending ? "Sending code…" : "Continue"}
                {!sending && <ArrowRight className="h-5 w-5" />}
              </motion.button>
            </form>

            <p className="mt-6 text-center text-sm text-white/40">
              Already have an account?{" "}
              <Link href="/login" className="font-bold text-purple-300 hover:text-purple-200">Sign in</Link>
            </p>
          </motion.div>
        ) : (
          /* ───────────── STEP 2 · VERIFY ───────────── */
          <motion.div
            key="verify"
            initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -16 }}
            transition={{ duration: 0.3 }}
          >
            {verified ? (
              /* success */
              <div className="flex flex-col items-center py-6 text-center">
                <motion.div
                  initial={{ scale: 0, rotate: -20 }} animate={{ scale: 1, rotate: 0 }}
                  transition={{ type: "spring", stiffness: 240, damping: 16 }}
                  className="grid h-20 w-20 place-items-center rounded-full border border-emerald-500/30 bg-emerald-500/15 text-emerald-300 shadow-[0_0_40px_rgba(16,185,129,0.3)]"
                >
                  <Check className="h-10 w-10" />
                </motion.div>
                <h2 className="mt-5 text-2xl font-black tracking-tight">Email verified</h2>
                <p className="mt-1.5 flex items-center gap-2 text-sm text-white/40">
                  {creating && <Loader2 className="h-4 w-4 animate-spin" />}
                  {creating ? "Creating your account…" : "All set!"}
                </p>
              </div>
            ) : (
              <>
                <button onClick={changeEmail} className="mb-5 inline-flex items-center gap-1.5 text-[13px] font-semibold text-white/40 transition-colors hover:text-white/70">
                  <ArrowLeft className="h-3.5 w-3.5" /> Back
                </button>

                <div className="grid h-14 w-14 place-items-center rounded-2xl border border-purple-500/25 bg-purple-500/10 text-purple-300">
                  <MailCheck className="h-7 w-7" />
                </div>
                <h2 className="mt-4 text-3xl font-black tracking-tight">Verification sent</h2>
                <p className="mt-1.5 text-sm text-white/40">
                  Enter the 6-digit code we sent to{" "}
                  <span className="font-bold text-white/70">{email}</span>
                </p>

                <div className="mt-7">
                  <OtpInput
                    value={code}
                    onChange={(v) => { setCode(v); if (error) setError(null); }}
                    hasError={!!error}
                    disabled={verifying || creating}
                    onComplete={(v) => verifyCode(v)}
                  />
                </div>

                {error && (
                  <p className="mt-3 text-center text-sm text-red-300">{error}</p>
                )}

                <motion.button
                  type="button" onClick={() => verifyCode()} disabled={verifying || code.length < 6} aria-busy={verifying}
                  whileTap={{ scale: 0.99 }}
                  className="mt-6 flex w-full items-center justify-center gap-2 rounded-2xl py-3.5 text-[15px] font-black text-white transition-all disabled:opacity-50"
                  style={{ background: "linear-gradient(135deg,#7c3aed,#a855f7 55%,#d946ef)" }}
                >
                  {verifying ? <Loader2 className="h-5 w-5 animate-spin" /> : null}
                  {verifying ? "Verifying…" : "Verify email"}
                </motion.button>

                {/* Resend + change email */}
                <div className="mt-5 flex items-center justify-between text-[13px]">
                  <button
                    type="button" onClick={() => sendCode(false)} disabled={resendIn > 0 || sending}
                    className="inline-flex items-center gap-1.5 font-semibold text-purple-300 transition-colors hover:text-purple-200 disabled:text-white/25"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    {resendIn > 0 ? `Resend in ${resendIn}s` : "Resend code"}
                  </button>
                  <button
                    type="button" onClick={changeEmail}
                    className="inline-flex items-center gap-1.5 font-semibold text-white/40 transition-colors hover:text-white/70"
                  >
                    <Pencil className="h-3.5 w-3.5" /> Change email
                  </button>
                </div>
              </>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </AuthShell>
  );
}
