"use client";

import { motion } from "framer-motion";
import Link from "next/link";
import { BadgeCheck, Headphones, Package, Star } from "lucide-react";
import UserAvatar from "../ui/UserAvatar";
import CustomerLevelBadge from "../loyalty/CustomerLevelBadge";
import VipBadge from "../loyalty/VipBadge";
import Wordmark from "./Wordmark";

/* Illustrative content — a preview of what an MJ Store account looks like.
   No aggregate statistics, no social-proof numbers. */
const ORDERS = [
  { name: "Discord Nitro — 1 Year", status: "Completed", price: "1,200 EGP" },
  { name: "Spotify Premium — 6 Months", status: "Completed", price: "640 EGP" },
];

function Card({ children, className = "", delay = 0 }: { children: React.ReactNode; className?: string; delay?: number }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay, duration: 0.4, ease: "easeOut" }}
      className={`rounded-2xl border border-white/[0.07] bg-white/[0.02] backdrop-blur-sm ${className}`}
    >
      {children}
    </motion.div>
  );
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return <p className="mb-2.5 text-[10px] font-black uppercase tracking-[0.18em] text-white/30">{children}</p>;
}

export default function AuthPreview({ headline, subline }: { headline: React.ReactNode; subline: string }) {
  return (
    <div className="flex h-full flex-col justify-between">
      {/* Wordmark */}
      <Link href="/" className="w-fit">
        <Wordmark size="lg" />
      </Link>

      {/* Headline + preview */}
      <div className="max-w-[440px]">
        <h1 className="text-[2.6rem] font-black leading-[1.07] tracking-tight">{headline}</h1>
        <p className="mt-4 text-[15px] leading-relaxed text-white/45">{subline}</p>

        <div className="mt-8 space-y-3">
          {/* ── Profile card ── */}
          <Card className="p-4" delay={0.05}>
            <div className="flex items-center gap-3.5">
              <div className="rounded-full p-[2px]" style={{ background: "conic-gradient(from 200deg,#a855f7,#d946ef,#7c3aed,#a855f7)" }}>
                <div className="rounded-full bg-[#050507] p-[2px]">
                  <UserAvatar role="user" vipTier="vip" loyaltyLevel="gold" size="lg" />
                </div>
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <p className="truncate text-[15px] font-black text-white">Alex Carter</p>
                  <BadgeCheck className="h-4 w-4 shrink-0 text-purple-400" />
                </div>
                <p className="text-[12px] text-white/35">@alexcarter</p>
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  <CustomerLevelBadge level="gold" size="xs" />
                  <VipBadge tier="vip" size="xs" />
                </div>
              </div>
            </div>
          </Card>

          {/* ── Recent orders ── */}
          <Card className="p-4" delay={0.12}>
            <SectionLabel>Recent orders</SectionLabel>
            <div className="space-y-2">
              {ORDERS.map((o) => (
                <div key={o.name} className="flex items-center gap-3">
                  <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-white/[0.07] bg-white/[0.03] text-white/40">
                    <Package className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-semibold text-white/75">{o.name}</p>
                    <p className="text-[11px] font-bold text-emerald-400/80">{o.status}</p>
                  </div>
                  <span className="shrink-0 text-[12px] font-bold tabular-nums text-white/55">{o.price}</span>
                </div>
              ))}
            </div>
          </Card>

          {/* ── Support + Reviews ── */}
          <div className="grid grid-cols-2 gap-3">
            <Card className="p-4" delay={0.18}>
              <SectionLabel>Support</SectionLabel>
              <div className="flex items-start gap-2">
                <Headphones className="mt-0.5 h-4 w-4 shrink-0 text-violet-400/80" />
                <div className="min-w-0">
                  <p className="truncate text-[12.5px] font-semibold text-white/75">Delivery question</p>
                  <p className="text-[11px] font-bold text-teal-400/80">Resolved</p>
                </div>
              </div>
            </Card>

            <Card className="p-4" delay={0.24}>
              <SectionLabel>Your reviews</SectionLabel>
              <div className="flex gap-0.5">
                {Array.from({ length: 5 }).map((_, i) => (
                  <Star key={i} className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                ))}
              </div>
              <p className="mt-1.5 line-clamp-2 text-[11.5px] leading-snug text-white/45">
                “Fast and smooth — exactly as described.”
              </p>
            </Card>
          </div>
        </div>
      </div>

      {/* Real product values — not social proof */}
      <p className="text-[12px] text-white/25">Secure payments · Manual verification · Chat-based delivery</p>
    </div>
  );
}
