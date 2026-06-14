"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowLeft,
  Calendar,
  LoaderCircle,
  MessageSquare,
  Package,
  ShoppingBag,
  Sparkles,
  Star,
} from "lucide-react";
import UserAvatar, { RoleBadgeChip, VerifiedBadge } from "../../../components/ui/UserAvatar";
import CustomerLevelBadge from "../../../components/loyalty/CustomerLevelBadge";
import VipBadge from "../../../components/loyalty/VipBadge";

/* ══════════════════════════════════════════════════════════════════
   TYPES
══════════════════════════════════════════════════════════════════ */

interface PublicBadge {
  key: string;
  label: string;
  emoji: string;
  color: string;
}

interface DbBadge {
  id: number;
  name: string;
  slug: string;
  icon_url: string | null;
  description: string | null;
  color: string;
}

interface ActiveFrame {
  id: number;
  name: string;
  slug: string;
  image_url: string | null;
  preview_url: string | null;
  frame_type: "static" | "animated";
  category: string;
  rarity: string;
}

interface PublicReview {
  id: number;
  rating: number;
  comment: string;
  created_at: string;
  product_name: string | null;
}

interface ProfileData {
  username: string | null;
  full_name: string | null;
  role: string;
  vip_tier: string | null;
  verified: boolean;
  joined_at: string;
  level: { key: string; label: string; emoji: string; color: string };
  stats: { total_reviews: number; completed_orders: number; avg_rating: number | null };
  frame: ActiveFrame | null;
  db_badges: DbBadge[];
  badges: PublicBadge[];
  latest_reviews: PublicReview[];
}

/* ══════════════════════════════════════════════════════════════════
   HELPERS
══════════════════════════════════════════════════════════════════ */

function fmtDate(iso: string) {
  return new Date(iso).toLocaleDateString(undefined, { year: "numeric", month: "long" });
}

function timeAgo(iso: string) {
  const diff = Date.now() - new Date(iso).getTime();
  const d = Math.floor(diff / 86_400_000);
  if (d === 0) return "today";
  if (d === 1) return "yesterday";
  if (d < 30)  return `${d}d ago`;
  const m = Math.floor(d / 30);
  if (m < 12)  return `${m}mo ago`;
  return `${Math.floor(m / 12)}y ago`;
}

/* ── Star rating display ── */
function Stars({ rating, size = "sm" }: { rating: number; size?: "sm" | "lg" }) {
  const sz = size === "lg" ? "h-4 w-4" : "h-3 w-3";
  return (
    <span className="flex items-center gap-0.5">
      {Array.from({ length: 5 }).map((_, i) => (
        <Star
          key={i}
          className={`${sz} ${i < rating ? "fill-amber-400 text-amber-400" : "text-zinc-700"}`}
        />
      ))}
    </span>
  );
}

/* ── Stat card ── */
function StatCard({ label, value, icon: Icon, color }: { label: string; value: string; icon: React.ElementType; color: string }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-2xl border border-white/[0.06] bg-white/[0.02] px-5 py-4">
      <div className={`flex h-9 w-9 items-center justify-center rounded-xl border ${color}`}>
        <Icon className="h-4 w-4" />
      </div>
      <p className="text-xl font-black text-white">{value}</p>
      <p className="text-[10px] font-bold uppercase tracking-widest text-zinc-600">{label}</p>
    </div>
  );
}

/* ══════════════════════════════════════════════════════════════════
   NOT FOUND STATE
══════════════════════════════════════════════════════════════════ */

