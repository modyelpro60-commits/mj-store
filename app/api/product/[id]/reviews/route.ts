import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireActiveUser } from "../../../../lib/auth/requireAuthContext";
import { loadLoyaltyThresholds } from "../../../../lib/loyalty/thresholds";
import { computeCustomerLevel } from "../../../../../lib/loyalty/levels";
import { resolveUserFrame, type FrameDef } from "../../../../../lib/frames/resolveFrame";

/* ── Config ──────────────────────────────────────────────────────────────── */
const MIN_REVIEW_LEN = 3;
const MAX_REVIEW_LEN = 2000;
const COMPLETED_STATUS = "Completed";

function svc(): SupabaseClient {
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

/* ── Shared author-identity shape returned to the client ─────────────────── */
type ReviewAuthor = {
  id: string;
  username: string | null;
  full_name: string | null;
  role: string;
  verified: boolean;
  vip_tier: string | null;
  level: { key: string; label: string; emoji: string; color: string } | null;
  frame: FrameDef | null;
};

type ReviewItem = {
  id: number;
  rating: number;
  review_text: string;
  verified_purchase: boolean;
  created_at: string;
  author: ReviewAuthor;
};

/* ── GET /api/product/[id]/reviews ───────────────────────────────────────────
   Public. Returns the product's reviews (newest first) plus an average/count
   summary. Each review carries the author's identity (avatar role, frame,
   loyalty level, VIP) so the client can render premium, identity-rich cards
   while reusing the existing frame / level / VIP resolvers.
   ─────────────────────────────────────────────────────────────────────────── */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const productId = Number(id);
  if (!Number.isFinite(productId)) {
    return NextResponse.json({ success: false, error: "Invalid product ID" }, { status: 400 });
  }

  const db = svc();

  // ── Reviews (resilient to the migration not yet being applied) ────────────
  // Prefer the V1 columns; if `verified_purchase` doesn't exist yet, fall back.
  let rows: Array<{
    id: number; rating: number; comment: string;
    created_at: string; user_id: string; verified_purchase?: boolean;
  }> = [];

  const full = await db
    .from("product_reviews")
    .select("id, rating, comment, created_at, user_id, verified_purchase")
    .eq("product_id", productId)
    .order("created_at", { ascending: false });

  if (!full.error) {
    rows = (full.data ?? []) as typeof rows;
  } else {
    const basic = await db
      .from("product_reviews")
      .select("id, rating, comment, created_at, user_id")
      .eq("product_id", productId)
      .order("created_at", { ascending: false });
    if (basic.error) {
      return NextResponse.json({ success: false, error: basic.error.message }, { status: 500 });
    }
    rows = (basic.data ?? []) as typeof rows;
  }

  // ── Summary ───────────────────────────────────────────────────────────────
  const count = rows.length;
  const average = count > 0
    ? Math.round((rows.reduce((s, r) => s + Number(r.rating || 0), 0) / count) * 10) / 10
    : 0;

  if (count === 0) {
    return NextResponse.json({ success: true, summary: { average: 0, count: 0 }, reviews: [] });
  }

  // ── Resolve identity for each distinct author ─────────────────────────────
  const authorIds = Array.from(new Set(rows.map((r) => r.user_id)));

  const [{ data: profilesData }, thresholds, { data: statRows }] = await Promise.all([
    db.from("profiles")
      .select("id, username, full_name, role, vip_tier, verified")
      .in("id", authorIds),
    loadLoyaltyThresholds(db),
    db.rpc("customer_order_stats"),
  ]);

  const profileMap = new Map(
    ((profilesData ?? []) as Array<{
      id: string; username: string | null; full_name: string | null;
      role: string | null; vip_tier: string | null; verified: boolean | null;
    }>).map((p) => [p.id, p])
  );

  const completedMap = new Map(
    ((statRows ?? []) as Array<{ user_id: string; completed_count: number }>)
      .map((s) => [s.user_id, Number(s.completed_count ?? 0)])
  );

  // Resolve frames once per distinct author (reuses the shared resolver).
  const frameEntries = await Promise.all(
    authorIds.map(async (uid): Promise<[string, FrameDef | null]> => {
      const prof = profileMap.get(uid);
      if (!prof) return [uid, null];
      const role = normalizeRole(prof.role);
      const completed = completedMap.get(uid) ?? 0;
      const levelKey = computeCustomerLevel(completed, thresholds).key;
      const frame = await resolveUserFrame(db, uid, {
        role,
        vip_tier: prof.vip_tier ?? null,
        loyalty_level: levelKey,
      });
      return [uid, frame];
    })
  );
  const frameMap = new Map(frameEntries);

  const reviews: ReviewItem[] = rows.map((r) => {
    const prof = profileMap.get(r.user_id);
    const role = normalizeRole(prof?.role ?? null);
    const completed = completedMap.get(r.user_id) ?? 0;
    const lvl = computeCustomerLevel(completed, thresholds);

    return {
      id: r.id,
      rating: r.rating,
      review_text: r.comment,
      verified_purchase: r.verified_purchase ?? true,
      created_at: r.created_at,
      author: {
        id: r.user_id,
        username: prof?.username ?? null,
        full_name: prof?.full_name ?? null,
        role,
        verified: prof?.verified ?? false,
        vip_tier: prof?.vip_tier ?? null,
        level: { key: lvl.key, label: lvl.label, emoji: lvl.emoji, color: lvl.color },
        frame: frameMap.get(r.user_id) ?? null,
      },
    };
  });

  return NextResponse.json({ success: true, summary: { average, count }, reviews });
}

