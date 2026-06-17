import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requirePermission } from "../../../../lib/auth/requireAuthContext";
import { computeCustomerLevel } from "../../../../../lib/loyalty/levels";
import { loadLoyaltyThresholds } from "../../../../lib/loyalty/thresholds";
import { resolveUserFrame, getUserBadges } from "../../../../../lib/frames/resolveFrame";

const STAFF_ROLES = ["owner", "admin", "moderator", "helper"] as const;

function svc() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );
}

type RoleVal = (typeof STAFF_ROLES)[number] | string;

// Normalizes a raw DB role to a canonical display value.
// "customer"/"member" guards are pre-migration safeguards; DB now stores "user".
function normalizeRole(r: string | null): string {
  if (!r) return "user";
  const v = r.trim().toLowerCase();
  if (v === "customer" || v === "member") return "user"; // pre-migration safeguard
  return v;
}

/* ── Health-score algorithm (0-100) ─────────────────────────────────────────
   Weights intentionally simple so staff can understand the number.
   ─────────────────────────────────────────────────────────────────────────── */
function calcHealthScore(p: {
  status: string;
  orders_count: number;
  completed_count: number;
  total_spent: number;
  vip_tier: string | null;
  verified: boolean;
  open_tickets: number;
  last_order_at: string | null;
}): number {
  let score = 0;

  // Account standing (30 pts)
  if (p.status === "Active") score += 30;
  else if (p.status === "Suspended") score += 10;
  // Banned → 0 pts for standing

  // Order health (25 pts total)
  if (p.orders_count > 0) {
    score += 5; // has placed at least one order
    const rate = p.completed_count / p.orders_count;
    score += Math.round(rate * 15); // up to 15 pts for completion rate
    if (p.last_order_at) {
      const daysSince = (Date.now() - new Date(p.last_order_at).getTime()) / 86_400_000;
      if (daysSince < 30) score += 5; // recency bonus
    }
  }

  // Spend tier (15 pts)
  if (p.total_spent >= 1000) score += 15;
  else if (p.total_spent >= 300) score += 10;
  else if (p.total_spent >= 50)  score += 5;

  // VIP / verification (20 pts)
  if (p.vip_tier) score += 10;
  if (p.verified) score += 10;

  // Open tickets penalty (up to -10)
  score -= Math.min(10, p.open_tickets * 3);

  return Math.max(0, Math.min(100, score));
}

