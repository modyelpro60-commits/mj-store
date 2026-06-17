"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { Check, LoaderCircle, Star } from "lucide-react";
import UserAvatar, { RoleBadgeChip } from "../ui/UserAvatar";
import CustomerLevelBadge from "../loyalty/CustomerLevelBadge";
import VipBadge from "../loyalty/VipBadge";
import { useAuth } from "../auth/AuthProvider";
import { useLanguage } from "../../lib/i18n/LanguageProvider";

/* ── Config ──────────────────────────────────────────────────────── */
const MIN_LEN = 3;

/* ── Types (mirror the API response) ─────────────────────────────── */
interface Frame {
  id: number; name: string; slug: string;
  image_url: string | null; preview_url: string | null;
  frame_type: "static" | "animated"; category: string; rarity: string;
}

interface ReviewAuthor {
  id: string;
  username: string | null;
  full_name: string | null;
  role: string;
  verified: boolean;
  vip_tier: string | null;
  level: { key: string; label: string; emoji: string; color: string } | null;
  frame: Frame | null;
}

interface Review {
  id: number;
  rating: number;
  review_text: string;
  verified_purchase: boolean;
  created_at: string;
  author: ReviewAuthor;
}

interface Summary { average: number; count: number }

/* ── Helpers ─────────────────────────────────────────────────────── */
function timeAgo(iso: string) {
  const d = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  if (d <= 0) return "today";
  if (d === 1) return "yesterday";
  if (d < 30) return `${d}d ago`;
  const m = Math.floor(d / 30);
  if (m < 12) return `${m}mo ago`;
  return `${Math.floor(m / 12)}y ago`;
}

function Stars({ rating, size = "sm" }: { rating: number; size?: "sm" | "md" | "lg" }) {
  const cls = size === "lg" ? "h-5 w-5" : size === "md" ? "h-4 w-4" : "h-3.5 w-3.5";
  return (
    <div className="flex gap-0.5" aria-label={`${rating} out of 5`}>
      {[1, 2, 3, 4, 5].map((s) => (
        <Star
          key={s}
          className={`${cls} ${
            s <= Math.round(rating)
              ? "fill-amber-400 text-amber-400"
              : "fill-white/[0.06] text-white/[0.06]"
          }`}
        />
      ))}
    </div>
  );
}

/* ── Avatar + frame overlay (reuses the shared identity system) ──── */
function FramedAvatar({ author }: { author: ReviewAuthor }) {
  return (
    <div className="relative shrink-0">
      <UserAvatar role={author.role} verified={author.verified} vipTier={author.vip_tier} loyaltyLevel={author.level?.key ?? null} size="md" />
      {author.frame?.image_url && (
        <img
          src={author.frame.image_url}
          alt={author.frame.name}
          className="pointer-events-none absolute inset-0 h-full w-full object-contain"
          style={{ zIndex: 10 }}
        />
      )}
    </div>
  );
}

/* ── Username (clickable only when a username exists) ────────────── */
function AuthorName({ author }: { author: ReviewAuthor }) {
  const display = author.full_name ?? (author.username ? `@${author.username}` : "Customer");
  if (author.username) {
    return (
      <Link
        href={`/profile/${author.username}`}
        className="text-sm font-bold text-white/80 leading-none transition-colors hover:text-purple-300"
      >
        {display}
      </Link>
    );
  }
  return <span className="text-sm font-bold text-white/70 leading-none">{display}</span>;
}

/* ══════════════════════════════════════════════════════════════════
 *  ProductReviews — Reviews V1
 * ══════════════════════════════════════════════════════════════════ */