/* ── POST /api/product/[id]/reviews ───────────────────────────────────────────
   Authenticated. Creates one review for the product.
   Server-side rules (all enforced here):
     • Must be signed in (no anonymous reviews)
     • Must have a COMPLETED order for this product
     • One review per customer per product
     • Rating 1–5 required
     • Review text required (see MIN_REVIEW_LEN / MAX_REVIEW_LEN)
   ─────────────────────────────────────────────────────────────────────────── */
export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const productId = Number(id);
  if (!Number.isFinite(productId)) {
    return NextResponse.json({ success: false, error: "Invalid product ID" }, { status: 400 });
  }

  let ctx: Awaited<ReturnType<typeof requireActiveUser>>;
  try {
    ctx = await requireActiveUser(req);
  } catch (err) {
    if (err instanceof Response) return err;
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }

  let body: { rating?: unknown; review_text?: unknown; comment?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ success: false, error: "Invalid JSON body" }, { status: 400 });
  }

  const rating = Number(body.rating);
  // Accept either `review_text` (V1) or legacy `comment` for resilience.
  const rawText = typeof body.review_text === "string"
    ? body.review_text
    : typeof body.comment === "string"
      ? body.comment
      : "";
  const reviewText = rawText.trim();

  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    return NextResponse.json({ success: false, error: "Rating must be between 1 and 5." }, { status: 400 });
  }
  if (reviewText.length < MIN_REVIEW_LEN) {
    return NextResponse.json(
      { success: false, error: `Review must be at least ${MIN_REVIEW_LEN} characters.` },
      { status: 400 }
    );
  }
  if (reviewText.length > MAX_REVIEW_LEN) {
    return NextResponse.json(
      { success: false, error: `Review must be ${MAX_REVIEW_LEN} characters or fewer.` },
      { status: 400 }
    );
  }

  const db = svc();

  // ── Rule: must have a COMPLETED order for this product ────────────────────
  const { data: order, error: orderErr } = await db
    .from("orders")
    .select("id")
    .eq("user_id", ctx.userId)
    .eq("product_id", productId)
    .eq("status", COMPLETED_STATUS)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (orderErr) {
    return NextResponse.json({ success: false, error: "Server error" }, { status: 500 });
  }
  if (!order) {
    return NextResponse.json(
      { success: false, error: "You can only review a product you have purchased and received." },
      { status: 403 }
    );
  }
  const orderId = (order as { id: number }).id;

  // ── Rule: one review per customer per product ─────────────────────────────
  const { data: existing } = await db
    .from("product_reviews")
    .select("id")
    .eq("user_id", ctx.userId)
    .eq("product_id", productId)
    .maybeSingle();

  if (existing) {
    return NextResponse.json(
      { success: false, error: "You have already reviewed this product." },
      { status: 409 }
    );
  }

  // ── Insert (resilient to the migration not yet being applied) ─────────────
  const fullInsert = await db.from("product_reviews").insert({
    product_id: productId,
    user_id: ctx.userId,
    rating,
    comment: reviewText,
    order_id: orderId,
    verified_purchase: true,
  });

  if (fullInsert.error) {
    // 23505 = unique violation (race on the one-per-product constraint)
    if (fullInsert.error.code === "23505") {
      return NextResponse.json(
        { success: false, error: "You have already reviewed this product." },
        { status: 409 }
      );
    }
    // 42703 = undefined column (V1 columns not migrated yet) → minimal insert
    if (fullInsert.error.code === "42703") {
      const basicInsert = await db.from("product_reviews").insert({
        product_id: productId,
        user_id: ctx.userId,
        rating,
        comment: reviewText,
      });
      if (basicInsert.error) {
        return NextResponse.json({ success: false, error: basicInsert.error.message }, { status: 500 });
      }
      return NextResponse.json({ success: true });
    }
    return NextResponse.json({ success: false, error: fullInsert.error.message }, { status: 500 });
  }

  return NextResponse.json({ success: true });
}
