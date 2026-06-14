import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { computeCustomerLevel } from "../../../../lib/loyalty/levels";
import { loadLoyaltyThresholds } from "../../../lib/loyalty/thresholds";
import { resolveUserFrame, getUserBadges } from "../../../../lib/frames/resolveFrame";

function svc() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );
}

// Normalizes a raw DB role to a canonical display value for the public profile.
// "customer"/"member" guards are pre-migration safeguards; DB now stores "user".
function normalizeRole(r: string | null): string {
  if (!r) return "user";
  const v = r.trim().toLowerCase();
  if (v === "customer" || v === "member") return "user"; // pre-migration safeguard
  return v;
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

  // ── Resolve profile by username (case-insensitive) ────────────────────────
  const { data: profile, error: profErr } = await db
    .from("profiles")
    .select("id, full_name, username, role, vip_tier, verified, created_at")
    .ilike("username", username)
    .maybeSingle();

  if (profErr || !profile) {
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

  // ── Customer level (from completed orders via RPC) ────────────────────────
  let completedCount = 0;

  const { data: statRows } = await db.rpc("customer_order_stats");
  const stat = ((statRows ?? []) as Array<{ user_id: string; completed_count: number }>)
    .find((r) => r.user_id === p.id);
  if (stat) completedCount = Number(stat.completed_count ?? 0);

  const levelDef = computeCustomerLevel(completedCount, thresholds);

  // ── Public reviews (last 6, ordered by newest) ───────────────────────────
  const { data: reviews } = await db
    .from("product_reviews")
    .select(`
      id, rating, comment, created_at,
      products ( id, name )
    `)
    .eq("user_id", p.id)
    .order("created_at", { ascending: false })
    .limit(6);

  // ── Review aggregate stats ────────────────────────────────────────────────
  const { count: totalReviews } = await db
    .from("product_reviews")
    .select("id", { count: "exact", head: true })
    .eq("user_id", p.id);

  const avgRating =
    reviews && reviews.length > 0
      ? (reviews as Array<{ rating: number }>).reduce((s, r) => s + r.rating, 0) /
        reviews.length
      : null;

  // ── Frame + DB-badges (managed via Frame/Badge admin) ────────────────────
  const [activeFrame, dbBadges] = await Promise.all([
    resolveUserFrame(db, p.id, {
      role:          normalizedRole,
      vip_tier:      p.vip_tier ?? null,
      loyalty_level: levelDef.key ?? null,
    }),
    getUserBadges(db, p.id),
  ]);

  // ── Milestone badges (earned public badges, not CRM tags) ─────────────────
  const badges: Array<{ key: string; label: string; emoji: string; color: string }> = [];

  if (completedCount >= 1)  badges.push({ key: "first_order", label: "First Order",     emoji: "📦", color: "#10b981" });
  if (completedCount >= 5)  badges.push({ key: "regular",     label: "Regular Buyer",   emoji: "🛒", color: "#3b82f6" });
  if (completedCount >= 15) badges.push({ key: "loyal",       label: "Loyal Customer",  emoji: "❤️", color: "#ec4899" });
  if (completedCount >= 30) badges.push({ key: "veteran",     label: "Veteran",         emoji: "🏆", color: "#f59e0b" });
  if (completedCount >= 60) badges.push({ key: "champion",    label: "Champion",        emoji: "💎", color: "#60a5fa" });
  if (completedCount >= 100) badges.push({ key: "legend",     label: "Legend",          emoji: "👑", color: "#a855f7" });
  if ((totalReviews ?? 0) >= 1)  badges.push({ key: "reviewer",  label: "Reviewer",    emoji: "⭐", color: "#f59e0b" });
  if ((totalReviews ?? 0) >= 10) badges.push({ key: "critic",    label: "Top Reviewer", emoji: "📝", color: "#8b5cf6" });
  if (p.verified)                 badges.push({ key: "verified",  label: "Verified",    emoji: "✔️", color: "#0d9488" });

  return NextResponse.json({
    success: true,
    data: {
      // Public info only — NO email, NO orders detail, NO payments, NO tickets, NO CRM
      username:      p.username,
      full_name:     p.full_name,
      role:          normalizedRole,
      vip_tier:      p.vip_tier,
      verified:      p.verified ?? false,
      joined_at:     p.created_at,
      level: {
        key:   levelDef.key,
        label: levelDef.label,
        emoji: levelDef.emoji,
        color: levelDef.color,
      },
      stats: {
        total_reviews:    Number(totalReviews ?? 0),
        completed_orders: completedCount,
        avg_rating:       avgRating ? Math.round(avgRating * 10) / 10 : null,
      },
      frame:      activeFrame,
      db_badges:  dbBadges,
      badges,
      latest_reviews: (reviews ?? []).map((r) => {
        const rev = r as {
          id: number; rating: number; comment: string; created_at: string;
          products: { id: number; name: string } | Array<{ id: number; name: string }> | null;
        };
        const prod = Array.isArray(rev.products) ? rev.products[0] : rev.products;
        return {
          id: rev.id,
          rating: rev.rating,
          comment: rev.comment,
          created_at: rev.created_at,
          product_name: prod?.name ?? null,
        };
      }),
    },
  });
}