/* ── GET /api/admin/customers/[userId] ───────────────────────────────────── */
export async function GET(
  req: Request,
  { params }: { params: Promise<{ userId: string }> }
) {
  const { userId } = await params;

  try {
    await requirePermission(req, "view_users");
  } catch (err) {
    if (err instanceof Response) return err;
    return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });
  }

  try {
    const db = svc();
    const thresholds = await loadLoyaltyThresholds(db);

    // ── Profile ──────────────────────────────────────────────────────────
    const { data: profile, error: profErr } = await db
      .from("profiles")
      .select("id,email,full_name,username,role,status,vip_tier,verified,created_at")
      .eq("id", userId)
      .single();

    if (profErr || !profile) {
      return NextResponse.json({ success: false, error: "Customer not found" }, { status: 404 });
    }

    const typedProfile = profile as {
      id: string; email: string | null; full_name: string | null;
      username: string | null; role: string | null; status: string;
      vip_tier: string | null; verified: boolean | null; created_at: string;
    };
    const normalizedRole = normalizeRole(typedProfile.role);

    // ── Order stats (via RPC) ─────────────────────────────────────────────
    let ordersCount = 0, completedCount = 0, totalSpent = 0;
    let lastOrderAt: string | null = null;

    const { data: statRows } = await db.rpc("customer_order_stats");
    const userStat = (statRows ?? []).find(
      (r: { user_id: string }) => r.user_id === userId
    ) as { user_id: string; orders_count: number; completed_count: number; total_spent: number; last_order_at: string | null } | undefined;

    if (userStat) {
      ordersCount   = Number(userStat.orders_count   ?? 0);
      completedCount = Number(userStat.completed_count ?? 0);
      totalSpent     = Number(userStat.total_spent     ?? 0);
      lastOrderAt    = userStat.last_order_at ?? null;
    } else if (typedProfile.full_name) {
      // Fallback for name-keyed orders
      const { count } = await db
        .from("orders")
        .select("id", { count: "exact", head: true })
        .eq("customer_name", typedProfile.full_name);
      ordersCount = Number(count ?? 0);
    }

    const levelDef = computeCustomerLevel(completedCount, thresholds);

    // ── Recent orders (last 15) ───────────────────────────────────────────
    let recentOrders: unknown[] = [];
    if (typedProfile.full_name) {
      const { data: orders } = await db
        .from("orders")
        .select("id,product_name,price,status,created_at,payment_method")
        .eq("customer_name", typedProfile.full_name)
        .order("created_at", { ascending: false })
        .limit(15);
      recentOrders = orders ?? [];
    }
    // Also try user_id based
    const { data: ordersByUid } = await db
      .from("orders")
      .select("id,product_name,price,status,created_at,payment_method")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(15);

    // Merge and deduplicate by id
    const orderMap = new Map<number, unknown>();
    for (const o of [...recentOrders, ...(ordersByUid ?? [])]) {
      const ord = o as { id: number };
      orderMap.set(ord.id, o);
    }
    const mergedOrders = [...orderMap.values()].sort(
      (a, b) =>
        new Date((b as { created_at: string }).created_at).getTime() -
        new Date((a as { created_at: string }).created_at).getTime()
    ).slice(0, 15);

    // ── Support tickets (last 15) ─────────────────────────────────────────
    const { data: tickets } = await db
      .from("support_tickets")
      .select("id,ticket_ref,category,priority,status,subject,created_at,updated_at,resolved_at")
      .eq("user_id", userId)
      .order("updated_at", { ascending: false })
      .limit(15);

    const openTickets = (tickets ?? []).filter(
      (t: { status: string }) => !["resolved", "closed"].includes(t.status)
    ).length;

    // ── Chat: find room + recent messages ─────────────────────────────────
    const { data: chatRoom } = await db
      .from("chat_rooms")
      .select("id,created_at,last_message_at")
      .eq("user_id", userId)
      .maybeSingle();

    let chatMessages: unknown[] = [];
    let chatMsgCount = 0;
    if (chatRoom) {
      const rm = chatRoom as { id: string };
      const { data: msgs, count } = await db
        .from("chat_messages")
        .select("id,sender_id,body,created_at,is_system,is_own", { count: "estimated" })
        .eq("room_id", rm.id)
        .order("created_at", { ascending: false })
        .limit(20);
      chatMessages = (msgs ?? []).reverse();
      chatMsgCount = Number(count ?? 0);
    }

    // ── Reviews (total count + last 10) ───────────────────────────────────
    const { count: reviewsTotal } = await db
      .from("product_reviews")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId);

    const { data: reviews } = await db
      .from("product_reviews")
      .select(`id, rating, comment, created_at,
        products ( id, name )`)
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(10);

    // ── Internal notes (all) ──────────────────────────────────────────────
    const { data: notes } = await db
      .from("customer_notes")
      .select("id,body,created_at,staff_id")
      .eq("customer_id", userId)
      .order("created_at", { ascending: false });

    // Enrich notes with staff names
    const staffIds = Array.from(new Set(
      (notes ?? []).map((n: { staff_id: string }) => n.staff_id)
    ));
    let staffNameMap = new Map<string, string>();
    if (staffIds.length > 0) {
      const { data: staffProfs } = await db
        .from("profiles")
        .select("id,full_name")
        .in("id", staffIds);
      staffNameMap = new Map(
        (staffProfs ?? []).map((p: { id: string; full_name: string | null }) => [
          p.id,
          p.full_name ?? "Staff",
        ])
      );
    }
    const enrichedNotes = (notes ?? []).map((n: { id: number; body: string; created_at: string; staff_id: string }) => ({
      ...n,
      staffName: staffNameMap.get(n.staff_id) ?? "Staff",
    }));

    // ── Tags ──────────────────────────────────────────────────────────────
    const { data: tags } = await db
      .from("customer_tags")
      .select("id,tag,color,created_at")
      .eq("customer_id", userId)
      .order("created_at", { ascending: true });

    // ── Frame + DB badges ─────────────────────────────────────────────────
    const [activeFrame, dbBadges] = await Promise.all([
      resolveUserFrame(db, userId, {
        role:          normalizedRole,
        vip_tier:      typedProfile.vip_tier ?? null,
        loyalty_level: levelDef.key ?? null,
      }),
      getUserBadges(db, userId),
    ]);

    // ── Health score ──────────────────────────────────────────────────────
    const healthScore = calcHealthScore({
      status: typedProfile.status,
      orders_count: ordersCount,
      completed_count: completedCount,
      total_spent: totalSpent,
      vip_tier: typedProfile.vip_tier,
      verified: typedProfile.verified ?? false,
      open_tickets: openTickets,
      last_order_at: lastOrderAt,
    });

    // ── Activity Timeline (merged, newest first) ──────────────────────────
    type TEvent = {
      id: string;
      type: string;
      title: string;
      detail: string;
      timestamp: string;
      color: string;
    };

    const timeline: TEvent[] = [];

    for (const o of mergedOrders.slice(0, 8)) {
      const ord = o as { id: number; status: string; product_name: string; price: number; created_at: string };
      timeline.push({
        id: `order-${ord.id}`,
        type: "order",
        title: `Order #${ord.id} — ${ord.status}`,
        detail: `${ord.product_name ?? "Product"} · $${Number(ord.price ?? 0).toFixed(2)}`,
        timestamp: ord.created_at,
        color: ord.status === "Completed" ? "emerald" : ord.status === "Rejected" ? "red" : "amber",
      });
    }

    for (const t of (tickets ?? []).slice(0, 5)) {
      const tkt = t as { id: number; ticket_ref: string; subject: string; status: string; created_at: string };
      timeline.push({
        id: `ticket-${tkt.id}`,
        type: "ticket",
        title: `Ticket ${tkt.ticket_ref} — ${tkt.status}`,
        detail: tkt.subject,
        timestamp: tkt.created_at,
        color: tkt.status === "resolved" || tkt.status === "closed" ? "teal" : "violet",
      });
    }

    for (const r of (reviews ?? []).slice(0, 5)) {
      const rev = r as unknown as { id: number; rating: number; comment: string; created_at: string; products: { name: string } | null };
      timeline.push({
        id: `review-${rev.id}`,
        type: "review",
        title: `Review — ${rev.rating}⭐`,
        detail: `${(rev.products as { name?: string } | null)?.name ?? "Product"}: ${rev.comment.slice(0, 60)}…`,
        timestamp: rev.created_at,
        color: "amber",
      });
    }

    timeline.sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    );

    return NextResponse.json({
      success: true,
      data: {
        profile: {
          id: typedProfile.id,
          email: typedProfile.email,
          full_name: typedProfile.full_name,
          username: typedProfile.username,
          role: normalizedRole,
          status: typedProfile.status,
          vip_tier: typedProfile.vip_tier,
          verified: typedProfile.verified ?? false,
          created_at: typedProfile.created_at,
        },
        stats: {
          orders_count: ordersCount,
          completed_count: completedCount,
          total_spent: totalSpent,
          avg_order_value: completedCount > 0 ? totalSpent / completedCount : 0,
          last_order_at: lastOrderAt,
          level: levelDef.key,
          level_label: levelDef.label,
          level_emoji: levelDef.emoji,
          health_score: healthScore,
          open_tickets: openTickets,
          reviews_count: Number(reviewsTotal ?? 0),
        },
        orders: mergedOrders,
        tickets: tickets ?? [],
        chat: {
          room_id: (chatRoom as { id: string } | null)?.id ?? null,
          messages_count: chatMsgCount,
          last_message_at: (chatRoom as { last_message_at: string } | null)?.last_message_at ?? null,
          messages: chatMessages,
        },
        reviews: reviews ?? [],
        notes: enrichedNotes,
        tags: tags ?? [],
        timeline: timeline.slice(0, 25),
        frame:    activeFrame,
        badges:   dbBadges,
      },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
