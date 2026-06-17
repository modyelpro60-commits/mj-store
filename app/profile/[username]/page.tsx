"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  ArrowLeft,
  Award,
  Calendar,
  CheckCircle2,
  Clock,
  ExternalLink,
  Frame,
  LoaderCircle,
  Package,
  ShoppingBag,
  Sparkles,
  Star,
  TrendingUp,
  Zap,
} from "lucide-react";
import UserAvatar, { RoleBadgeChip, VerifiedBadge } from "../../../components/ui/UserAvatar";
import CustomerLevelBadge from "../../../components/loyalty/CustomerLevelBadge";
import VipBadge from "../../../components/loyalty/VipBadge";
import { getVipDef } from "../../../lib/loyalty/vip";

/* ══════════════════════════════════════════════════════════════════
   TYPES
══════════════════════════════════════════════════════════════════ */

interface LevelInfo {
  key: string; label: string; emoji: string; color: string;
  completed_orders: number; current_threshold: number;
}

interface NextLevelInfo {
  key: string; label: string; emoji: string; color: string; threshold: number;
}

interface ActiveFrame {
  id: number; name: string; slug: string;
  image_url: string | null; preview_url: string | null;
  frame_type: "static" | "animated"; category: string; rarity: string;
}

interface DbBadge {
  id: number; name: string; slug: string;
  icon_url: string | null; description: string | null; color: string;
}

interface PublicBadge {
  key: string; label: string; emoji: string; color: string;
}

interface RecentPurchase {
  product_name: string; purchased_at: string;
}

interface PublicReview {
  id: number; rating: number; comment: string;
  created_at: string; product_name: string | null;
}

interface Stats {
  total_orders:     number | null;
  completed_orders: number | null;
  total_spent:      number | null;
  total_reviews:    number | null;
  avg_rating:       number | null;
  last_order_at:    string | null;
}

interface Privacy {
  show_orders_count:     boolean;
  show_total_spent:      boolean;
  show_reviews:          boolean;
  show_recent_purchases: boolean;
}

interface ProfileData {
  username:          string | null;
  full_name:         string | null;
  role:              string;
  vip_tier:          string | null;
  verified:          boolean;
  joined_at:         string;
  days_member:       number;
  level:             LevelInfo;
  next_level:        NextLevelInfo | null;
  level_progress_pct: number;
  stats:             Stats;
  privacy:           Privacy;
  frame:             ActiveFrame | null;
  db_badges:         DbBadge[];
  badges:            PublicBadge[];
  recent_purchases:  RecentPurchase[];
  latest_reviews:    PublicReview[];
}

/* ══════════════════════════════════════════════════════════════════
   HELPERS
══════════════════════════════════════════════════════════════════ */

function fmtDate(iso: string) {
  return new Date(iso).toLocaleDateString(undefined, { year: "numeric", month: "long" });
}

function timeAgo(iso: string) {
  const d = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  if (d === 0) return "today";
  if (d === 1) return "yesterday";
  if (d < 30) return `${d}d ago`;
  const m = Math.floor(d / 30);
  if (m < 12) return `${m}mo ago`;
  return `${Math.floor(m / 12)}y ago`;
}

function Stars({ rating }: { rating: number }) {
  return (
    <span className="flex items-center gap-0.5">
      {Array.from({ length: 5 }).map((_, i) => (
        <Star key={i} className={`h-3 w-3 ${i < rating ? "fill-amber-400 text-amber-400" : "text-zinc-700"}`} />
      ))}
    </span>
  );
}

