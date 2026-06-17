import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import {
  computeCustomerLevel,
  nextCustomerLevel,
  levelProgress,
  CUSTOMER_LEVELS,
  type ThresholdMap,
} from "../../../../lib/loyalty/levels";
import { loadLoyaltyThresholds } from "../../../lib/loyalty/thresholds";
import { resolveUserFrame, getUserBadges } from "../../../../lib/frames/resolveFrame";

function svc() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );
}

function normalizeRole(r: string | null): string {
  if (!r) return "user";
  const v = r.trim().toLowerCase();
  if (v === "customer" || v === "member") return "user";
  return v;
}

const DEFAULT_PRIVACY = {
  show_orders_count:     true,
  show_total_spent:      true,
  show_reviews:          true,
  show_recent_purchases: true,
};

function thresholdFor(key: string, thresholds: ThresholdMap): number {
  const def = CUSTOMER_LEVELS.find((l) => l.key === key);
  if (!def) return 0;
  const v = thresholds[def.key as keyof ThresholdMap];
  return typeof v === "number" ? v : def.minCompletedOrders;
}

/* ── GET /api/profile/[username] ─────────────────────────────────────────── */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ username: string }> }
) {
  const { username } = await params;
  if (!username) {
    return NextResponse.json({ success: false, error: "Username required" }, { status: 400 });
  }

  const db = svc();
  const thresholds = await loadLoyaltyThresholds(db);

  // ── Profile ────────────────────────────────────────────────────────────────
  // NOTE: profile_privacy is intentionally excluded here.
  // The migration that adds the column (20260646_profile_privacy.sql) must be
  // applied manually via the Supabase dashboard before it can be selected.
  // Until then, DEFAULT_PRIVACY (all-enabled) is used for every profile.
  // Privacy preferences stored in the DB are loaded by a separate query below
  // once the column exists — see the privacy fetch block further down.
  const { data: profile, error: profErr } = await db
    .from("profiles")
    .select("id,full_name,username,role,vip_tier,verified,created_at")
    .ilike("username", username)
    .maybeSingle();

  // Distinguish DB errors (500) from genuine not-found (404).
  if (profErr) {
    console.error("[profile] DB error looking up username:", username, profErr.message);
    return NextResponse.json({ success: false, error: "Server error" }, { status: 500 });
  }
  if (!profile) {
    return NextResponse.json({ success: false, error: "Profile not found" }, { status: 404 });
  }

  const p = profile as {
    id: string;
    full_name: string | null;
    username: string | null;
    role: string | null;
    vip_tier: string | null;
    verified: boolean | null;
    created_at: string;
  };

  const normalizedRole = normalizeRole(p.role);

  // Try to load privacy settings from the DB column (only works after the
  // 20260646_profile_privacy migration has been applied).
  // If the column doesn't exist yet, privErr is set and we silently use DEFAULT_PRIVACY.
  let privacy = { ...DEFAULT_PRIVACY };
  const { data: privRow, error: privErr } = await db
    .from("profiles")
    .select("profile_privacy")
    .eq("id", p.id)
    .maybeSingle();
  if (!privErr && privRow) {
    const stored = (privRow as { profile_privacy?: Record<string, boolean> | null }).profile_privacy;
    if (stored && typeof stored === "object") {
      privacy = { ...DEFAULT_PRIVACY, ...stored };
    }
  }
  // privErr here means the column doesn't exist yet — DEFAULT_PRIVACY stays.

  // ── Member tenure ──────────────────────────────────────────────────────────
  const joinedAt   = new Date(p.created_at);
  const daysMember = Math.floor((Date.now() - joinedAt.getTime()) / 86_400_000);

  // ── Order stats (via RPC) ──────────────────────────────────────────────────
  let totalOrders = 0, completedOrders = 0, totalSpent = 0;
  let lastOrderAt: string | null = null;

  const { data: statRows } = await db.rpc("customer_order_stats");
  const stat = ((statRows ?? []) as Array<{
    user_id: string; orders_count: number; completed_count: number;
    total_spent: number; last_order_at: string | null;
  }>).find((r) => r.user_id === p.id);

  if (stat) {
    totalOrders    = Number(stat.orders_count    ?? 0);
    completedOrders = Number(stat.completed_count ?? 0);
    totalSpent      = Number(stat.total_spent      ?? 0);
    lastOrderAt     = stat.last_order_at ?? null;
  }

  // ── Loyalty level ──────────────────────────────────────────────────────────
  const levelDef      = computeCustomerLevel(completedOrders, thresholds);
  const nextLevelDef  = nextCustomerLevel(levelDef.key);
  const progressPct   = Math.round(levelProgress(completedOrders, thresholds) * 100);
  const nextThreshold = nextLevelDef ? thresholdFor(nextLevelDef.key, thresholds) : null;
  const curThreshold  = thresholdFor(levelDef.key, thresholds);

  // ── Recent purchases (no IDs exposed) ────────────────────────────────────
  let recentPurchases: Array<{ product_name: string; purchased_at: string }> = [];
  if (privacy.show_recent_purchases) {
    const { data: purchaseRows } = await db
      .from("orders")
      .select("product_name, created_at")
      .eq("user_id", p.id)
      .eq("status", "Completed")
      .order("created_at", { ascending: false })
      .limit(5);

    recentPurchases = ((purchaseRows ?? []) as Array<{
      product_name: string | null; created_at: string;
    }>)
      .filter((r) => r.product_name)
      .map((r) => ({ product_name: r.product_name!, purchased_at: r.created_at }));
  }

  // ── Reviews ────────────────────────────────────────────────────────────────
  let totalReviews = 0;
  let avgRating: number | null = null;
  let latestReviews: Array<{
    id: number; rating: number; comment: string;
    created_at: string; product_name: string | null;
  }> = [];

  if (privacy.show_reviews) {
    const { count: revCount } = await db
      .from("product_reviews")
      .select("id", { count: "exact", head: true })
      .eq("user_id", p.id);
    totalReviews = Number(revCount ?? 0);

    const { data: reviews } = await db
      .from("product_reviews")
      .select("id, rating, comment, created_at, products ( id, name )")
      .eq("user_id", p.id)
      .order("created_at", { ascending: false })
      .limit(5);

    if (reviews && reviews.length > 0) {
      const typed = reviews as Array<{
        id: number; rating: number; comment: string; created_at: string;
        products: { id: number; name: string } | Array<{ id: number; name: string }> | null;
      }>;
      avgRating = Math.round(
        (typed.reduce((s, r) => s + r.rating, 0) / typed.length) * 10
      ) / 10;
      latestReviews = typed.map((r) => {
        const prod = Array.isArray(r.products) ? r.products[0] : r.products;
        return {
          id:           r.id,
          rating:       r.rating,
          comment:      r.comment,
          created_at:   r.created_at,
          product_name: prod?.name ?? null,
        };
      });
    }
  }

  // ── Frame + admin badges ───────────────────────────────────────────────────
  const [activeFrame, dbBadges] = await Promise.all([
    resolveUserFrame(db, p.id, {
      role:          normalizedRole,
      vip_tier:      p.vip_tier ?? null,
      loyalty_level: levelDef.key ?? null,
    }),
    getUserBadges(db, p.id),
  ]);

  // ── Milestone badges ───────────────────────────────────────────────────────
  const badges: Array<{ key: string; label: string; emoji: string; color: string }> = [];
  if (completedOrders >= 1)   badges.push({ key: "first_order", label: "First Order",    emoji: "📦", color: "#10b981" });
  if (completedOrders >= 5)   badges.push({ key: "regular",     label: "Regular Buyer",  emoji: "🛒", color: "#3b82f6" });
  if (completedOrders >= 15)  badges.push({ key: "loyal",       label: "Loyal Customer", emoji: "❤️", color: "#ec4899" });
  if (completedOrders >= 30)  badges.push({ key: "veteran",     label: "Veteran",        emoji: "🏆", color: "#f59e0b" });
  if (completedOrders >= 60)  badges.push({ key: "champion",    label: "Champion",       emoji: "💎", color: "#60a5fa" });
  if (completedOrders >= 100) badges.push({ key: "legend",      label: "Legend",         emoji: "👑", color: "#a855f7" });
  if (totalReviews >= 1)      badges.push({ key: "reviewer",    label: "Reviewer",       emoji: "⭐", color: "#f59e0b" });
  if (totalReviews >= 10)     badges.push({ key: "critic",      label: "Top Reviewer",   emoji: "📝", color: "#8b5cf6" });
  if (p.verified)              badges.push({ key: "verified",    label: "Verified",       emoji: "✔️", color: "#0d9488" });

  return NextResponse.json({
    success: true,
    data: {
      username:    p.username,
      full_name:   p.full_name,
      role:        normalizedRole,
      vip_tier:    p.vip_tier,
      verified:    p.verified ?? false,
      joined_at:   p.created_at,
      days_member: daysMember,

      level: {
        key:   levelDef.key,
        label: levelDef.label,
        emoji: levelDef.emoji,
        color: levelDef.color,
        completed_orders: completedOrders,
        current_threshold: curThreshold,
      },
      next_level: nextLevelDef ? {
        key:   nextLevelDef.key,
        label: nextLevelDef.label,
        emoji: nextLevelDef.emoji,
        color: nextLevelDef.color,
        threshold: nextThreshold ?? nextLevelDef.minCompletedOrders,
      } : null,
      level_progress_pct: nextLevelDef ? progressPct : 100,

      stats: {
        // Respect privacy — send null when hidden so the client can gate UI
        total_orders:     privacy.show_orders_count     ? totalOrders     : null,
        completed_orders: privacy.show_orders_count     ? completedOrders : null,
        total_spent:      privacy.show_total_spent       ? totalSpent      : null,
        total_reviews:    privacy.show_reviews           ? totalReviews    : null,
        avg_rating:       privacy.show_reviews           ? avgRating       : null,
        last_order_at:    privacy.show_orders_count     ? lastOrderAt     : null,
      },
      privacy,

      frame:              activeFrame,
      db_badges:          dbBadges,
      badges,
      recent_purchases:   recentPurchases,   // [] when hidden by privacy
      latest_reviews:     latestReviews,      // [] when hidden by privacy
    },
  });
}
