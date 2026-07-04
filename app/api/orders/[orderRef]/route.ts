import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requireActiveUser } from "../../../lib/auth/requireAuthContext";

function serviceClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );
}

/* Resolve a "created"-like timestamp without assuming the exact column name
 * (mirrors get-orders / my-orders, which never hard-select created_at). */
function findCreatedLikeDate(row: Record<string, unknown>): string | null {
  const key = Object.keys(row).find((k) => {
    const l = k.toLowerCase();
    return l.includes("created") && (l.includes("at") || l.includes("date"));
  });
  if (!key) return null;
  const v = row[key];
  if (typeof v === "string") return v;
  if (typeof v === "number") return String(v);
  return null;
}

function str(v: unknown): string | null {
  if (v == null) return null;
  const s = String(v).trim();
  return s === "" ? null : s;
}

/* ─── GET /api/orders/[orderRef] ────────────────────────────────────────────
 * Returns the full order for the authenticated customer, keyed on order_ref —
 * the SAME identifier the order chat room is keyed on (chat_rooms.order_ref).
 *
 * IMPORTANT: uses select("*") + defensive mapping (like get-orders / my-orders).
 * Hard-selecting columns that may not exist (e.g. product_image, created_at)
 * makes PostgREST return an error + null data, which previously surfaced as a
 * false "Order not found" while the chat — a separate chat_rooms query — loaded
 * fine. Same order, two lookups, one referencing a phantom column.
 * ─────────────────────────────────────────────────────────────────────────── */
export async function GET(
  req: Request,
  { params }: { params: Promise<{ orderRef: string }> }
) {
  const { orderRef } = await params;

  let ctx;
  try {
    ctx = await requireActiveUser(req);
  } catch (err) {
    if (err instanceof Response) return err;
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }

  const supabase = serviceClient();

  // Primary: resolve by order_ref scoped to this user (the order chat room is
  // resolved the same way — order_ref + user_id — so both stay in sync).
  const { data: byUser } = await supabase
    .from("orders")
    .select("*")
    .eq("order_ref", orderRef)
    .eq("user_id", ctx.userId)
    .maybeSingle();

  let row = byUser as Record<string, unknown> | null;

  // Fallback: legacy orders stored before user_id existed — still keyed on the
  // same order_ref, matched by the customer's profile name.
  //
  // SECURITY: this fallback is scoped to rows with NO user_id (`is("user_id",
  // null)`). full_name is user-controlled, so without that scope a user could
  // rename themselves to a victim's name and read the victim's (owned) orders.
  // Restricting to orphaned rows means the name match can only ever surface
  // pre-migration orders that belong to nobody yet.
  if (!row) {
    const { data: profile } = await supabase
      .from("profiles")
      .select("full_name")
      .eq("id", ctx.userId)
      .maybeSingle();
    const customerName = (profile?.full_name as string | null)?.trim() ?? null;
    if (customerName) {
      const { data: byName } = await supabase
        .from("orders")
        .select("*")
        .eq("order_ref", orderRef)
        .eq("customer_name", customerName)
        .is("user_id", null)
        .maybeSingle();
      row = (byName as Record<string, unknown> | null) ?? null;
    }
  }

  if (!row) {
    return NextResponse.json({ success: false, error: "Order not found" }, { status: 404 });
  }

  // Enrich product image (optional — orders table has no image column).
  let productImage: string | null = null;
  const productId = row.product_id;
  if (productId != null) {
    const { data: product } = await supabase
      .from("products")
      .select("image")
      .eq("id", productId)
      .maybeSingle();
    productImage = str((product as Record<string, unknown> | null)?.image) ?? null;
  }

  return NextResponse.json({
    success: true,
    order: {
      orderRef:        str(row.order_ref) ?? orderRef,
      orderId:         row.id ?? null,
      productName:     str(row.product_name) ?? "",
      productId:       productId ?? null,
      productImage,
      status:          str(row.status) ?? "Pending",
      price:           (row.price as number | string | null) ?? null,
      paymentMethod:   str(row.payment_method),
      paymentProofUrl: str(row.payment_proof_url),
      paymentAccount:  (row.payment_account_snapshot as Record<string, unknown> | null) ?? null,
      usdtAmount:      (row.usdt_amount as number | null) ?? null,
      usdtRate:        (row.usdt_rate as number | null) ?? null,
      usdtFeePct:      (row.usdt_fee_pct as number | null) ?? null,
      customerName:    str(row.customer_name),
      customerPhone:   str(row.customer_phone),
      handledByName:   str(row.handled_by_name),
      handledAt:       str(row.handled_at),
      createdAt:       findCreatedLikeDate(row),
    },
  });
}
