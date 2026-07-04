import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requireActiveUser } from "../../lib/auth/requireAuthContext";
import { generateOrderRef } from "../../lib/orders/orderRef";
import { notifyAllStaff }    from "../../../lib/notifications/notifyStaff";
import {
  normalizePaymentMethodAccount,
  pickRotationAccount,
  type RotationMode,
} from "../../lib/payment/methods";

function toNum(v: unknown): number {
  const n = typeof v === "number" ? v : Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
}


/* ─── POST /api/checkout ─────────────────────────────────────────────────────
 * Turns the user's cart into orders with proof of payment already attached.
 * body: { method, payment_proof_url }
 *
 * Flow:
 *   1. Insert order rows (status "Awaiting Payment", proof URL stored)
 *   2. Clear cart
 *   3. Create chat room
 *   4. Post proof image as customer's first message
 *   5. Post 3 system messages
 *   6. Notify all staff
 * ─────────────────────────────────────────────────────────────────────────── */
export async function POST(req: Request) {
  let ctx;
  try {
    ctx = await requireActiveUser(req);
  } catch (err) {
    if (err instanceof Response) return err;
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }

  const raw = (await req.json().catch(() => ({}))) as {
    method?: string;
    payment_method_id?: string;
    method_account_id?: string;
    payment_proof_url?: string;
    usdt_amount?: number;
    usdt_rate?: number;
    usdt_fee_pct?: number;
    payment_account_id?: string;
  };

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );
  const now = new Date().toISOString();

  /* ── Resolve the selected payment method (fully dynamic, from DB) ── */
  const methodId = typeof raw.payment_method_id === "string" ? raw.payment_method_id.trim() : null;
  const methodSlug = typeof raw.method === "string" ? raw.method.trim().toLowerCase() : null;

  let pmQuery = supabase.from("payment_methods").select("*").eq("is_active", true).limit(1);
  pmQuery = methodId ? pmQuery.eq("id", methodId) : pmQuery.eq("slug", methodSlug ?? "");
  const { data: pmRow } = await pmQuery.maybeSingle();

  if (!pmRow) {
    return NextResponse.json({ success: false, error: "اختر طريقة دفع صالحة" }, { status: 400 });
  }

  const method = pmRow.slug as string;
  const requiresReceipt = pmRow.requires_receipt !== false;

  const paymentProofUrl =
    typeof raw.payment_proof_url === "string" && raw.payment_proof_url.trim()
      ? raw.payment_proof_url.trim()
      : null;

  // Proof is only mandatory when the method requires a receipt.
  if (requiresReceipt && !paymentProofUrl) {
    return NextResponse.json(
      { success: false, error: "يجب رفع صورة إثبات الدفع قبل إنشاء الطلب." },
      { status: 400 }
    );
  }

  // ── Resolve the wallet account (multi-wallet rotation) ──
  // Trust the account the customer was shown (method_account_id); fall back to a
  // fresh rotation pick, then to the method's own account_value (backward compat).
  const accountRefId = typeof raw.method_account_id === "string" ? raw.method_account_id.trim() : null;
  let chosenAccountId: string | null = null;
  let accountValue = pmRow.account_value as string | null;
  let accountLabel = pmRow.account_label as string | null;
  let accountQr = pmRow.qr_image_url as string | null;

  const { data: accRows } = await supabase
    .from("payment_method_accounts")
    .select("*")
    .eq("method_id", pmRow.id);
  const accounts = (accRows ?? []).map(normalizePaymentMethodAccount);
  if (accounts.length > 0) {
    let acc = accountRefId ? accounts.find((a) => a.id === accountRefId && a.is_active) ?? null : null;
    if (!acc) acc = pickRotationAccount(accounts, (pmRow.rotation_mode as RotationMode) ?? "manual", pmRow.active_account_id ?? null);
    if (acc) {
      chosenAccountId = acc.id;
      accountValue = acc.account_value;
      accountLabel = acc.label;
      accountQr = acc.qr_image_url;
    }
  }

  const methodSnapshot: Record<string, unknown> = {
    id:            pmRow.id,
    slug:          pmRow.slug,
    name:          pmRow.name,
    type:          pmRow.type,
    account_id:    chosenAccountId,
    account_label: accountLabel,
    account_value: accountValue,
    account_qr:    accountQr,
    theme_color:   pmRow.theme_color,
  };

  /* ── Account snapshot now comes from the dynamic payment_methods row ── */
  // Legacy payment_accounts round-robin is no longer used; each method carries
  // its own account value. payment_account_id is kept null for backward-compat.
  const resolvedAccountId: string | null = null;
  const accountSnapshot: Record<string, unknown> | null = methodSnapshot;

  /* ── 1. Customer name from profile ── */
  const { data: profile } = await supabase
    .from("profiles")
    .select("full_name")
    .eq("id", ctx.userId)
    .maybeSingle();

  const customerName = ((profile?.full_name as string) ?? "").trim() || "عميل";

  /* ── 2. Read cart ── */
  const { data: cart, error: cartErr } = await supabase
    .from("cart_items")
    .select("product_id, quantity")
    .eq("user_id", ctx.userId);

  if (cartErr) {
    return NextResponse.json({ success: false, error: cartErr.message }, { status: 500 });
  }
  if (!cart || cart.length === 0) {
    return NextResponse.json({ success: false, error: "السلة فارغة" }, { status: 400 });
  }

  /* ── 3. Resolve products ── */
  const ids = cart.map((c) => c.product_id);
  const { data: products } = await supabase
    .from("products")
    .select("id, name, price")
    .in("id", ids);
  const pMap = new Map<number, { id: number; name: string; price: number }>();
  (products ?? []).forEach((p: any) => pMap.set(p.id, p));

  /* ── 4. Build order rows ── */
  const orderRef = generateOrderRef();

  // USDT pricing is owned by the canonical method (Phase 2). Prefer the method
  // row's value; fall back to the client-sent value until the method is backfilled.
  const methodUsdtRate =
    pmRow.usdt_rate_egp != null && pmRow.usdt_rate_egp !== "" ? Number(pmRow.usdt_rate_egp) : null;
  const methodUsdtFee =
    pmRow.usdt_fee_pct != null && pmRow.usdt_fee_pct !== "" ? Number(pmRow.usdt_fee_pct) : null;

  const rows = cart
    .map((c) => {
      const p = pMap.get(c.product_id);
      if (!p) return null;
      const qty  = Math.max(1, toNum(c.quantity));
      const unit = toNum(p.price);
      return {
        user_id:                  ctx.userId,
        customer_name:            customerName,
        product_id:               c.product_id,
        product_name:             qty > 1 ? `${p.name} ×${qty}` : p.name,
        price:                    unit * qty,
        status:                   "Awaiting Payment",
        payment_method:           method,
        order_ref:                orderRef,
        payment_proof_url:        paymentProofUrl,
        usdt_amount:              raw.usdt_amount  ?? null,
        usdt_rate:                methodUsdtRate ?? raw.usdt_rate    ?? null,
        usdt_fee_pct:             methodUsdtFee  ?? raw.usdt_fee_pct ?? null,
        payment_account_id:       resolvedAccountId,
        payment_account_snapshot: accountSnapshot,
        payment_method_id:        methodSnapshot.id,
      };
    })
    .filter(Boolean) as Array<Record<string, unknown>>;

  if (rows.length === 0) {
    return NextResponse.json({ success: false, error: "لا توجد منتجات صالحة في السلة" }, { status: 400 });
  }

  /* ── 5. Insert orders ── */
  // Resilient: drop payment_proof_url / order_ref if column doesn't exist yet.
  const { data: insertedOrders, error: insertErr } = await supabase
    .from("orders")
    .insert(rows)
    .select("id");

  if (insertErr) {
    // Fallback: drop new columns
    const fallback = rows.map(({ order_ref, payment_proof_url, payment_method_id, ...rest }) => rest);
    const { error: fallbackErr } = await supabase.from("orders").insert(fallback);
    if (fallbackErr) {
      return NextResponse.json({ success: false, error: fallbackErr.message }, { status: 500 });
    }
  }

  const firstOrderId = (insertedOrders?.[0] as any)?.id ?? null;

  /* ── Update account usage stats (non-blocking, fire-and-forget) ── */
  if (resolvedAccountId) {
    void (async () => {
      const { error: usageErr } = await supabase
        .rpc("increment_account_usage", { account_id: resolvedAccountId });
      if (usageErr) console.warn("[checkout] usage increment failed:", usageErr.message);
    })();
  }

  /* ── Track usage: method popularity + per-account stats ── */
  const orderTotal = rows.reduce((s, r) => s + toNum(r.price), 0);
  void (async () => {
    const { error: incErr } = await supabase
      .rpc("increment_payment_method_usage", { method_id: methodSnapshot.id });
    if (incErr) console.warn("[checkout] method usage increment failed:", incErr.message);
    if (chosenAccountId) {
      const { error: accErr } = await supabase
        .rpc("record_payment_account_usage", { account_id: chosenAccountId, amount: orderTotal });
      if (accErr) console.warn("[checkout] account usage record failed:", accErr.message);
    }
  })();

  /* ── 6. Clear cart ── */
  await supabase.from("cart_items").delete().eq("user_id", ctx.userId);

  /* ── 7. Create chat room + seed messages ── */
  const total = rows.reduce((s, r) => s + toNum(r.price), 0);
  const firstProductName = (pMap.values().next().value as any)?.name ?? "المنتج";

  let roomId: string | null = null;
  try {
    const { data: room, error: roomErr } = await supabase
      .from("chat_rooms")
      .insert({
        user_id:              ctx.userId,
        order_ref:            orderRef,
        title:                `طلب: ${firstProductName}`,
        status:               "open",
        last_message_at:      now,
        last_sender_is_staff: false,
        user_last_read_at:    now,
      })
      .select("id")
      .maybeSingle();

    if (roomErr || !room?.id) {
      console.warn("[checkout] chat room creation failed:", roomErr?.message);
    } else {
      roomId = room.id as string;

      /* 7a. Proof image — posted as customer's first message (only if uploaded) */
      if (paymentProofUrl) {
        await supabase.from("chat_messages").insert({
          room_id:   roomId,
          sender_id: ctx.userId,
          body:      "📸 صورة إثبات الدفع",
          image_url: paymentProofUrl,
        });
      }

      /* 7b. System messages */
      const systemMsgs = [
        `✅ تم إنشاء طلبك بنجاح!\n\nرقم الطلب: #${orderRef} — الإجمالي: ${total.toLocaleString()} EGP`,
        paymentProofUrl
          ? "📸 تم استلام صورة إثبات الدفع."
          : "🧾 تم تسجيل اختيار طريقة الدفع.",
        "⏳ سيراجع أحد المسؤولين عملية الدفع قريباً — يرجى الانتظار في هذه المحادثة.",
      ];
      for (const body of systemMsgs) {
        await supabase.from("chat_messages").insert({
          room_id:   roomId,
          sender_id: null,
          is_system: true,
          body,
        });
      }

      /* 7c. Bump room timestamp */
      await supabase
        .from("chat_rooms")
        .update({ last_message_at: now, last_sender_is_staff: true })
        .eq("id", roomId);
    }
  } catch (chatErr) {
    console.warn("[checkout] chat setup error:", chatErr);
  }

  /* ── 8. Notify staff ── */
  void notifyAllStaff({
    type:    "new_order",
    title:   "طلب جديد 🛒",
    message: `${customerName} طلب "${firstProductName}" — الإجمالي ${total.toLocaleString()} EGP.`,
    link:    roomId ? `/admin/chat?room=${roomId}` : "/admin/orders",
    excludeUserId: ctx.userId,
  });

  return NextResponse.json({ success: true, count: rows.length, orderRef, roomId });
}
