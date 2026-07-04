import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requireActiveUser, isStaff as isStaffRole, isAdminLevel as isAdminLevelFn } from "../../../../../lib/auth/requireAuthContext";
import { createNotification } from "../../../../../../lib/notifications/createNotification";
import { notifyAllStaff } from "../../../../../../lib/notifications/notifyStaff";

function serviceClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );
}

/* ─── GET /api/chat/rooms/[roomId]/messages ──────────────────────────────────
 * Returns the last 100 messages in a room, with sender profile info.
 * Staff can read any room. Users can only read their own room.
 * ─────────────────────────────────────────────────────────────────────────── */
export async function GET(
  req: Request,
  { params }: { params: Promise<{ roomId: string }> }
) {
  const { roomId } = await params;

  let ctx;
  try {
    ctx = await requireActiveUser(req);
  } catch (err) {
    if (err instanceof Response) return err;
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }

  const supabase = serviceClient();
  const isStaff  = isStaffRole(ctx);

  const isAdmin = isAdminLevelFn(ctx);

  // Try to read the room with the new columns; fall back to base columns if the
  // close/status migration hasn't been applied yet (keeps core chat working).
  let room: any = null;
  const fullRoom = await supabase
    .from("chat_rooms")
    .select("id, user_id, status, closed_by, closed_by_name, closed_at, customer_cleared_at, order_ref, title")
    .eq("id", roomId)
    .maybeSingle();
  if (!fullRoom.error) {
    room = fullRoom.data;
  } else {
    const baseRoom = await supabase
      .from("chat_rooms")
      .select("id, user_id")
      .eq("id", roomId)
      .maybeSingle();
    room = baseRoom.data;
  }

  if (!room) {
    return NextResponse.json({ success: false, error: "Room not found" }, { status: 404 });
  }
  if (!isStaff && room.user_id !== ctx.userId) {
    return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });
  }

  // Order status + details for this room
  let orderStatus: string | null = null;
  let orderProductName: string | null = null;
  let orderProductImage: string | null = null;
  let orderPrice: number | string | null = null;
  let orderPaymentMethod: string | null = null;
  let orderCustomerName: string | null = null;
  let orderCreatedAt: string | null = null;
  // Extended order details (for the enriched admin order panel — mirrors
  // /api/orders/[orderRef] so staff see the same info the customer sees).
  let orderPaymentProofUrl: string | null = null;
  let orderPaymentAccount: Record<string, unknown> | null = null;
  let orderUsdtAmount: number | null = null;
  let orderUsdtRate: number | null = null;
  let orderUsdtFeePct: number | null = null;
  let orderCustomerPhone: string | null = null;
  let orderHandledByName: string | null = null;
  let orderHandledAt: string | null = null;
  if (room.order_ref) {
    // Use select("*") + defensive mapping so a not-yet-migrated column never
    // makes PostgREST error out and blank the whole order panel.
    const { data: ord } = await supabase
      .from("orders")
      .select("*")
      .eq("order_ref", room.order_ref)
      .limit(1)
      .maybeSingle();
    const o = (ord ?? {}) as Record<string, unknown>;
    orderStatus          = (o.status         as string) ?? null;
    orderProductName     = (o.product_name   as string) ?? null;
    orderProductImage    = (o.product_image  as string) ?? null;
    orderPrice           = (o.price          as number | string) ?? null;
    orderPaymentMethod   = (o.payment_method as string) ?? null;
    orderCustomerName    = (o.customer_name  as string) ?? null;
    orderCreatedAt       = (o.created_at     as string) ?? null;
    orderPaymentProofUrl = (o.payment_proof_url as string) ?? null;
    orderPaymentAccount  = (o.payment_account_snapshot as Record<string, unknown> | null) ?? null;
    orderUsdtAmount      = (o.usdt_amount    as number | null) ?? null;
    orderUsdtRate        = (o.usdt_rate      as number | null) ?? null;
    orderUsdtFeePct      = (o.usdt_fee_pct   as number | null) ?? null;
    orderCustomerPhone   = (o.customer_phone as string) ?? null;
    orderHandledByName   = (o.handled_by_name as string) ?? null;
    orderHandledAt       = (o.handled_at     as string) ?? null;
  }

  // Grace / clear logic. On close we stamp customer_cleared_at = closed_at + 60s.
  //   • before that moment → chat still shown, with a "closing" banner
  //   • after that moment  → chat disappears (cleared) for everyone but admins
  const isClosed = room.status === "closed";
  const clearAt  = (room.customer_cleared_at as string | null) ?? null;
  const cleared  = !!clearAt && Date.now() >= new Date(clearAt).getTime();
  const inGrace  = isClosed && !!clearAt && !cleared;

  // Role of whoever closed the chat (for the banner text)
  let closedByRole: string | null = null;
  if (isClosed && room.closed_by) {
    const { data: closer } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", room.closed_by)
      .maybeSingle();
    closedByRole = (closer?.role as string) ?? null;
  }

  // Only the actual customer loses the history once the grace period ends.
  // Staff (admin/moderator/helper) always see the full message history; for
  // moderators/helpers the conversation instead disappears from their list.
  let mq = supabase
    .from("chat_messages")
    .select("*")
    .eq("room_id", roomId)
    .order("created_at", { ascending: true })
    .limit(100);
  if (!isStaff && cleared && clearAt) {
    mq = mq.gt("created_at", clearAt);
  }
  const { data: messages, error } = await mq;

  if (error) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }

  const msgList = messages ?? [];

  // Fetch sender profiles separately (no FK relationship chat_messages → profiles)
  const senderIds = Array.from(new Set(msgList.map((m: any) => m.sender_id).filter(Boolean)));
  const profMap = new Map<string, { full_name: string; role: string }>();
  if (senderIds.length > 0) {
    const { data: profs } = await supabase
      .from("profiles")
      .select("id, full_name, role")
      .in("id", senderIds);
    (profs ?? []).forEach((p: any) =>
      profMap.set(p.id, { full_name: p.full_name, role: p.role })
    );
  }

  const data = msgList.map((m: any) => {
    const isSystem = !!m.is_system || !m.sender_id;
    const prof = m.sender_id ? profMap.get(m.sender_id) : null;
    return {
      id:         m.id,
      senderId:   m.sender_id,
      senderName: isSystem ? "النظام" : (prof?.full_name ?? "مستخدم"),
      senderRole: isSystem ? null : (prof?.role ?? null),
      body:       m.body,
      imageUrl:   m.image_url ?? null,
      isSystem,
      createdAt:  m.created_at,
      isOwn:      !isSystem && m.sender_id === ctx.userId,
    };
  });

  // Room meta differs by viewer:
  //   • admin       → real closed state (can reopen), full record kept
  //   • others      → "closing" banner during the grace minute, then fresh chat
  const orderInfo = {
    orderRef:         (room.order_ref as string) ?? null,
    orderStatus,
    title:            (room.title as string) ?? null,
    productName:      orderProductName,
    productImage:     orderProductImage,
    price:            orderPrice,
    paymentMethod:    orderPaymentMethod,
    customerName:     orderCustomerName,
    orderCreatedAt,
    // Extended order details for the enriched admin order panel
    paymentProofUrl:  orderPaymentProofUrl,
    paymentAccount:   orderPaymentAccount,
    usdtAmount:       orderUsdtAmount,
    usdtRate:         orderUsdtRate,
    usdtFeePct:       orderUsdtFeePct,
    customerPhone:    orderCustomerPhone,
    handledByName:    orderHandledByName,
    handledAt:        orderHandledAt,
  };

  let roomMeta;
  if (isAdmin) {
    roomMeta = {
      status:       (room.status as string) ?? "open",
      closing:      false,
      closedByName: (room.closed_by_name as string) ?? null,
      closedByRole,
      closedAt:     (room.closed_at as string) ?? null,
      clearAt:      null as string | null,
      ...orderInfo,
    };
  } else if (inGrace) {
    roomMeta = {
      status:       "closing",
      closing:      true,
      closedByName: (room.closed_by_name as string) ?? null,
      closedByRole,
      closedAt:     (room.closed_at as string) ?? null,
      clearAt,
      ...orderInfo,
    };
  } else {
    roomMeta = { status: "open", closing: false, closedByName: null, closedByRole: null, closedAt: null, clearAt: null as string | null, ...orderInfo };
  }

  return NextResponse.json({ success: true, data, room: roomMeta });
}

