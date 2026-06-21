"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import Link from "next/link";
import {
  ArrowRight, Check, Eye, EyeOff, LoaderCircle, Lock, Mail, ShieldAlert,
} from "lucide-react";
import { toast } from "sonner";
import AuthShell from "../../components/auth/AuthShell";
import AuthPreview from "../../components/auth/AuthPreview";
import { getSupabaseBrowserClient } from "../../lib/supabase-browser";

const REMEMBER_KEY = "mj_login_email";

/* ════════════════════════════════════════════════════════════════
   PAGE
════════════════════════════════════════════════════════════════ */
export default function LoginPage() {
  const router = useRouter();

  const [email, setEmail]       = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow]         = useState(false);
  const [remember, setRemember] = useState(true);

  const [loading, setLoading]   = useState(false);
  const [resetting, setResetting] = useState(false);
  const [error, setError]       = useState<string | null>(null);
  const [enforcement, setEnforcement] = useState<"suspended" | "banned" | null>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(REMEMBER_KEY);
      if (saved) setEmail(saved);
    } catch { /* ignore */ }
    const p = new URLSearchParams(window.location.search).get("accountStatus");
    if (p === "suspended" || p === "banned") setEnforcement(p);
  }, []);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (loading) return;
    setLoading(true); setError(null);
    try {
      // Rate-limited server-side sign-in (brute-force / credential-stuffing).
      const loginRes = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const loginJson = (await loginRes.json()) as { success: boolean; error?: string; access_token?: string; refresh_token?: string };
      if (!loginRes.ok || !loginJson.success || !loginJson.access_token || !loginJson.refresh_token) {
        throw new Error(loginJson.error || "Invalid email or password.");
      }

      const supabase = getSupabaseBrowserClient();
      const { error: sessionError } = await supabase.auth.setSession({
        access_token: loginJson.access_token,
        refresh_token: loginJson.refresh_token,
      });
      if (sessionError) throw sessionError;

      const token = loginJson.access_token;

      const meRes = await fetch("/api/auth/me", { headers: { Authorization: `Bearer ${token}` } });
      if (meRes.status === 403) {
        let s: "suspended" | "banned" | null = null;
        try {
          const body = (await meRes.json()) as { error?: string };
          const msg = (body?.error ?? "").toLowerCase();
          if (msg.includes("suspend")) s = "suspended"; else if (msg.includes("ban")) s = "banned";
        } catch { /* ignore */ }
        window.location.href = `/login${s ? `?accountStatus=${s}` : ""}`;
        return;
      }

      try {
        if (remember) localStorage.setItem(REMEMBER_KEY, email);
        else localStorage.removeItem(REMEMBER_KEY);
      } catch { /* ignore */ }

      router.push("/welcome?mode=login");
    } catch (err) {
      const message = err instanceof Error ? err.message : "Login failed";
      setError(message);
      toast.error(message);
    } finally {
      setLoading(false);
    }
  }

  async function onForgotPassword() {
    if (resetting) return;
    if (!email.trim()) { setError("Enter your email first, then tap Forgot password."); return; }
    setResetting(true); setError(null);
    try {
      // Rate-limited server-side reset (no account enumeration).
      const res = await fetch("/api/auth/reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, redirectTo: `${window.location.origin}/login` }),
      });
      const j = (await res.json()) as { success: boolean; error?: string };
      if (!res.ok || !j.success) throw new Error(j.error || "Could not send reset link.");
      toast.success("If that email exists, a reset link is on its way.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not send reset link.");
    } finally {
      setResetting(false);
    }
  }

  return (
    <AuthShell
      brand={
        <AuthPreview
          headline={<>Your <span className="bg-gradient-to-r from-purple-300 to-fuchsia-300 bg-clip-text text-transparent">MJ Store</span> account</>}
          subline="Orders, support, and rewards — all in one place."
        />
      }
    >
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, ease: "easeOut" }}
      >
        <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-[11px] font-bold uppercase tracking-widest text-white/40">
          Sign in
        </span>
        <h2 className="mt-4 text-3xl font-black tracking-tight">Welcome back</h2>
        <p className="mt-1.5 text-sm text-white/40">Sign in to continue to your MJ Store community.</p>

        {enforcement && (
          <div className="mt-5 flex items-start gap-2.5 rounded-2xl border border-red-500/25 bg-red-500/10 px-4 py-3 text-sm text-red-200">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{enforcement === "suspended"
              ? "Your account is suspended. Contact support for assistance."
              : "Your account has been banned and can no longer sign in."}</span>
          </div>
        )}

        <form onSubmit={onSubmit} className="mt-7 space-y-4" noValidate>
          {/* Email */}
          <div>
            <label htmlFor="email" className="mb-1.5 block text-[13px] font-bold text-white/70">Email</label>
            <div className="flex items-center gap-2.5 rounded-2xl border border-white/10 bg-white/[0.03] px-3.5 transition-colors focus-within:border-purple-400/50 focus-within:bg-purple-500/[0.04]">
              <Mail className="h-4 w-4 text-white/30" />
              <input
                id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)}
                required autoComplete="email" placeholder="you@example.com" disabled={loading}
                className="h-12 w-full bg-transparent text-sm text-white outline-none placeholder:text-white/25"
              />
            </div>
          </div>

          {/* Password */}
          <div>
            <label htmlFor="password" className="mb-1.5 block text-[13px] font-bold text-white/70">Password</label>
            <div className="flex items-center gap-2.5 rounded-2xl border border-white/10 bg-white/[0.03] px-3.5 transition-colors focus-within:border-purple-400/50 focus-within:bg-purple-500/[0.04]">
              <Lock className="h-4 w-4 text-white/30" />
              <input
                id="password" type={show ? "text" : "password"} value={password} onChange={(e) => setPassword(e.target.value)}
                required autoComplete="current-password" placeholder="••••••••" disabled={loading}
                className="h-12 w-full bg-transparent text-sm text-white outline-none placeholder:text-white/25"
              />
              <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? "Hide password" : "Show password"}
                className="rounded-lg p-1 text-white/30 transition-colors hover:text-white/70">
                {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {/* Remember + forgot */}
          <div className="flex items-center justify-between pt-0.5">
            <label className="flex cursor-pointer select-none items-center gap-2 text-[13px] text-white/50">
              <span className="relative grid h-4 w-4 place-items-center">
                <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)}
                  className="peer h-4 w-4 appearance-none rounded-[5px] border border-white/15 bg-white/[0.04] checked:border-purple-500 checked:bg-purple-600" />
                <Check className="pointer-events-none absolute h-3 w-3 text-white opacity-0 peer-checked:opacity-100" />
              </span>
              Remember me
            </label>
            <button type="button" onClick={onForgotPassword} disabled={resetting}
              className="text-[13px] font-semibold text-purple-300 transition-colors hover:text-purple-200 disabled:opacity-50">
              {resetting ? "Sending…" : "Forgot password?"}
            </button>
          </div>

          {error && (
            <div className="rounded-2xl border border-red-500/25 bg-red-500/10 px-4 py-3 text-sm text-red-200">{error}</div>
          )}

          {/* Primary CTA */}
          <motion.button
            type="submit" disabled={loading} aria-busy={loading}
            whileHover={loading ? undefined : { y: -2, boxShadow: "0 14px 50px rgba(168,85,247,0.45)" }}
            whileTap={{ scale: 0.99 }}
            className="flex h-13 w-full items-center justify-center gap-2 rounded-2xl py-3.5 text-[15px] font-black text-white transition-all disabled:opacity-60"
            style={{ background: "linear-gradient(135deg,#7c3aed,#a855f7 55%,#d946ef)" }}
          >
            {loading ? <LoaderCircle className="h-5 w-5 animate-spin" /> : null}
            {loading ? "Signing in…" : "Sign In"}
            {!loading && <ArrowRight className="h-5 w-5" />}
          </motion.button>
        </form>

        {/* Divider + secondary CTA */}
        <div className="my-6 flex items-center gap-3 text-[11px] font-semibold uppercase tracking-widest text-white/20">
          <div className="h-px flex-1 bg-white/[0.08]" /> New to MJ Store? <div className="h-px flex-1 bg-white/[0.08]" />
        </div>
        <Link
          href="/register"
          className="flex h-12 w-full items-center justify-center gap-2 rounded-2xl border border-white/10 bg-white/[0.03] text-sm font-bold text-white/70 transition-all hover:border-purple-500/30 hover:bg-purple-500/[0.06] hover:text-white"
        >
          Create Account
        </Link>
      </motion.div>
    </AuthShell>
  );
}
