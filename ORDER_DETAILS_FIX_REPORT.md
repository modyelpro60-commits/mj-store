# ORDER DETAILS FIX REPORT

**Date:** 2026-06-26
**Project:** MJ Store
**Type Check:** ✅ `tsc --noEmit` — 0 errors
**Build:** ✅ `next build` — 90 pages, 0 errors

---

## 1. Root Cause of the "Order not found" Issue

The Order Details API (`app/api/orders/[orderRef]/route.ts`) used a **hard column SELECT**:

```ts
const SELECT_COLS =
  "order_ref, product_name, product_image, status, price, payment_method, created_at";
```

The `orders` table has **no `product_image` column** (product images live in the `products` table, keyed by `product_id`), and the created-timestamp column name is not guaranteed to be `created_at`.

In PostgREST/Supabase, selecting a column that does not exist returns an **error with `data = null`** — it does not simply omit the field. The route treated `null` data as "order does not exist" and returned **404 "Order not found"**.

Every other order read in the codebase avoids this by selecting `*` and mapping defensively:
- `app/api/my-orders/route.ts` → `select("*")` + `findCreatedLikeDate(row)`
- `app/api/get-orders/route.ts` → `select("*")` + `findCreatedLikeDate(row)`

The new endpoint broke that convention. **The order existed the entire time** — the lookup was just asking for a phantom column.

---

## 2. Why the Chat Still Loaded

The order and its chat are **two independent reads of two different tables**:

| Concern | Table | Query |
|---|---|---|
| Order details | `orders` | `order_ref + user_id` — *failed on phantom `product_image` column* |
| Order chat | `chat_rooms` | `order_ref + user_id` (via `/api/chat/rooms?scope=order&orderRef=…`) |

The chat room query (`app/api/chat/rooms/route.ts`) selects only real columns, so it succeeded and rendered the conversation. The order query errored on a non-existent column and reported "not found".

**Result:** same order, same `order_ref`, same `user_id` — but one query referenced a column that doesn't exist. That is why the banner said "Order not found" while the chat below it loaded normally. It was never a mismatch of *identifiers* — it was a malformed SELECT.

---

## 3. Verification That Both Resolve From the Same `order_ref`

Confirmed against `app/api/create-order/route.ts` — at order creation **both rows are written with the same two keys**:

```ts
// orders row
.insert({ user_id: userId, order_ref: orderRef, /* … */ })
// chat_rooms row
.insert({ user_id: userId, order_ref: orderRef, /* … */ })
```

Both lookups now resolve identically:

| | Order API (fixed) | Chat rooms API |
|---|---|---|
| Primary key | `order_ref` + `user_id` | `order_ref` + `user_id` |
| Legacy fallback | `order_ref` + `customer_name` | (n/a — uses `user_id`) |
| Identifier | `orderRef` from the URL | `orderRef` from the URL (`scopeOrderRef`) |

There are **no separate identifiers and no inconsistent routing** — the page passes the single `orderRef` URL param to both the order fetch and `ChatWorkspace scopeOrderRef`. The customer-name fallback is preserved only for legacy orders created before `user_id` existed, and it still keys on the same `order_ref`.

---

## 4. Fixes Applied

### Fix 1 — "Order not found" (root cause)
**`app/api/orders/[orderRef]/route.ts`** — replaced the hard column SELECT with `select("*")` + defensive mapping (matching `my-orders` / `get-orders`):
- `created_at` resolved via `findCreatedLikeDate(row)` (no assumed column name)
- `product_image` no longer selected from `orders`; the product image is enriched from the `products` table by `product_id` (selecting only the real `image` column)
- Returns the full order: product, status, price, payment method, payment proof, payment account, USDT details, delivery (`handled_by_name` / `handled_at`), contact phone, created date

### Fix 2 — "Customers" admin terminology in the customer UI
**`components/chat/ChatWorkspace.tsx`** — added an opt-in `asCustomer` prop:
```ts
const isStaff = !asCustomer && STAFF_ROLES.includes(role ?? "");
const isOwner = !asCustomer && role === "owner";
const isAdmin = !asCustomer && (role === "admin" || role === "owner");
```
When a staff/owner account views a **customer-facing** route, the chat now renders the pure customer experience — no "Customers" label, no admin deliver/confirm/cancel actions, no customer-level/VIP badges.