function NotFound({ username }: { username: string }) {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-[#050507] text-white px-4">
      <div className="pointer-events-none fixed inset-0 -z-10">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(168,85,247,0.08),transparent_50%)]" />
      </div>
      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        className="flex flex-col items-center gap-5 text-center max-w-sm"
      >
        <div className="flex h-20 w-20 items-center justify-center rounded-3xl border border-white/[0.06] bg-zinc-900/60">
          <span className="text-3xl">👤</span>
        </div>
        <div>
          <h1 className="text-xl font-black">Profile not found</h1>
          <p className="mt-1.5 text-sm text-zinc-600">
            No user with the username <span className="font-bold text-purple-400">@{username}</span> exists.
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

  const [profile, setProfile] = useState<ProfileData | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    if (!username) return;
    setLoading(true);
    fetch(`/api/profile/${encodeURIComponent(username)}`)
      .then((r) => r.json())
      .then((j: { success: boolean; data?: ProfileData; error?: string }) => {
        if (j.success && j.data) {
          setProfile(j.data);
        } else {
          setNotFound(true);
        }
      })
      .catch(() => setNotFound(true))
      .finally(() => setLoading(false));
  }, [username]);

  /* ── Loading ── */
  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#050507]">
        <LoaderCircle className="h-6 w-6 animate-spin text-purple-400/40" />
      </main>
    );
  }

  /* ── Not found ── */
  if (notFound || !profile) {
    return <NotFound username={username ?? ""} />;
  }

  const avgRating = profile.stats.avg_rating;

  /* ════════════════════════════════════════════════════════
     RENDER
  ════════════════════════════════════════════════════════ */
  return (
    <main className="min-h-screen bg-[#050507] pb-16 text-white">

      {/* ── Ambient background ── */}
      <div className="pointer-events-none fixed inset-0 -z-10">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(168,85,247,0.13),transparent_45%),radial-gradient(ellipse_at_bottom_right,rgba(124,58,237,0.09),transparent_35%)]" />
        <div className="absolute inset-0 opacity-[0.05] [background-image:linear-gradient(rgba(168,85,247,0.4)_1px,transparent_1px),linear-gradient(90deg,rgba(168,85,247,0.4)_1px,transparent_1px)] [background-size:64px_64px]" />
        <div className="absolute left-[-8%] top-[-12%] h-[30rem] w-[30rem] rounded-full bg-purple-700/10 blur-[140px]" />
        <div className="absolute right-[-6%] bottom-[-8%] h-[24rem] w-[24rem] rounded-full bg-fuchsia-600/7 blur-[120px]" />
      </div>

      <div className="mx-auto max-w-2xl px-4 pt-10 sm:px-6">

        {/* ── Back to store ── */}
        <Link
          href="/"
          className="mb-6 inline-flex items-center gap-2 rounded-xl border border-white/[0.07] bg-white/[0.03] px-3.5 py-1.5 text-[12px] font-semibold text-white/35 transition hover:border-purple-500/25 hover:text-white/60"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          MJ Store
        </Link>

        {/* ══════════════════════════════════════════
            PROFILE CARD
        ══════════════════════════════════════════ */}
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          className="relative overflow-hidden rounded-3xl border border-white/[0.08] bg-zinc-950/80 shadow-[0_0_0_1px_rgba(168,85,247,0.06)_inset,0_24px_80px_rgba(0,0,0,0.6)] backdrop-blur-xl"
        >
          {/* Top shimmer bar */}
          <div
            className="h-1 w-full"
            style={{
              background:
                "linear-gradient(90deg,rgba(168,85,247,0),rgba(168,85,247,0.5) 30%,rgba(139,92,246,0.7) 50%,rgba(168,85,247,0.5) 70%,rgba(168,85,247,0))",
              backgroundSize: "200% auto",
              animation: "mj-owner-shimmer 4s linear infinite",
            }}
          />

          <div className="px-6 pb-6 pt-7">
            {/* Avatar row */}
            <div className="flex flex-col items-center gap-4 text-center sm:flex-row sm:text-left">
              {/* Avatar + frame overlay */}
              <div className="relative shrink-0">
                <UserAvatar role={profile.role} verified={profile.verified} size="2xl" />

                {/* Frame image — absolutely positioned over avatar (real file, no CSS fake) */}
                {profile.frame?.image_url && (
                  <img
                    src={profile.frame.image_url}
                    alt={profile.frame.name}
                    className="pointer-events-none absolute inset-0 h-full w-full object-contain"
                    style={{ zIndex: 10 }}
                  />
                )}

                {/* Level badge pinned bottom-right of avatar */}
                <div className="absolute -bottom-2 -right-2" style={{ zIndex: 11 }}>
                  <CustomerLevelBadge level={profile.level.key} size="xs" />
                </div>
              </div>

              <div className="flex-1 min-w-0">
                <h1 className="text-2xl font-black tracking-tight text-white">
                  {profile.full_name ?? `@${profile.username ?? "User"}`}
                </h1>
                {profile.username && (
                  <p className="mt-0.5 text-sm text-zinc-500">@{profile.username}</p>
                )}

                {/* Badges row */}
                <div className="mt-3 flex flex-wrap justify-center gap-2 sm:justify-start">
                  {profile.verified && <VerifiedBadge />}
                  <RoleBadgeChip role={profile.role} showUser={false} />
                  {profile.vip_tier && <VipBadge tier={profile.vip_tier} />}
                  <span
                    className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide"
                    style={{
                      borderColor: `${profile.level.color}55`,
                      background:  `${profile.level.color}18`,
                      color:        profile.level.color,
                    }}
                  >
                    <span>{profile.level.emoji}</span>
                    {profile.level.label}
                  </span>
                </div>

                {/* Join date */}
                <div className="mt-3 flex items-center justify-center gap-1.5 sm:justify-start">
                  <Calendar className="h-3.5 w-3.5 text-zinc-600" />
                  <span className="text-[12px] text-zinc-600">Joined {fmtDate(profile.joined_at)}</span>
                </div>
              </div>
            </div>

            {/* Stats row */}
            <div className="mt-6 grid grid-cols-3 gap-3">
              <StatCard
                label="Reviews"
                value={profile.stats.total_reviews.toString()}
                icon={Star}
                color="border-amber-500/20 bg-amber-500/10 text-amber-400"
              />
              <StatCard
                label="Orders"
                value={profile.stats.completed_orders.toString()}
                icon={ShoppingBag}
                color="border-emerald-500/20 bg-emerald-500/10 text-emerald-400"
              />
              <StatCard
                label="Avg Rating"
                value={avgRating != null ? avgRating.toFixed(1) : "—"}
                icon={Sparkles}
                color="border-purple-500/20 bg-purple-500/10 text-purple-400"
              />
            </div>
          </div>
        </motion.div>

        {/* ══════════════════════════════════════════
            ADMIN-ASSIGNED BADGES (db_badges)
        ══════════════════════════════════════════ */}
        {profile.db_badges.length > 0 && (
          <motion.section
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.06 }}
            className="mt-5"
          >
            <h2 className="mb-3 flex items-center gap-2 text-[10px] font-black uppercase tracking-widest text-zinc-600">
              <Sparkles className="h-3 w-3" />
              Awards
            </h2>
            <div className="flex flex-wrap gap-2.5">
              {profile.db_badges.map((b) => (
                <motion.div
                  key={b.id}
                  initial={{ opacity: 0, scale: 0.85 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ type: "spring", stiffness: 420, damping: 22 }}
                  className="flex items-center gap-2 rounded-2xl border px-3.5 py-2 text-[12px] font-bold"
                  style={{
                    borderColor: `${b.color}40`,
                    background:  `${b.color}14`,
                    color:        b.color,
                  }}
                  title={b.description ?? b.name}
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
          </motion.section>
        )}

        {/* ══════════════════════════════════════════
            EARNED BADGES (milestone)
        ══════════════════════════════════════════ */}
        {profile.badges.length > 0 && (
          <motion.section
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.08 }}
            className="mt-5"
          >
            <h2 className="mb-3 flex items-center gap-2 text-[10px] font-black uppercase tracking-widest text-zinc-600">
              <Sparkles className="h-3 w-3" />
              Badges
            </h2>
            <div className="flex flex-wrap gap-2.5">
              {profile.badges.map((b) => (
                <motion.div
                  key={b.key}
                  initial={{ opacity: 0, scale: 0.85 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ type: "spring", stiffness: 420, damping: 22 }}
                  className="flex items-center gap-2 rounded-2xl border px-3.5 py-2 text-[12px] font-bold"
                  style={{
                    borderColor: `${b.color}40`,
                    background:  `${b.color}14`,
                    color:        b.color,
                  }}
                >
                  <span className="text-base leading-none">{b.emoji}</span>
                  {b.label}
                </motion.div>
              ))}
            </div>
          </motion.section>
        )}

        {/* ══════════════════════════════════════════
            LATEST REVIEWS
        ══════════════════════════════════════════ */}
        <motion.section
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.14 }}
          className="mt-5"
        >
          <h2 className="mb-3 flex items-center gap-2 text-[10px] font-black uppercase tracking-widest text-zinc-600">
            <MessageSquare className="h-3 w-3" />
            Latest Reviews
          </h2>

          {profile.latest_reviews.length === 0 ? (
            <div className="flex flex-col items-center gap-3 rounded-3xl border border-white/[0.05] bg-zinc-950/40 py-12 text-center">
              <Package className="h-8 w-8 text-white/10" />
              <p className="text-sm text-white/20">No reviews yet.</p>
            </div>
          ) : (
            <div className="space-y-3">
              {profile.latest_reviews.map((rev, i) => (
                <motion.div
                  key={rev.id}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.14 + i * 0.05 }}
                  className="rounded-2xl border border-white/[0.06] bg-zinc-950/60 px-5 py-4"
                >
                  <div className="flex items-start justify-between gap-3 mb-2">
                    <div className="flex flex-col gap-1">
                      <Stars rating={rev.rating} size="sm" />
                      {rev.product_name && (
                        <p className="text-[11px] font-semibold text-purple-400/80">{rev.product_name}</p>
                      )}
                    </div>
                    <span className="shrink-0 text-[10px] text-zinc-700">{timeAgo(rev.created_at)}</span>
                  </div>
                  <p className="text-[13px] leading-relaxed text-white/60 line-clamp-3">{rev.comment}</p>
                </motion.div>
              ))}
            </div>
          )}
        </motion.section>

        {/* ── Footer store link ── */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.3 }}
          className="mt-8 flex justify-center"
        >
          <Link
            href="/#products"
            className="flex items-center gap-2 rounded-2xl border border-white/[0.06] bg-white/[0.03] px-5 py-2.5 text-[12px] font-semibold text-white/25 transition hover:border-purple-500/20 hover:text-purple-300"
          >
            <ShoppingBag className="h-3.5 w-3.5" />
            Browse MJ Store
          </Link>
        </motion.div>
      </div>
    </main>
  );
}