export default function ProductReviews({
  productId,
  onSummary,
}: {
  productId: number | string;
  onSummary?: (summary: Summary) => void;
}) {
  const { translate } = useLanguage();
  const { accessToken, isLoading: authLoading } = useAuth();
  const loggedIn = !authLoading && !!accessToken;

  const [reviews, setReviews] = useState<Review[]>([]);
  const [summary, setSummary] = useState<Summary>({ average: 0, count: 0 });
  const [busy, setBusy] = useState(true);

  // Form state
  const [rating, setRating]   = useState(0);
  const [hover, setHover]     = useState(0);
  const [text, setText]       = useState("");
  const [posting, setPosting] = useState(false);
  const [error, setError]     = useState("");
  const [done, setDone]       = useState(false);

  const onSummaryRef = useRef(onSummary);
  onSummaryRef.current = onSummary;

  const fetchReviews = useCallback(async () => {
    try {
      const r = await fetch(`/api/product/${productId}/reviews`);
      const d = await r.json();
      if (d.success) {
        setReviews(d.reviews ?? []);
        setSummary(d.summary ?? { average: 0, count: 0 });
        onSummaryRef.current?.(d.summary ?? { average: 0, count: 0 });
      }
    } catch {
      /* ignore — keep empty state */
    } finally {
      setBusy(false);
    }
  }, [productId]);

  useEffect(() => { void fetchReviews(); }, [fetchReviews]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (posting || !accessToken) return;
    setError("");
    if (rating < 1) { setError(translate("product.reviews.ratingRequired")); return; }
    if (text.trim().length < MIN_LEN) { setError(translate("product.reviews.minChars")); return; }

    setPosting(true);
    try {
      const r = await fetch(`/api/product/${productId}/reviews`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
        body: JSON.stringify({ rating, review_text: text.trim() }),
      });
      const d = await r.json();
      if (!d.success) { setError(d.error || translate("product.reviews.error")); return; }
      setDone(true);
      setText("");
      setRating(0);
      await fetchReviews();
    } catch {
      setError(translate("product.reviews.connectionError"));
    } finally {
      setPosting(false);
    }
  }

  const textLen = text.trim().length;

  return (
    <div className="space-y-6">

      {/* ── Summary: average rating + total ── */}
      {!busy && summary.count > 0 && (
        <div className="flex items-center gap-4 rounded-3xl border border-white/[0.06] bg-zinc-900/30 p-5">
          <div className="flex flex-col items-center gap-1 shrink-0">
            <p className="text-4xl font-black text-white leading-none tabular-nums">
              {summary.average.toFixed(1)}
            </p>
            <Stars rating={summary.average} size="md" />
          </div>
          <div className="h-10 w-px bg-white/[0.06]" />
          <p className="text-sm text-white/40">
            {translate("product.reviews.basedOn").replace("{n}", String(summary.count))}
          </p>
        </div>
      )}

      {/* ── Review list (newest first) ── */}
      <div className="space-y-3">
        {busy ? (
          <div className="flex items-center gap-2 py-8 text-white/20">
            <LoaderCircle className="h-4 w-4 animate-spin" />
            <span className="text-sm">{translate("product.reviews.loading")}</span>
          </div>
        ) : reviews.length === 0 ? (
          <div className="rounded-3xl border border-white/[0.05] bg-white/[0.015] py-14 text-center">
            <div className="mx-auto mb-3 grid h-14 w-14 place-items-center rounded-2xl border border-white/[0.04] bg-white/[0.02]">
              <Star className="h-6 w-6 text-white/[0.08]" />
            </div>
            <p className="text-sm text-white/25">{translate("product.reviews.empty")}</p>
          </div>
        ) : (
          reviews.map((rv, i) => (
            <motion.article
              key={rv.id}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: Math.min(i * 0.04, 0.3) }}
              className="rounded-2xl border border-white/[0.06] bg-white/[0.025] p-4 sm:p-5"
            >
              <div className="flex items-start gap-3.5">
                <FramedAvatar author={rv.author} />

                <div className="min-w-0 flex-1">
                  {/* Identity row */}
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
                    <AuthorName author={rv.author} />
                    <RoleBadgeChip role={rv.author.role} />
                    {rv.author.level && (
                      <CustomerLevelBadge level={rv.author.level.key} size="xs" />
                    )}
                    <VipBadge tier={rv.author.vip_tier} size="xs" />
                  </div>

                  {/* Rating + date */}
                  <div className="mt-2 flex flex-wrap items-center gap-2.5">
                    <Stars rating={rv.rating} size="sm" />
                    <time className="text-[10px] text-white/20">{timeAgo(rv.created_at)}</time>
                  </div>

                  {/* Review text */}
                  <p className="mt-2.5 text-sm leading-relaxed text-white/60 whitespace-pre-wrap break-words">
                    {rv.review_text}
                  </p>
                </div>
              </div>
            </motion.article>
          ))
        )}
      </div>

      {/* ── Write form / login prompt ── */}
      {loggedIn ? (
        <form
          onSubmit={submit}
          className="space-y-4 rounded-3xl border border-white/[0.06] bg-zinc-900/30 p-5 sm:p-6"
        >
          <p className="text-xs font-black uppercase tracking-widest text-zinc-600">
            {translate("product.reviews.writeTitle")}
          </p>

          {/* Star picker */}
          <div className="flex gap-1.5">
            {[1, 2, 3, 4, 5].map((s) => (
              <button
                key={s}
                type="button"
                aria-label={`${s} stars`}
                onClick={() => setRating(s)}
                onMouseEnter={() => setHover(s)}
                onMouseLeave={() => setHover(0)}
                className="p-0.5 transition-transform hover:scale-110"
              >
                <Star
                  className={`h-6 w-6 transition-colors ${
                    s <= (hover || rating)
                      ? "fill-amber-400 text-amber-400"
                      : "fill-white/[0.06] text-white/[0.06]"
                  }`}
                />
              </button>
            ))}
          </div>

          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={translate("product.reviews.placeholder")}
            className="min-h-[90px] w-full resize-none rounded-xl border border-white/[0.06] bg-white/[0.03] px-4 py-3 text-sm text-white/70 outline-none transition-all placeholder:text-white/15 focus:border-purple-500/35 focus:bg-purple-500/[0.03]"
          />

          <div className="flex items-center justify-between">
            <span className={`text-[11px] ${textLen >= MIN_LEN ? "text-emerald-400/70" : "text-white/25"}`}>
              {textLen < MIN_LEN
                ? translate("product.reviews.minChars")
                : `${textLen} ${translate("product.reviews.characters")}`}
            </span>
            {error && <span className="text-[11px] text-red-400/80">{error}</span>}
            {done && !error && (
              <span className="flex items-center gap-1 text-[11px] text-emerald-400/80">
                <Check className="h-3 w-3" /> {translate("product.reviews.submitted")}
              </span>
            )}
          </div>

          <button
            type="submit"
            disabled={posting || rating < 1 || textLen < MIN_LEN}
            className="flex items-center gap-2 rounded-xl px-6 py-2.5 text-sm font-black text-white transition-all disabled:opacity-35"
            style={{ background: "linear-gradient(135deg,#7c3aed,#a855f7)" }}
          >
            {posting && <LoaderCircle className="h-4 w-4 animate-spin" />}
            {posting ? translate("product.reviews.submitting") : translate("product.reviews.submit")}
          </button>
        </form>
      ) : (
        <div className="rounded-3xl border border-white/[0.05] bg-white/[0.015] p-6 text-center">
          <Star className="mx-auto mb-3 h-8 w-8 text-white/[0.08]" />
          <p className="mb-4 text-sm text-white/25">{translate("product.reviews.loginRequired")}</p>
          <Link href="/login">
            <button
              type="button"
              className="rounded-xl px-6 py-2.5 text-sm font-black text-white transition-all"
              style={{ background: "linear-gradient(135deg,#7c3aed,#a855f7)" }}
            >
              {translate("nav.login")}
            </button>
          </Link>
        </div>
      )}
    </div>
  );
}