/* ─── POST /api/chat/rooms/[roomId]/messages ─────────────────────────────────
 * Send a message to a room.
 * Staff can send to any room. Users can only send to their own room.
 * ─────────────────────────────────────────────────────────────────────────── */
export async function POST(
  req: Request,
  { params }: { params: Promise<{ roomId: string }> }
) {
  const { roomId } = await params;

  let ctx;
  try {
    ctx = await requireActiveUser(req);
  } catch (err) {
    if (err instanceof Response) return err;
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }

  const supabase = serviceClient();
  const isStaff  = isStaffRole(ctx);

  // Terminal order statuses — customers cannot send to a completed/cancelled order
  const TERMINAL_ORDER_STATUSES = ["Completed", "Cancelled", "Rejected"];

  // For customers: verify ownership, check room/order status, read pending-clear time.
  let custClearedAt: string | null = null;
  if (!isStaff) {
    // Fetch room with status + order_ref so we can enforce send permissions
    let r = await supabase
      .from("chat_rooms")
      .select("id, status, order_ref, customer_cleared_at")
      .eq("id", roomId)
      .eq("user_id", ctx.userId)
      .maybeSingle();
    if (r.error) {
      // customer_cleared_at / status column missing (pre-migration) — fall back
      r = await supabase
        .from("chat_rooms")
        .select("id")
        .eq("id", roomId)
        .eq("user_id", ctx.userId)
        .maybeSingle();
    }
    if (!r.data) {
      return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });
    }

    const roomData = r.data as any;
    custClearedAt = (roomData.customer_cleared_at as string | null) ?? null;

    // Block customers from sending when the chat has been closed by staff
    if (roomData.status === "closed") {
      return NextResponse.json(
        { success: false, error: "تم إغلاق هذه المحادثة." },
        { status: 403 }
      );
    }

    // Block customers when the linked order is in a terminal state
    if (roomData.order_ref) {
      const { data: orderCheck } = await supabase
        .from("orders")
        .select("status")
        .eq("order_ref", roomData.order_ref)
        .limit(1)
        .maybeSingle();
      if (orderCheck && TERMINAL_ORDER_STATUSES.includes(orderCheck.status as string)) {
        return NextResponse.json(
          { success: false, error: "تم إغلاق هذه المحادثة." },
          { status: 403 }
        );
      }
    }
  }

  let raw: { body?: string; imageUrl?: string };
  try {
    raw = await req.json();
  } catch {
    return NextResponse.json({ success: false, error: "Invalid JSON" }, { status: 400 });
  }

  const imageUrl = typeof raw.imageUrl === "string" && raw.imageUrl.trim() ? raw.imageUrl.trim() : null;
  // Image-only messages get a small caption to satisfy the body NOT NULL check.
  const body = ((raw.body ?? "").trim()) || (imageUrl ? "📷 صورة" : "");

  if (!body && !imageUrl) {
    return NextResponse.json({ success: false, error: "Message is empty" }, { status: 400 });
  }
  if (body.length > 2000) {
    return NextResponse.json({ success: false, error: "Message too long" }, { status: 400 });
  }

  // Try to store the image; fall back without it if the column isn't migrated yet.
  let insertErr = (
    await supabase.from("chat_messages").insert({ room_id: roomId, sender_id: ctx.userId, body, image_url: imageUrl })
  ).error;
  if (insertErr && imageUrl) {
    insertErr = (
      await supabase.from("chat_messages").insert({ room_id: roomId, sender_id: ctx.userId, body })
    ).error;
  }

  if (insertErr) {
    return NextResponse.json({ success: false, error: insertErr.message }, { status: 500 });
  }

  // When a customer attaches a payment screenshot in an order chat:
  //   • If order was payment_rejected → restore to Awaiting Payment so admin controls reappear
  //   • Always post the auto-reply system message
  if (imageUrl && !isStaff) {
    const { data: rm } = await supabase
      .from("chat_rooms")
      .select("order_ref")
      .eq("id", roomId)
      .maybeSingle();
    if (rm?.order_ref) {
      // Check if order needs to be cycled back to review
      const { data: ordCheck } = await supabase
        .from("orders")
        .select("status")
        .eq("order_ref", rm.order_ref)
        .limit(1)
        .maybeSingle();
      if ((ordCheck?.status as string) === "payment_rejected") {
        await supabase
          .from("orders")
          .update({ status: "Awaiting Payment" })
          .eq("order_ref", rm.order_ref);
      }
      await supabase.from("chat_messages").insert({
        room_id:   roomId,
        sender_id: null,
        is_system: true,
        body:      "✅ تم استلام لقطة الشاشة الجديدة. سيراجعها الأدمن قريباً — تابع الشات.",
      });
    }
  }

  // Bump room metadata. The sender just "read" everything.
  const now = new Date().toISOString();
  const roomPatch: Record<string, unknown> = {
    last_message_at:      now,
    last_sender_is_staff: isStaff,
  };
  if (isStaff) {
    roomPatch.staff_last_read_at = now;
  } else {
    // A customer reply re-opens the chat. If a close is still within its
    // 1-minute grace window, the reply cancels it (keep the full history).
    // If the grace already passed, keep customer_cleared_at so old messages
    // stay hidden and the customer just continues with a fresh thread.
    roomPatch.user_last_read_at = now;
    roomPatch.status = "open";
    roomPatch.closed_at = null;
    roomPatch.closed_by = null;
    roomPatch.closed_by_name = null;
    const graceStillActive =
      custClearedAt && Date.now() < new Date(custClearedAt).getTime();
    if (graceStillActive) {
      roomPatch.customer_cleared_at = null;
    }
  }

  const upd = await supabase.from("chat_rooms").update(roomPatch).eq("id", roomId);
  if (upd.error) {
    // New columns may not exist yet (migration pending) — at least bump the time
    await supabase.from("chat_rooms").update({ last_message_at: now }).eq("id", roomId);
  }

  // — Notifications (additive, never throws) ——————————————————————
  if (isStaff) {
    // Staff → customer notification. Order rooms deep-link to Order Details;
    // support rooms to the support chat.
    const { data: roomRow } = await supabase
      .from("chat_rooms")
      .select("user_id, order_ref")
      .eq("id", roomId)
      .maybeSingle();

    if (roomRow?.user_id) {
      const isOrderRoom = !!roomRow.order_ref;
      void createNotification({
        userId:  roomRow.user_id as string,
        type:    "new_message",
        title:   isOrderRoom ? "Order Update 💬" : "New Support Message 💬",
        message: isOrderRoom ? "Support replied about your order." : "Support team sent you a new message.",
        link:    isOrderRoom ? `/account/orders/${roomRow.order_ref}` : `/chat`,
      });
    }
  } else {
    // Customer → notify all staff
    void notifyAllStaff({
      type:          "new_message",
      title:         "رسالة جديدة من عميل 💬",
      message:       "أرسل أحد العملاء رسالة جديدة في الشات.",
      link:          `/admin/chat`,
      excludeUserId: ctx.userId,
    });
  }
  // ——————————————————————————————————————————————————————————————

  return NextResponse.json({ success: true });
}