/* ── Auto highlights ──────────────────────────────────────────── */
function computeHighlights(profile: ProfileData): Array<{ label: string; icon: React.ElementType; color: string; desc: string }> {
  const hl: Array<{ label: string; icon: React.ElementType; color: string; desc: string }> = [];
  const { stats, level, days_member, vip_tier } = profile;
  const spent    = stats.total_spent      ?? 0;
  const orders   = stats.completed_orders ?? 0;
  const reviews  = stats.total_reviews    ?? 0;

  if (level.key === "elite" || level.key === "diamond")
    hl.push({ label: "Elite Buyer",        icon: Zap,        color: "#a855f7", desc: "Reached the top loyalty tier" });
  if (spent >= 10_000)
    hl.push({ label: "High Spender",       icon: TrendingUp, color: "#f59e0b", desc: `Spent over ${Math.round(spent / 1000)}k EGP` });
  if (orders >= 30)
    hl.push({ label: "Top Customer",       icon: Award,      color: "#10b981", desc: `${orders} completed orders` });
  if (days_member > 365)
    hl.push({ label: "Early Member",       icon: Clock,      color: "#60a5fa", desc: `Member for over a year` });
  else if (days_member > 180)
    hl.push({ label: "Long-Term Customer", icon: Calendar,   color: "#22d3ee", desc: `Over ${Math.round(days_member / 30)} months as member` });
  if (vip_tier)
    hl.push({ label: "VIP Member",         icon: Sparkles,   color: "#f59e0b", desc: "Personally selected for VIP" });
  if (reviews >= 10)
    hl.push({ label: "Review Champion",    icon: Star,       color: "#8b5cf6", desc: `${reviews} reviews written` });
  if (orders >= 10 && orders < 30)
    hl.push({ label: "Veteran Shopper",    icon: Package,    color: "#ec4899", desc: "A loyal, returning customer" });

  return hl;
}

/* ══════════════════════════════════════════════════════════════════
   SECTION WRAPPER
══════════════════════════════════════════════════════════════════ */
function Section({
  icon: Icon, title, accent = "#a855f7", delay = 0,
  children, className = "",
}: {
  icon: React.ElementType; title: string; accent?: string;
  delay?: number; children: React.ReactNode; className?: string;
}) {
  return (
    <motion.section
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay, duration: 0.28 }}
      className={`overflow-hidden rounded-3xl border border-white/[0.07] bg-zinc-950/70 backdrop-blur-sm ${className}`}
    >
      <div className="flex items-center gap-2.5 border-b border-white/[0.06] px-5 py-3.5">
        <span
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border"
          style={{ borderColor: `${accent}30`, background: `${accent}18`, color: accent }}
        >
          <Icon className="h-3.5 w-3.5" />
        </span>
        <h2 className="text-[11px] font-black uppercase tracking-widest text-zinc-500">{title}</h2>
      </div>
      <div className="p-5">{children}</div>
    </motion.section>
  );
}

/* ══════════════════════════════════════════════════════════════════
   NOT FOUND
══════════════════════════════════════════════════════════════════ */
function NotFound({ username }: { username: string }) {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-[#050507] px-4 text-white">
      <div className="pointer-events-none fixed inset-0 -z-10">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(168,85,247,0.08),transparent_50%)]" />
      </div>
      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        className="flex max-w-sm flex-col items-center gap-5 text-center"
      >
        <div className="flex h-20 w-20 items-center justify-center rounded-3xl border border-white/[0.06] bg-zinc-900/60">
          <span className="text-3xl">👤</span>
        </div>
        <div>
          <h1 className="text-xl font-black">Profile not found</h1>
          <p className="mt-1.5 text-sm text-zinc-600">
            No user with the username{" "}
            <span className="font-bold text-purple-400">@{username}</span> exists.
          </p>
        </div>
        <Link
          href="/"
          className="flex items-center gap-2 rounded-2xl border border-white/[0.08] bg-white/[0.04] px-5 py-2.5 text-sm font-semibold text-white/55 transition hover:border-purple-500/25 hover:text-purple-300"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to store
        </Link>
      </motion.div>
    </main>
  );
}

