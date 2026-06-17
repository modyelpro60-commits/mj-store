"use client";

import { motion } from "framer-motion";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import Wordmark from "./Wordmark";

/**
 * AuthShell — premium two-column auth layout.
 *   • Left  : brand / community showcase (hidden on mobile, full panel ≥ lg)
 *   • Right : authentication panel (full width on mobile)
 * Shared animated gradient backdrop + grid. Dark, gaming-inspired.
 */
export default function AuthShell({
  brand,
  children,
}: {
  brand: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <main dir="ltr" className="relative min-h-screen overflow-hidden bg-[#050507] text-white">
      {/* ── Animated ambient background ── */}
      <div className="pointer-events-none fixed inset-0 -z-10" aria-hidden>
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_18%_20%,rgba(124,58,237,0.16),transparent_42%),radial-gradient(circle_at_85%_75%,rgba(217,70,239,0.12),transparent_40%)]" />
        <div className="absolute inset-0 opacity-[0.05] [background-image:linear-gradient(rgba(168,85,247,0.5)_1px,transparent_1px),linear-gradient(90deg,rgba(168,85,247,0.5)_1px,transparent_1px)] [background-size:60px_60px]" />
        <motion.div
          className="absolute -left-32 top-[-10%] h-[34rem] w-[34rem] rounded-full bg-purple-700/20 blur-[150px]"
          animate={{ x: [0, 40, 0], y: [0, 30, 0], opacity: [0.5, 0.8, 0.5] }}
          transition={{ duration: 14, repeat: Infinity, ease: "easeInOut" }}
        />
        <motion.div
          className="absolute -right-24 bottom-[-12%] h-[30rem] w-[30rem] rounded-full bg-fuchsia-600/15 blur-[150px]"
          animate={{ x: [0, -30, 0], y: [0, -24, 0], opacity: [0.4, 0.7, 0.4] }}
          transition={{ duration: 16, repeat: Infinity, ease: "easeInOut", delay: 1.5 }}
        />
      </div>

      <div className="grid min-h-screen lg:grid-cols-[1.05fr_1fr]">
        {/* ── LEFT · brand / showcase ── */}
        <aside className="relative hidden flex-col justify-between overflow-hidden border-r border-white/[0.06] px-12 py-12 lg:flex xl:px-16">
          <div className="absolute inset-y-0 right-0 w-px bg-gradient-to-b from-transparent via-purple-500/25 to-transparent" />
          {brand}
        </aside>

        {/* ── RIGHT · auth panel ── */}
        <section className="flex items-center justify-center px-5 py-10 sm:px-8">
          <div className="w-full max-w-[420px]">
            {/* Top bar: back-to-store + mobile wordmark */}
            <div className="mb-8 flex items-center justify-between">
              <Link
                href="/"
                className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.03] px-3 py-1.5 text-[12px] font-semibold text-white/45 transition-colors hover:border-purple-500/30 hover:text-white/75"
              >
                <ArrowLeft className="h-3.5 w-3.5" /> Back to store
              </Link>
              <Link href="/" aria-label="MJ Store home" className="lg:hidden">
                <Wordmark size="sm" />
              </Link>
            </div>
            {children}
          </div>
        </section>
      </div>
    </main>
  );
}