Applied `asCustomer` on the three customer surfaces:
- `app/account/orders/[orderRef]/page.tsx` (order chat)
- `app/chat/page.tsx` (support page)
- `components/chat/LiveChat.tsx` (floating support widget)

**Admin chat (`/admin/chat`) does not pass `asCustomer`** → staff tooling is completely unchanged.

### Fix 3 — Chat-first → Order-first layout
**`app/account/orders/[orderRef]/page.tsx`** — fully restructured. The order is now the page; the chat is its final section:

```
1 · Order Header        (ref, back nav)
2 · Product             (image, name, price)
3 · Order Status        (status badge + date)
4 · Timeline            (Order Progress — 5 steps from status)
5 · Payment Information (method, amount, paid-to, USDT)
6 · Payment Proof       (uploaded proof image, if present)
7 · Delivery Information(delivered-by / delivered-at, or awaiting)
8 · Order Notes         (contact phone / no-notes)
─────────────────────────────────────────────
9 · Order Conversation  (embedded chat — scope="order", hideSidebar, asCustomer)
```

The chat appears **only after** all order information. The order is no longer a section of the chat.

### Fix 4 — i18n
Added section labels to **all three locales** (`en`, `ar`, `fr`): `account.orderDetails`, `account.orderProduct`, `account.orderStatusLabel`, `account.orderProgress`, `account.paymentInformation`, `account.paymentProof`, `account.deliveryInformation`, `account.orderNotes`, `account.orderNotFound`, `account.amountLabel`, `account.paidToLabel`, `account.deliveredBy`, `account.deliveredAt`, `account.awaitingDelivery`, `account.contactPhone`, `account.noNotes`.

---

## 5. Files Changed

| File | Change |
|---|---|
| `app/api/orders/[orderRef]/route.ts` | `select("*")` + defensive mapping; product image enriched from `products`; returns full order (payment, proof, delivery, notes) |
| `components/chat/ChatWorkspace.tsx` | New `asCustomer` prop forces customer view (no "Customers", no admin actions) |
| `app/account/orders/[orderRef]/page.tsx` | Rewritten order-first: 8 order sections, then the conversation |
| `app/chat/page.tsx` | Pass `asCustomer` to the support workspace |
| `components/chat/LiveChat.tsx` | Pass `asCustomer` to the floating support widget |
| `lib/i18n/en.ts` / `ar.ts` / `fr.ts` | Added order-details section labels (3 locales in sync) |

**Unchanged:** `/admin/chat` and all admin chat tooling, payment logic, `create-order`, database schema, the chat realtime/messaging internals.

---

## 6. Verification With a Complete Purchase Flow

```
Browse product
  → Add to Cart → Cart → PaymentModal → Checkout
  → POST /api/create-order
        · inserts orders row     { user_id, order_ref, … }
        · inserts chat_rooms row { user_id, order_ref, … }
        · returns { orderId, roomId, orderRef }
  → checkout-client redirects to /account/orders/{orderRef}
  → Order Details page:
        GET /api/orders/{orderRef}      → 200 ✅ (was 404 before)
              resolves orders by order_ref + user_id
        renders: Product · Status · Timeline · Payment ·
                 Proof · Delivery · Notes
        then embeds ChatWorkspace(scope="order",
              scopeOrderRef={orderRef}, hideSidebar, asCustomer)
              → GET /api/chat/rooms?scope=order&orderRef={orderRef}
              → resolves chat_rooms by the SAME order_ref + user_id
```

Both reads now resolve the **same order object from the same `orderRef`** — the order banner and the chat are consistent.

### Build verification
```
npx tsc --noEmit   → 0 errors
npx next build      → ✅ Compiled successfully — 90 pages
                       /account/orders/[orderRef]  → ƒ Dynamic ✅
                       /api/orders/[orderRef]      → ƒ Dynamic ✅
```

### Scope confirmation
- Order chat is a **section of the order**, after all order details ✅
- "Customers" no longer shown on customer routes (order page, `/chat`, floating widget) ✅
- Floating widget still `scope="support"` — order conversations never appear there ✅
- Admin chat untouched; payment logic untouched ✅
