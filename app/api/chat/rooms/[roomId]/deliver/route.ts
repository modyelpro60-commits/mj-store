import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requireRole } from "../../../../../lib/auth/requireAuthContext";
import { createNotification } from "../../../../../../lib/notifications/createNotification";
import { logActivity } from "../../../../../lib/logs/logActivity";

/* ─── POST /api/chat/rooms/[roomId]/deliver ──────────────────────────────────
 * Admin ONLY — mark the order as Completed (delivered), post system message,
 * notify customer, increment sales_count.
 * Supports multi-product orders (multiple rows with the same order_ref).
 * ─────────────────────────────────────────────────────────────────────────── */
export async function POST(
  req: Request,
  { params }: { params: Promise<{ roomId: string }> }
) {
  const { roomId } = await params;

  let ctx;
  try {
    ctx = await requireRole(req, ["admin"]);
  } catch (err) {
    if (err instanceof Response) return err;
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }

  const db = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );

  const { data: room } = await db
    .from("chat_rooms")
    .select("id, order_ref, user_id")
    .eq("id", roomId)
    .maybeSingle();

  if (!room) {
    return NextResponse.json({ success: false, error: "Room not found" }, { status: 404 });
  }
  if (!room.order_ref) {
    return NextResponse.json({ success: false, error: "هذه ليست محادثة طلب" }, { status: 400 });
  }

  const { data: prof } = await db
    .from("profiles")
    .select("full_name")
    .eq("id", ctx.userId)
    .maybeSingle();
  const staffName = (prof?.full_name as string) ?? "الإدارة";
  const now = new Date().toISOString();

  /* ── Find ALL order rows for this order_ref ── */
  const { data: orderRows } = await db
    .from("orders")
    .select("id, product_name, product_id, user_id, status")
    .eq("order_ref", room.order_ref as string);

  const orderRow   = orderRows?.[0] ?? null;
  const customerId = (orderRow?.user_id ?? room.user_id) as string | null;

  /* ── Update all rows to Completed ── */
  await db
    .from("orders")
    .update({
      status: "Completed",
      handled_by: ctx.userId,
      handled_by_name: staffName,
      handled_at: now,
    })
    .eq("order_ref", room.order_ref as string);

  /* ── Increment product sales_count for each product ── */
  for (const row of (orderRows ?? [])) {
    if (row.product_id && row.status !== "Completed") {
      const { data: product } = await db
        .from("products")
        .select("sales_count")
        .eq("id", row.product_id)
        .maybeSingle();
      if (product) {
        const currentSales = Number(product.sales_count) || 0;
        await db
          .from("products")
          .update({ sales_count: currentSales + 1 })
          .eq("id", row.product_id);
      }
    }
  }

  /* ── Build product list for the system message ── */
  const productNames = (orderRows ?? [])
    .map((r) => r.product_name as string | null)
    .filter(Boolean) as string[];

  let productLine: string;
  if (productNames.length === 0) {
    productLine = "المنتج: —";
  } else if (productNames.length === 1) {
    productLine = `المنتج: ${productNames[0]}`;
  } else {
    productLine = `المنتجات (${productNames.length}):\n${productNames.map((n) => `• ${n}`).join("\n")}`;
  }

  /* ── System message ── */
  await db.from("chat_messages").insert({
    room_id:   roomId,
    sender_id: null,
    is_system: true,
    body: [
      "🎉 تم تسليم الطلب بنجاح!",
      "",
      `رقم الطلب: #${orderRow?.id ?? room.order_ref}`,
      "",
      productLine,
      "",
      "إذا واجهتك أي مشكلة يمكنك الرد داخل هذه المحادثة.",
    ].join("\n"),
  });

  await db
    .from("chat_rooms")
    .update({ last_message_at: now, last_sender_is_staff: true })
    .eq("id", roomId);

  /* ── Notify customer ── */
  const firstProductName = productNames[0] ?? "طلبك";
  if (customerId) {
    void createNotification({
      userId:  customerId,
      type:    "order_delivered",
      title:   "تم تسليم طلبك 🎉",
      message:
        productNames.length > 1
          ? `تم تسليم طلبك (${productNames.length} منتجات) بنجاح. شكراً لثقتك بـ MJ Store!`
          : `تم تسليم طلب "${firstProductName}" بنجاح. شكراً لثقتك بـ MJ Store!`,
      link: `/account/orders/${room.order_ref}`,
    });
  }

  /* ── Audit log ── */
  void logActivity({
    actorId:     ctx.userId,
    actorRole:   ctx.role,
    actorName:   staffName,
    action:      "order.deliver",
    targetType:  "order",
    targetId:    orderRow?.id ?? room.order_ref,
    targetLabel: firstProductName,
  });

  return NextResponse.json({ success: true });
}
