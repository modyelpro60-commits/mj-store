"use client";

import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  ChevronLeft,
  FileText,
  LoaderCircle,
  ShoppingBag,
  ShoppingCart,
  Star,
  TrendingUp,
} from "lucide-react";
import { useLanguage }    from "../../lib/i18n/LanguageProvider";
import { useAuth }        from "../auth/AuthProvider";
import { useCart }        from "../cart/CartProvider";
import { useAnalytics }   from "../../lib/analytics/useAnalytics";
import ProductReviews     from "./ProductReviews";

/* ── Types ──────────────────────────────────────────────────────── */

type Product = {
  id: number | string;
  name: string;
  image: string;
  description?: string;
  short_description?: string;
  price: number | string;
  original_price?: number | string | null;
  is_active?: boolean;
  sales_count: number | string;
  features?: string[];
  category?: string | null;
  badge?: string | null;
};

type ReviewSummary = { average: number; count: number };

/* ── Availability ────────────────────────────────────────────── */

function getAvailability(isActive?: boolean) {
  return isActive === false
    ? {
        labelKey: "product.status.unavailable",
        dot:      "bg-zinc-600",
        pill:     "border-zinc-600/25 bg-zinc-600/10 text-zinc-400",
        buyable:  false,
      }
    : {
        labelKey: "product.status.available",
        dot:      "bg-emerald-400 animate-pulse",
        pill:     "border-emerald-500/25 bg-emerald-500/10 text-emerald-400",
        buyable:  true,
      };
}

/* ── Helpers ─────────────────────────────────────────────────── */

function toNum(v: unknown): number {
  const n = typeof v === "number" ? v : Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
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

/* ── Section header ──────────────────────────────────────────── */

function SectionLabel({
  icon: Icon, children,
}: {
  icon: React.ElementType;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center gap-2.5 mb-6">
      <div className="grid h-8 w-8 place-items-center rounded-xl border border-purple-500/20 bg-purple-500/[0.08] text-purple-400">
        <Icon className="h-3.5 w-3.5" />
      </div>
      <h2 className="text-[11px] font-black uppercase tracking-[0.18em] text-zinc-500">
        {children}
      </h2>
    </div>
  );
}

/* ── Divider ─────────────────────────────────────────────────── */
function Divider() {
  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-8">
      <div className="h-px bg-gradient-to-r from-transparent via-white/[0.07] to-transparent" />
    </div>
  );
}