/* ══════════════════════════════════════════════════════════════════
   PAGE
══════════════════════════════════════════════════════════════════ */
export default function PublicProfilePage() {
  const { username } = useParams<{ username: string }>();
  const [profile, setProfile]   = useState<ProfileData | null>(null);
  const [loading, setLoading]   = useState(true);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    if (!username) return;
    setLoading(true);
    fetch(`/api/profile/${encodeURIComponent(username)}`)
      .then((r) => r.json())
      .then((j: { success: boolean; data?: ProfileData }) => {
        if (j.success && j.data) setProfile(j.data);
        else setNotFound(true);
      })
      .catch(() => setNotFound(true))
      .finally(() => setLoading(false));
  }, [username]);

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#050507]">
        <LoaderCircle className="h-6 w-6 animate-spin text-purple-400/40" />
      </main>
    );
  }
  if (notFound || !profile) return <NotFound username={username ?? ""} />;

  const highlights = computeHighlights(profile);
  const vipDef     = getVipDef(profile.vip_tier);

  return (
    <main className="min-h-screen bg-[#050507] pb-20 text-white">

      {/* ── Ambient background ── */}
      <div className="pointer-events-none fixed inset-0 -z-10">
        <div
          className="absolute inset-0"
          style={{
            background: `radial-gradient(ellipse at top,${profile.level.color}22 0%,transparent 50%),radial-gradient(ellipse at bottom right,rgba(124,58,237,0.10) 0%,transparent 40%)`,
          }}
        />
        <div className="absolute inset-0 opacity-[0.04] [background-image:linear-gradient(rgba(168,85,247,0.5)_1px,transparent_1px),linear-gradient(90deg,rgba(168,85,247,0.5)_1px,transparent_1px)] [background-size:56px_56px]" />
        <div
          className="absolute left-[-10%] top-[-10%] h-[32rem] w-[32rem] rounded-full blur-[180px]"
          style={{ background: `${profile.level.color}12` }}
        />
        <div className="absolute right-[-8%] bottom-[-6%] h-[26rem] w-[26rem] rounded-full bg-fuchsia-600/[0.06] blur-[140px]" />
      </div>

      <div className="mx-auto max-w-3xl space-y-4 px-4 pt-8 sm:px-6">

        {/* ── Nav row ── */}
        <div className="flex items-center justify-between">
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-xl border border-white/[0.07] bg-white/[0.03] px-3.5 py-1.5 text-[12px] font-semibold text-white/40 transition hover:border-purple-500/25 hover:text-white/60"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            MJ Store
          </Link>
          <span className="inline-flex items-center gap-1.5 rounded-xl border border-purple-500/20 bg-purple-500/[0.06] px-3 py-1.5 text-[10px] font-black uppercase tracking-widest text-purple-400/70">
            <Sparkles className="h-3 w-3" />
            Public Profile
          </span>
        </div>

        {/* ════════════════════════════════════════════════
            PROFILE HERO
        ════════════════════════════════════════════════ */}
        <motion.div
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.32 }}
          className="relative overflow-hidden rounded-3xl border border-white/[0.09] bg-zinc-950/85 shadow-[0_0_0_1px_rgba(168,85,247,0.06)_inset,0_28px_80px_rgba(0,0,0,0.65)] backdrop-blur-xl"
        >
          {/* Level-colored shimmer bar */}
          <div
            className="h-1 w-full"
            style={{
              background: `linear-gradient(90deg,transparent,${profile.level.color}80 35%,${profile.level.color} 50%,${profile.level.color}80 65%,transparent)`,
            }}
          />

          {/* Gradient banner */}
          <div
            className="relative h-28 w-full overflow-hidden"
            style={{
              background: `linear-gradient(135deg,${profile.level.color}22 0%,${profile.level.color}10 40%,rgba(0,0,0,0) 100%)`,
            }}
          >
            {/* Dot grid decoration */}
            <div className="absolute right-6 top-4 grid grid-cols-6 gap-2 opacity-15">
              {Array.from({ length: 18 }).map((_, i) => (
                <div
                  key={i}
                  className="h-1.5 w-1.5 rounded-full"
                  style={{ background: profile.level.color }}
                />
              ))}
            </div>
            {/* Level watermark */}
            <span
              className="absolute bottom-2 left-5 text-6xl font-black leading-none opacity-[0.07] select-none"
              style={{ color: profile.level.color }}
            >
              {profile.level.emoji}
            </span>
          </div>

          <div className="px-6 pb-7">
            {/* Avatar row — overlaps banner */}
            <div className="-mt-12 flex flex-col items-center gap-5 sm:flex-row sm:items-end sm:text-left">

              {/* Avatar + frame + level pin */}
              <div className="relative shrink-0 self-start sm:self-auto">
                <div className="relative">
                  <UserAvatar role={profile.role} verified={profile.verified} vipTier={profile.vip_tier} loyaltyLevel={profile.level.key} size="2xl" />

                  {/* Frame overlay */}
                  {profile.frame?.image_url && (
                    <img
                      src={profile.frame.image_url}
                      alt={profile.frame.name}
                      className="pointer-events-none absolute inset-0 h-full w-full object-contain"
                      style={{ zIndex: 10 }}
                    />
                  )}

                  {/* Level badge pin */}
                  <div className="absolute -bottom-1.5 -right-1.5 z-20">
                    <CustomerLevelBadge level={profile.level.key} size="xs" />
                  </div>
                </div>
              </div>

              {/* Identity */}
              <div className="flex min-w-0 flex-1 flex-col items-center gap-2.5 sm:mb-1 sm:items-start">
                <div>
                  <h1 className="text-center text-2xl font-black leading-tight tracking-tight text-white sm:text-left sm:text-3xl">
                    {profile.full_name ?? `@${profile.username ?? "User"}`}
                  </h1>
                  {profile.username && (
                    <p className="mt-0.5 text-center text-sm text-zinc-600 sm:text-left">
                      @{profile.username}
                    </p>
                  )}
                </div>

                {/* Badges row */}
                <div className="flex flex-wrap justify-center gap-1.5 sm:justify-start">
                  {profile.verified && <VerifiedBadge />}
                  <RoleBadgeChip role={profile.role} showUser={false} />
                  {vipDef && <VipBadge tier={profile.vip_tier} />}
                  <CustomerLevelBadge level={profile.level.key} size="sm" />
                </div>

                {/* Member tenure */}
                <div className="flex items-center gap-3 text-[12px] text-zinc-600">
                  <span className="flex items-center gap-1.5">
                    <Calendar className="h-3.5 w-3.5 text-zinc-700" />
                    Joined {fmtDate(profile.joined_at)}
                  </span>
                  <span className="h-3 w-px bg-zinc-800" />
                  <span className="flex items-center gap-1.5">
                    <Clock className="h-3.5 w-3.5 text-zinc-700" />
                    Member {profile.days_member.toLocaleString()} days
                  </span>
                </div>
              </div>
            </div>

            {/* Stats row */}
            <div className="mt-6 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {/* Total Orders */}
              {profile.privacy.show_orders_count && profile.stats.total_orders !== null && (
                <div className="flex flex-col items-center gap-1.5 rounded-2xl border border-white/[0.06] bg-white/[0.02] px-4 py-3.5">
                  <ShoppingBag className="h-4 w-4 text-purple-400" />
                  <p className="text-xl font-black tabular-nums text-white">{profile.stats.total_orders}</p>
                  <p className="text-[9px] font-black uppercase tracking-widest text-zinc-700">Orders</p>
                </div>
              )}
              {/* Completed */}
              {profile.privacy.show_orders_count && profile.stats.completed_orders !== null && (
                <div className="flex flex-col items-center gap-1.5 rounded-2xl border border-emerald-500/15 bg-emerald-500/[0.05] px-4 py-3.5">
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                  <p className="text-xl font-black tabular-nums text-white">{profile.stats.completed_orders}</p>
                  <p className="text-[9px] font-black uppercase tracking-widest text-zinc-700">Completed</p>
                </div>
              )}
              {/* Spent */}
              {profile.privacy.show_total_spent && profile.stats.total_spent !== null && (
                <div className="flex flex-col items-center gap-1.5 rounded-2xl border border-fuchsia-500/15 bg-fuchsia-500/[0.05] px-4 py-3.5">
                  <TrendingUp className="h-4 w-4 text-fuchsia-400" />
                  <p className="text-xl font-black tabular-nums text-white">
                    {Math.round(profile.stats.total_spent).toLocaleString()}
                    <span className="text-[10px] font-bold text-zinc-600"> EGP</span>
                  </p>
                  <p className="text-[9px] font-black uppercase tracking-widest text-zinc-700">Spent</p>
                </div>
              )}
              {/* Reviews */}
              {profile.privacy.show_reviews && profile.stats.total_reviews !== null && (
                <div className="flex flex-col items-center gap-1.5 rounded-2xl border border-amber-500/15 bg-amber-500/[0.05] px-4 py-3.5">
                  <Star className="h-4 w-4 text-amber-400" />
                  <p className="text-xl font-black tabular-nums text-white">{profile.stats.total_reviews}</p>
                  <p className="text-[9px] font-black uppercase tracking-widest text-zinc-700">Reviews</p>
                </div>
              )}
            </div>

            {/* Last order */}
            {profile.privacy.show_orders_count && profile.stats.last_order_at && (
              <p className="mt-3 text-center text-[11px] text-zinc-700 sm:text-left">
                Last order:{" "}
                <span className="font-semibold text-zinc-500">{timeAgo(profile.stats.last_order_at)}</span>
              </p>
            )}
          </div>
        </motion.div>

        {/* ════════════════════════════════════════════════
            LOYALTY PROGRESS
        ════════════════════════════════════════════════ */}
        <Section icon={TrendingUp} title="Loyalty Progress" accent={profile.level.color} delay={0.06}>
          <div
            className="rounded-2xl border p-4"
            style={{ borderColor: `${profile.level.color}28`, background: `${profile.level.color}0c` }}
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="text-3xl leading-none">{profile.level.emoji}</span>
                <div>
                  <p className="font-black text-white" style={{ color: profile.level.color }}>
                    {profile.level.label} Level
                  </p>
                  {profile.next_level && (
                    <p className="text-[11px] text-zinc-600">
                      {profile.level.completed_orders} / {profile.next_level.threshold} orders
                    </p>
                  )}
                  {!profile.next_level && (
                    <p className="text-[11px] font-bold text-amber-400">Max level reached 👑</p>
                  )}
                </div>
              </div>
              {profile.next_level && (
                <div className="text-right">
                  <p className="text-[9px] font-black uppercase tracking-widest text-zinc-700">Next</p>
                  <p
                    className="text-sm font-black"
                    style={{ color: profile.next_level.color }}
                  >
                    {profile.next_level.emoji} {profile.next_level.label}
                  </p>
                  <p className="text-[10px] text-zinc-600">
                    {Math.max(0, profile.next_level.threshold - profile.level.completed_orders)} orders away
                  </p>
                </div>
              )}
            </div>

            {/* Progress bar */}
            {profile.next_level && (
              <div className="mt-4">
                <div className="mb-1.5 flex items-center justify-between text-[10px] text-zinc-700">
                  <span>{profile.level.label}</span>
                  <span className="font-bold" style={{ color: profile.level.color }}>
                    {profile.level_progress_pct}%
                  </span>
                  <span>{profile.next_level.label}</span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
                  <motion.div
                    className="h-full rounded-full"
                    initial={{ width: 0 }}
                    animate={{ width: `${Math.max(profile.level_progress_pct, 2)}%` }}
                    transition={{ duration: 0.9, ease: "easeOut", delay: 0.2 }}
                    style={{
                      background: `linear-gradient(90deg, ${profile.level.color}, ${profile.next_level.color})`,
                      boxShadow: `0 0 10px ${profile.level.color}60`,
                    }}
                  />
                </div>
              </div>
            )}
          </div>
        </Section>

        {/* ════════════════════════════════════════════════
            VIP + FRAME — side by side if both present
        ════════════════════════════════════════════════ */}
        {(vipDef || profile.frame) && (
          <div className={`grid gap-4 ${vipDef && profile.frame ? "sm:grid-cols-2" : ""}`}>

            {/* VIP Showcase */}
            {vipDef && (
              <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.1 }}
                className="overflow-hidden rounded-3xl border backdrop-blur-sm"
                style={{ borderColor: `${vipDef.color}30`, background: `${vipDef.color}0d` }}
              >
                <div
                  className="flex items-center gap-2.5 border-b px-5 py-3.5"
                  style={{ borderColor: `${vipDef.color}18` }}
                >
                  <span
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border text-sm"
                    style={{ borderColor: `${vipDef.color}30`, background: `${vipDef.color}20`, color: vipDef.color }}
                  >
                    {vipDef.emoji}
                  </span>
                  <h2 className="text-[11px] font-black uppercase tracking-widest text-zinc-500">VIP Status</h2>
                </div>
                <div className="p-5">
                  <div className="flex items-center gap-3">
                    <span className="text-4xl leading-none">{vipDef.emoji}</span>
                    <div>
                      <p className="text-lg font-black text-white">{vipDef.label}</p>
                      <p className="text-[12px]" style={{ color: vipDef.color }}>Exclusive member status</p>
                    </div>
                  </div>
                  <div
                    className="mt-4 flex items-center gap-2 rounded-xl border px-3 py-2.5"
                    style={{ borderColor: `${vipDef.color}20`, background: `${vipDef.color}0a` }}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" style={{ color: vipDef.color }} />
                    <span className="text-[12px] font-semibold text-zinc-400">
                      Personally assigned by store staff
                    </span>
                  </div>
                </div>
              </motion.div>
            )}

            {/* Frame Showcase */}
            {profile.frame && (
              <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.12 }}
                className="overflow-hidden rounded-3xl border border-white/[0.07] bg-zinc-950/70 backdrop-blur-sm"
              >
                <div className="flex items-center gap-2.5 border-b border-white/[0.06] px-5 py-3.5">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-purple-500/25 bg-purple-500/10 text-purple-400">
                    <Frame className="h-3.5 w-3.5" />
                  </span>
                  <h2 className="text-[11px] font-black uppercase tracking-widest text-zinc-500">Active Frame</h2>
                </div>
                <div className="p-5">
                  <div className="flex items-center gap-4">
                    {/* Frame preview */}
                    <div className="relative flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border border-white/[0.08] bg-zinc-900/60">
                      {profile.frame.preview_url ? (
                        <img
                          src={profile.frame.preview_url}
                          alt={profile.frame.name}
                          className="h-14 w-14 object-contain"
                        />
                      ) : profile.frame.image_url ? (
                        <img
                          src={profile.frame.image_url}
                          alt={profile.frame.name}
                          className="h-14 w-14 object-contain"
                        />
                      ) : (
                        <Frame className="h-7 w-7 text-purple-400/50" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="truncate font-black text-white">{profile.frame.name}</p>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        <span className="rounded-full border border-purple-500/20 bg-purple-500/10 px-2 py-0.5 text-[9px] font-black uppercase tracking-wide text-purple-400">
                          {profile.frame.category}
                        </span>
                        {profile.frame.rarity && (
                          <span className="rounded-full border border-amber-500/20 bg-amber-500/10 px-2 py-0.5 text-[9px] font-black uppercase tracking-wide text-amber-400">
                            {profile.frame.rarity}
                          </span>
                        )}
                        {profile.frame.frame_type === "animated" && (
                          <span className="rounded-full border border-fuchsia-500/20 bg-fuchsia-500/10 px-2 py-0.5 text-[9px] font-black uppercase tracking-wide text-fuchsia-400">
                            Animated
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </motion.div>
            )}
          </div>
        )}

        {/* ════════════════════════════════════════════════
            CUSTOMER HIGHLIGHTS
        ════════════════════════════════════════════════ */}
        {highlights.length > 0 && (
          <Section icon={Zap} title="Highlights" accent="#f59e0b" delay={0.14}>
            <div className="flex flex-wrap gap-2.5">
              {highlights.map((h) => {
                const HIcon = h.icon;
                return (
                  <motion.div
                    key={h.label}
                    initial={{ opacity: 0, scale: 0.88 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ type: "spring", stiffness: 380, damping: 20 }}
                    title={h.desc}
                    className="flex items-center gap-2 rounded-2xl border px-3.5 py-2 text-sm font-bold"
                    style={{
                      borderColor: `${h.color}35`,
                      background:  `${h.color}10`,
                      color:        h.color,
                    }}
                  >
                    <HIcon className="h-3.5 w-3.5 shrink-0" />
                    {h.label}
                  </motion.div>
                );
              })}
            </div>
          </Section>
        )}

        {/* ════════════════════════════════════════════════
            BADGES (admin-assigned)
        ════════════════════════════════════════════════ */}
        {profile.db_badges.length > 0 && (
          <Section icon={Award} title="Awards" accent="#f59e0b" delay={0.16}>
            <div className="flex flex-wrap gap-2.5">
              {profile.db_badges.map((b) => (
                <motion.div
                  key={b.id}
                  initial={{ opacity: 0, scale: 0.86 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ type: "spring", stiffness: 400, damping: 22 }}
                  title={b.description ?? b.name}
                  className="flex items-center gap-2.5 rounded-2xl border px-4 py-2.5 text-sm font-bold"
                  style={{
                    borderColor: `${b.color}40`,
                    background:  `${b.color}12`,
                    color:        b.color,
                    boxShadow:   `0 0 14px ${b.color}14`,
                  }}
                >
                  {b.icon_url ? (
                    <img src={b.icon_url} alt={b.name} className="h-4 w-4 object-contain" />
                  ) : (
                    <span className="text-base leading-none">🏅</span>
                  )}
                  {b.name}
                </motion.div>
              ))}
            </div>
          </Section>
        )}

        {/* ════════════════════════════════════════════════
            BADGES (milestone)
        ════════════════════════════════════════════════ */}
        {profile.badges.length > 0 && (
          <Section icon={Sparkles} title="Badges" accent="#a855f7" delay={0.18}>
            <div className="flex flex-wrap gap-2.5">
              {profile.badges.map((b) => (
                <motion.div
                  key={b.key}
                  initial={{ opacity: 0, scale: 0.86 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ type: "spring", stiffness: 400, damping: 22 }}
                  className="flex items-center gap-2 rounded-2xl border px-3.5 py-2 text-sm font-bold"
                  style={{
                    borderColor: `${b.color}38`,
                    background:  `${b.color}10`,
                    color:        b.color,
                  }}
                >
                  <span className="text-base leading-none">{b.emoji}</span>
                  {b.label}
                </motion.div>
              ))}
            </div>
          </Section>
        )}

        {/* ════════════════════════════════════════════════
            RECENT PURCHASES
        ════════════════════════════════════════════════ */}
        {profile.privacy.show_recent_purchases && profile.recent_purchases.length > 0 && (
          <Section icon={ShoppingBag} title="Recent Purchases" accent="#10b981" delay={0.20}>
            <div className="space-y-2">
              {profile.recent_purchases.map((p, i) => (
                <motion.div
                  key={i}
                  initial={{ opacity: 0, x: -8 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: 0.2 + i * 0.04 }}
                  className="flex items-center gap-3.5 rounded-2xl border border-white/[0.06] bg-white/[0.02] px-4 py-3 transition hover:border-white/[0.09] hover:bg-white/[0.03]"
                >
                  {/* Product icon placeholder */}
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/[0.07] bg-gradient-to-br from-purple-700/25 to-fuchsia-700/15">
                    <Package className="h-4.5 w-4.5 text-purple-400/70" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-white">{p.product_name}</p>
                    <p className="mt-0.5 text-[11px] text-zinc-600">{timeAgo(p.purchased_at)}</p>
                  </div>
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500/50" />
                </motion.div>
              ))}
            </div>
          </Section>
        )}

        {/* ════════════════════════════════════════════════
            RECENT REVIEWS
        ════════════════════════════════════════════════ */}
        {profile.privacy.show_reviews && profile.latest_reviews.length > 0 && (
          <Section icon={Star} title="Latest Reviews" accent="#f59e0b" delay={0.22}>
            <div className="space-y-3">
              {profile.latest_reviews.map((rev, i) => (
                <motion.div
                  key={rev.id}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.22 + i * 0.05 }}
                  className="rounded-2xl border border-white/[0.06] bg-white/[0.02] px-5 py-4"
                >
                  <div className="mb-2 flex items-start justify-between gap-3">
                    <div className="flex flex-col gap-1">
                      <Stars rating={rev.rating} />
                      {rev.product_name && (
                        <p className="text-[11px] font-semibold text-purple-400/80">
                          {rev.product_name}
                        </p>
                      )}
                    </div>
                    <span className="shrink-0 text-[10px] text-zinc-700">{timeAgo(rev.created_at)}</span>
                  </div>
                  <p className="line-clamp-3 text-[13px] leading-relaxed text-white/55">
                    {rev.comment}
                  </p>
                </motion.div>
              ))}
            </div>
          </Section>
        )}

        {/* ── Footer ── */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.35 }}
          className="flex flex-col items-center gap-3 pt-2 pb-4"
        >
          <Link
            href="/#products"
            className="flex items-center gap-2 rounded-2xl border border-white/[0.06] bg-white/[0.02] px-5 py-2.5 text-[12px] font-semibold text-white/25 transition hover:border-purple-500/20 hover:text-purple-300"
          >
            <ShoppingBag className="h-3.5 w-3.5" />
            Browse MJ Store
          </Link>
          <Link
            href={`/profile/${profile.username}`}
            className="flex items-center gap-1.5 text-[10px] text-zinc-800 transition hover:text-zinc-600"
          >
            <ExternalLink className="h-2.5 w-2.5" />
            /profile/{profile.username}
          </Link>
        </motion.div>

      </div>
    </main>
  );
}