/* ── Description renderer ───────────────────────────────────── */
// Converts flat lines into paragraphs, headings, and bullet lists.
function renderDescription(parts: string[]): React.ReactNode[] {
  const output: React.ReactNode[] = [];
  let bullets: string[] = [];
  let idx = 0;

  const flushBullets = () => {
    if (!bullets.length) return;
    output.push(
      <ul key={`ul-${idx++}`} className="my-1 space-y-2">
        {bullets.map((text, i) => (
          <li key={i} className="flex items-start gap-3">
            <span className="mt-[0.6em] h-1.5 w-1.5 rounded-full bg-purple-400/50 shrink-0" />
            <span className="text-white/70 text-[15px] leading-[1.85]">{text}</span>
          </li>
        ))}
      </ul>
    );
    bullets = [];
  };

  for (const part of parts) {
    if (/^#{1,2}\s/.test(part)) {
      flushBullets();
      const isH1 = part.startsWith("# ");
      const text = part.replace(/^#{1,2}\s+/, "");
      output.push(
        isH1
          ? <h3 key={`h1-${idx++}`} className="text-white/90 text-lg font-black tracking-tight pt-2">{text}</h3>
          : <h4 key={`h2-${idx++}`} className="text-white/70 text-sm font-black uppercase tracking-widest pt-1">{text}</h4>
      );
    } else if (/^[-•*]\s/.test(part)) {
      bullets.push(part.replace(/^[-•*]\s+/, ""));
    } else {
      flushBullets();
      output.push(
        <p key={`p-${idx++}`} className="text-white/70 text-[15px] leading-[1.85]">
          {part}
        </p>
      );
    }
  }
  flushBullets();
  return output;
}

/* ══════════════════════════════════════════════════════════════
 *  MAIN COMPONENT
 * ══════════════════════════════════════════════════════════════ */

export default function ProductDetailsViewV2({ product }: { product: Product }) {
  const { translate, language }                        = useLanguage();
  const dir = language === "ar" ? "rtl" : "ltr";
  const { accessToken, isLoading: authLoading }       = useAuth();
  const prefersReducedMotion                          = useReducedMotion();
  const { trackEvent }                                = useAnalytics();

  const price         = toNum(product.price);
  const originalPrice = toNum(product.original_price);
  const salesCount    = toNum(product.sales_count);
  const availability  = getAvailability(product.is_active);
  const discountPct   = originalPrice > price && price > 0
    ? Math.round((1 - price / originalPrice) * 100) : 0;

  /* ── State ─────────────────────────────────────────────────── */
  const [reviewSummary, setReviewSummary] = useState<ReviewSummary | null>(null);
  const [showSticky,    setShowSticky]    = useState(false);
  const [addingCart,    setAddingCart]    = useState(false);

  const heroBuyRef = useRef<HTMLDivElement>(null);

  const parts = useMemo(
    () =>
      (typeof product.description === "string" ? product.description : "")
        .split("\n").map((p) => p.trim()).filter(Boolean),
    [product.description],
  );
  const hasDescription = parts.length > 0;
  const loggedIn       = !authLoading && !!accessToken;

  /* ── Sticky observer ──────────────────────────────────────── */
  useEffect(() => {
    const el = heroBuyRef.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([e]) => setShowSticky(!e.isIntersecting),
      { rootMargin: "0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  /* ── Handlers ─────────────────────────────────────────────── */
  const router = useRouter();
  const { add } = useCart();

  async function addToCart(): Promise<boolean> {
    if (!availability.buyable) return false;
    if (!loggedIn) {
      try { localStorage.setItem("mj_pending_product", String(product.id)); } catch {}
      toast(translate("product.toast.loginToCart"), { description: translate("product.toast.loginToCartDesc") });
      router.push("/register");
      return false;
    }
    if (addingCart) return false;
    setAddingCart(true);
    const ok = await add(product.id);
    setAddingCart(false);
    if (ok) void trackEvent(product.id, "add_to_cart");
    else toast.error(translate("product.toast.addFailed"));
    return ok;
  }

  async function handleAddToCart() {
    const ok = await addToCart();
    if (ok) toast.success(translate("product.toast.addedToCart"));
  }

  async function handleBuyNow() {
    const ok = await addToCart();
    if (ok) router.push("/cart");
  }

  /* ── RENDER ──────────────────────────────────────────────────── */
  return (
    <div
      className="bg-[#07070D] text-white min-h-screen selection:bg-purple-500/25"
      dir={dir}
    >

      {/* Ambient background */}
      <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden" aria-hidden>
        <div className="absolute -top-40 left-1/4 h-[500px] w-[500px] rounded-full bg-purple-700/[0.05] blur-[160px]" />
      </div>

      {/* ── BREADCRUMB ─────────────────────────────────────────── */}
      <div className="border-b border-white/[0.04] bg-[#09090F]/80 backdrop-blur-sm">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 py-3.5">
          <ol className="flex items-center gap-1.5 text-xs text-white/25 flex-wrap">
            <li><Link href="/" className="hover:text-purple-300 transition-colors">{translate("product.breadcrumb.home")}</Link></li>
            <li><ChevronLeft className="h-3 w-3" /></li>
            <li className="text-white/50 font-medium truncate max-w-[240px]">{product.name}</li>
          </ol>
        </div>
      </div>

      {/* ════════════════════════════════════════════════════════
          HERO — image left / purchase panel right
         ════════════════════════════════════════════════════════ */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12">
        <div className="grid gap-6 lg:gap-10 lg:grid-cols-[58fr_42fr]">

          {/* ── Image Panel (LEFT) ── */}
          <div
            className="relative overflow-hidden rounded-3xl border border-white/[0.05] flex items-center justify-center min-h-[320px] sm:min-h-[440px] lg:min-h-[560px]"
            style={{ background: "radial-gradient(ellipse at 55% 45%, #110820 0%, #07070D 65%)" }}
          >
            {/* Subtle image-tinted glow */}
            <div className="absolute inset-0 overflow-hidden opacity-[0.18]" aria-hidden>
              <img
                src={product.image} alt=""
                className="absolute inset-0 w-full h-full object-cover scale-110 blur-[90px] saturate-150"
              />
            </div>

            {/* Product image with hover lift */}
            <motion.div
              className="relative z-10 p-8 sm:p-12 flex items-center justify-center"
              whileHover={prefersReducedMotion || !availability.buyable ? undefined : { scale: 1.04 }}
              transition={{ duration: 0.4, ease: "easeOut" }}
            >
              <div className="relative overflow-hidden">
                <motion.img
                  src={product.image}
                  alt={product.name}
                  className={[
                    "w-[240px] h-[240px] sm:w-[320px] sm:h-[320px] lg:w-[420px] lg:h-[420px]",
                    "object-contain drop-shadow-[0_24px_60px_rgba(0,0,0,0.85)]",
                    !availability.buyable ? "opacity-40 grayscale" : "",
                  ].join(" ")}
                  initial={{ opacity: 0, scale: 0.93 }}
                  animate={{ opacity: availability.buyable ? 1 : 0.4, scale: 1 }}
                  transition={{ duration: 0.9, ease: [0.25, 0.46, 0.45, 0.94] }}
                />
                {/* Shine sweep */}
                {!prefersReducedMotion && availability.buyable && (
                  <motion.span aria-hidden
                    className="pointer-events-none absolute inset-0"
                    style={{ background: "linear-gradient(110deg,transparent 30%,rgba(255,255,255,0.08) 50%,transparent 70%)" }}
                    initial={{ x: "-100%" }}
                    animate={{ x: "100%" }}
                    transition={{ duration: 1.8, ease: [0.4, 0, 0.2, 1], delay: 1.2, repeat: Infinity, repeatDelay: 6 }}
                  />
                )}
              </div>
            </motion.div>

            {/* Discount badge */}
            {discountPct > 0 && availability.buyable && (
              <motion.div
                initial={{ opacity: 0, scale: 0.75 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ delay: 0.5, duration: 0.35, ease: "backOut" }}
                className="absolute top-4 right-4 rounded-xl border border-red-500/30 bg-red-500/20 backdrop-blur-xl px-3 py-2 text-center"
              >
                <p className="text-[9px] font-black uppercase tracking-widest text-red-400/70 leading-none mb-0.5">OFF</p>
                <p className="text-lg font-black text-red-300 leading-none">{discountPct}%</p>
              </motion.div>
            )}

            {/* Out of stock overlay */}
            {!availability.buyable && (
              <div className="absolute inset-0 z-20 flex items-center justify-center rounded-[inherit] bg-black/55 backdrop-blur-[2px]">
                <motion.div
                  initial={{ opacity: 0, scale: 0.85 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ duration: 0.4, ease: "backOut" }}
                  className="rounded-2xl border border-red-500/35 bg-red-500/15 px-8 py-5 text-center backdrop-blur-xl"
                >
                  <p className="text-[9px] font-black uppercase tracking-[0.25em] mb-2 text-red-400/60">
                    {translate("product.status.unavailable")}
                  </p>
                  <p className="text-2xl font-black text-red-200">Not Available</p>
                </motion.div>
              </div>
            )}
          </div>

          {/* ── Purchase Panel (RIGHT) ── */}
          <div className="flex flex-col gap-5 lg:sticky lg:top-8 lg:self-start">

            {/* Availability pill */}
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35 }}
            >
              <span className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-bold ${availability.pill}`}>
                <span className={`h-1.5 w-1.5 rounded-full flex-shrink-0 ${availability.dot}`} />
                {translate(availability.labelKey)}
              </span>
            </motion.div>

            {/* Product name + meta */}
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, delay: 0.06 }}
            >
              <h1
                className="text-3xl sm:text-4xl font-black leading-[1.1] tracking-tight"
                style={{
                  background: "linear-gradient(135deg, #ffffff 25%, #d8b4fe 60%, #e879f9 100%)",
                  WebkitBackgroundClip: "text",
                  WebkitTextFillColor: "transparent",
                }}
              >
                {product.name}
              </h1>

              {product.short_description && (
                <p className="mt-2 text-sm text-zinc-400 leading-relaxed">
                  {product.short_description}
                </p>
              )}

              {/* Rating + sales row */}
              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
                {reviewSummary && reviewSummary.count > 0 && (
                  <div className="flex items-center gap-2">
                    <Stars rating={reviewSummary.average} size="sm" />
                    <span className="text-sm font-bold text-amber-400">{reviewSummary.average.toFixed(1)}</span>
                    <span className="text-xs text-white/25">
                      ({reviewSummary.count} {reviewSummary.count === 1 ? translate("product.reviews.singular") : translate("product.reviews.plural")})
                    </span>
                  </div>
                )}
                {salesCount > 0 && (
                  <span className="inline-flex items-center gap-1.5 text-xs text-white/45 font-medium">
                    <TrendingUp className="h-3 w-3 text-purple-400/70" />
                    🔥 {salesCount.toLocaleString()}+ {translate("product.sales.count")}
                  </span>
                )}
              </div>
            </motion.div>

            {/* Price block */}
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.12, duration: 0.4 }}
              className="rounded-2xl border border-white/[0.07] bg-white/[0.025] px-5 py-4"
              style={{ boxShadow: "inset 0 1px 0 rgba(255,255,255,0.04)" }}
            >
              {originalPrice > price && (
                <p className="text-sm font-semibold text-zinc-600 line-through leading-none mb-2 tabular-nums">
                  {originalPrice.toLocaleString("en")} EGP
                </p>
              )}

              <div className="flex items-center gap-3 flex-wrap">
                <p
                  className="text-4xl sm:text-5xl font-black leading-none tracking-tight tabular-nums"
                  style={{
                    background: "linear-gradient(90deg,#f5f5f5 0%,#e2d9f3 50%,#c084fc 100%)",
                    WebkitBackgroundClip: "text",
                    WebkitTextFillColor: "transparent",
                  }}
                >
                  {price.toLocaleString("en")}
                  <span className="text-lg font-bold ms-1.5 opacity-60">EGP</span>
                </p>
                {discountPct > 0 && (
                  <span className="inline-flex items-center rounded-xl border border-red-500/35 bg-red-500/15 px-3 py-1.5 text-sm font-black text-red-300 leading-none">
                    -{discountPct}% OFF
                  </span>
                )}
              </div>

              {discountPct > 0 && (
                <p className="mt-2.5 text-[11px] font-semibold text-emerald-400 flex items-center gap-1.5">
                  <span className="h-1 w-1 rounded-full bg-emerald-400" />
                  {translate("product.savings.prefix")} {(originalPrice - price).toLocaleString("en")} EGP {translate("product.savings.onThisOrder")}
                </p>
              )}
            </motion.div>

            {/* Out of stock notice */}
            {!availability.buyable && (
              <motion.div
                initial={{ opacity: 0, scale: 0.97 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ delay: 0.18 }}
                className={`flex items-start gap-3 rounded-2xl border px-4 py-3.5 ${availability.pill}`}
              >
                <span className={`mt-0.5 h-2 w-2 rounded-full flex-shrink-0 ${availability.dot}`} />
                <div>
                  <p className="text-sm font-black mb-0.5">{translate(availability.labelKey)}</p>
                  <p className="text-xs opacity-70 leading-relaxed">
                    {translate("product.unavailable.notice")}
                  </p>
                </div>
              </motion.div>
            )}

            {/* CTA buttons */}
            <motion.div
              ref={heroBuyRef}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.18, duration: 0.4 }}
              className="space-y-3"
            >
              {/* Buy Now */}
              <motion.button
                onClick={handleBuyNow}
                disabled={addingCart || !availability.buyable}
                whileHover={prefersReducedMotion || !availability.buyable ? undefined : { scale: 1.02, boxShadow: "0 0 48px rgba(139,92,246,0.55)" }}
                whileTap={availability.buyable ? { scale: 0.97 } : undefined}
                className={[
                  "relative w-full overflow-hidden group flex items-center justify-center gap-2.5 rounded-2xl px-6 py-4 text-[15px] font-black text-white transition-all duration-300",
                  availability.buyable ? "disabled:opacity-75" : "opacity-35 cursor-not-allowed",
                ].join(" ")}
                style={availability.buyable ? {
                  background: "linear-gradient(135deg,#7c3aed 0%,#a855f7 50%,#d946ef 100%)",
                  boxShadow: "0 0 36px rgba(139,92,246,0.40)",
                } : {
                  background: "linear-gradient(135deg,#3f3f46 0%,#52525b 100%)",
                }}
              >
                {availability.buyable && (
                  <span aria-hidden className="absolute inset-0 translate-x-[110%] group-hover:translate-x-[-110%] bg-gradient-to-l from-transparent via-white/10 to-transparent transition-transform duration-700" />
                )}
                {addingCart
                  ? <LoaderCircle className="relative h-5 w-5 animate-spin shrink-0" />
                  : <ShoppingBag className="relative h-5 w-5 shrink-0" />}
                <span className="relative">
                  {availability.buyable ? translate("product.buy.now") : translate(availability.labelKey)}
                </span>
              </motion.button>

              {/* Add to Cart */}
              <motion.button
                onClick={handleAddToCart}
                disabled={addingCart || !availability.buyable}
                whileHover={prefersReducedMotion || !availability.buyable ? undefined : { scale: 1.01 }}
                whileTap={availability.buyable ? { scale: 0.98 } : undefined}
                className={[
                  "w-full flex items-center justify-center gap-2.5 rounded-2xl border px-6 py-3.5 text-sm font-bold transition-all duration-200",
                  availability.buyable
                    ? "border-purple-500/25 bg-purple-500/[0.06] hover:border-purple-400/40 hover:bg-purple-500/10 text-white/55 hover:text-white/90 disabled:opacity-75"
                    : "border-white/[0.05] bg-white/[0.02] text-white/18 cursor-not-allowed opacity-35",
                ].join(" ")}
              >
                <ShoppingCart className="h-4 w-4" />
                {translate("product.cart.add")}
              </motion.button>
            </motion.div>

          </div>
        </div>
      </section>

      {/* ════════════════════════════════════════════════════════
          DESCRIPTION
         ════════════════════════════════════════════════════════ */}
      {hasDescription && (
        <>
          <Divider />
          <section className="max-w-6xl mx-auto px-4 sm:px-8 py-10">
            <SectionLabel icon={FileText}>{translate("product.section.details")}</SectionLabel>
            <div className="space-y-4">
              {renderDescription(parts)}
            </div>
          </section>
        </>
      )}

      {/* ════════════════════════════════════════════════════════
          REVIEWS
         ════════════════════════════════════════════════════════ */}
      <Divider />
      <section className="max-w-6xl mx-auto px-4 sm:px-8 py-10 pb-28">
        <SectionLabel icon={Star}>{translate("product.section.reviews")}</SectionLabel>
        <ProductReviews productId={product.id} onSummary={setReviewSummary} />
      </section>

      {/* ════════════════════════════════════════════════════════
          STICKY BUY BAR
         ════════════════════════════════════════════════════════ */}
      <AnimatePresence>
        {showSticky && (
          <motion.div
            initial={{ y: "100%", opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: "100%", opacity: 0 }}
            transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
            className="fixed bottom-0 left-0 right-0 z-50"
          >
            <div className="border-t border-white/[0.06] bg-[#09090F]/96 backdrop-blur-2xl px-5 py-3.5">
              <div className="max-w-6xl mx-auto flex items-center justify-between gap-4">

                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="h-10 w-10 rounded-xl border border-white/[0.06] bg-white/[0.03] grid place-items-center shrink-0 overflow-hidden">
                    <img src={product.image} alt="" className="h-8 w-8 object-contain" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[11px] text-white/25 truncate leading-tight">{product.name}</p>
                    <div className="flex items-baseline gap-2">
                      <p className="text-lg font-black leading-tight">
                        {price.toLocaleString("en")} <span className="text-xs text-white/40">EGP</span>
                      </p>
                      {originalPrice > price && (
                        <p className="text-xs font-bold text-red-400/55 line-through">
                          {originalPrice.toLocaleString("en")}
                        </p>
                      )}
                    </div>
                  </div>
                </div>

                <motion.button
                  onClick={handleBuyNow}
                  disabled={addingCart || !availability.buyable}
                  whileHover={prefersReducedMotion || !availability.buyable ? undefined : { scale: 1.03 }}
                  whileTap={availability.buyable ? { scale: 0.97 } : undefined}
                  className={[
                    "shrink-0 flex items-center gap-2 rounded-xl px-6 py-2.5 text-sm font-black text-white transition-all",
                    availability.buyable ? "disabled:opacity-75" : "opacity-35 cursor-not-allowed",
                  ].join(" ")}
                  style={availability.buyable ? {
                    background: "linear-gradient(135deg,#7c3aed,#a855f7)",
                    boxShadow: "0 0 28px rgba(139,92,246,0.4)",
                  } : {
                    background: "linear-gradient(135deg,#3f3f46,#52525b)",
                  }}
                >
                  {addingCart
                    ? <LoaderCircle className="h-4 w-4 animate-spin" />
                    : <ShoppingBag className="h-4 w-4" />}
                  {availability.buyable ? translate("product.buy.now") : translate(availability.labelKey)}
                </motion.button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

    </div>
  );
}
