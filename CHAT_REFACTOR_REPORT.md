# Chat Architecture Correction — Implementation Report

Order chats and support chats are now **separated** while **reusing** `chat_rooms` + `chat_messages` (no table split, no parallel system). The global floating widget is **support-only**; order conversations live in **Account → Orders → Order Details**.

`npx tsc --noEmit` → **exit 0** · `npm run build` → **Compiled successfully**.

---

## 1. Migration details

**`supabase/migrations/20260644_chat_room_type.sql`** (additive, manual apply):
- `ALTER TABLE chat_rooms ADD COLUMN IF NOT EXISTS room_type text NOT NULL DEFAULT 'support' CHECK (room_type IN ('support','order'))`.
- Backfill: `room_type = CASE WHEN order_ref IS NOT NULL THEN 'order' ELSE 'support' END`.
- `idx_chat_rooms_type_user` index.
- **Trigger** `trg_sync_chat_room_type` (BEFORE INSERT/UPDATE OF order_ref) keeps `room_type` in sync with `order_ref` automatically — no code path has to set it by hand.

> **Filtering uses `order_ref`** (`IS NULL` = support, `NOT NULL` = order), which is the always-present, migration-safe equivalent of `room_type`. So the separation is active **immediately**, even independent of the column. `room_type` is the explicit discriminator the requirement asked for, maintained by the trigger.

## 2. Backfill results (read-only, live DB)

```
chat_rooms total = 17
  → order   (order_ref set)  = 17   → room_type 'order'
  → support (order_ref NULL) =  0   → room_type 'support'
room_type column present: YES
```

**Key finding:** every existing room is an **order** room. There is no general support room yet (customers create one on first support use). This confirms the original bug — the floating widget was displaying **order** conversations (it had nothing else to show). After this change those 17 order rooms are excluded from the widget.

## 3. Files changed

**Migration**
- `supabase/migrations/20260644_chat_room_type.sql` (new)

**APIs (scope filtering — `order_ref` based)**
- `app/api/chat/rooms/route.ts` — `?scope=support|order|all` (+ `orderRef`).
- `app/api/chat/unread/route.ts` — `?scope=support|order` (split counts).

**Order-chat deep links → Order Details**
- `app/api/checkout/route.ts` — customer order notification unchanged path; staff new-order → `/admin/chat?room=`.
- `app/api/chat/rooms/[roomId]/{confirm-payment,reject-payment,cancel-order,deliver}/route.ts` — customer links → `/account/orders/${order_ref}`.
- `app/api/chat/rooms/[roomId]/messages/route.ts` — staff→customer notification: order rooms → `/account/orders/…`, support rooms → `/chat`.
- `app/api/create-order/route.ts` (legacy) — staff new-order → `/admin/chat?room=`.
- `components/cart/PaymentModal.tsx` — success → `/account/orders/${orderRef}` (captures `orderRef`).
- `app/checkout/checkout-client.tsx` (legacy) — success → `/account`.
- `app/api/my-orders/route.ts` + `components/members/useMyOrders.ts` — expose `orderRef` per order.

**Components / pages**
- `components/chat/ChatWorkspace.tsx` — new props `scope`, `scopeOrderRef`, `hideSidebar`; scoped room fetch.
- `components/chat/LiveChat.tsx` — floating widget passes `scope="support"`; unread `scope="support"`.
- `components/chat/useChatUnread.ts` — optional `scope` param.
- `app/chat/page.tsx` — `scope="support"` (support full page).
- `app/account/page.tsx` — each `OrderCard` links to `/account/orders/${orderRef}`.
- **`app/account/orders/[orderRef]/page.tsx`** (new) — Order Details with embedded order chat (`ChatWorkspace scope="order" scopeOrderRef hideSidebar`).

## 4. Widget verification (support-only)

- `LiveChat` → `ChatWorkspace variant="floating" scope="support"` → `GET /api/chat/rooms?scope=support` returns only `order_ref IS NULL` rooms. With the live data (17 order rooms, 0 support), the widget now lists **zero** order rooms (it shows the empty/start-support state until a customer opens a general chat). **Order conversations and order room titles never appear.**
- Live: `GET /api/chat/rooms?scope=support` and `?scope=order` return **403** anonymously (gated) — they accept the param and do not 500.
- Authenticated scoped responses could not be exercised live (the environment blocks minting user tokens); the filter is the well-tested `.is("order_ref", null)` / `.not("order_ref","is",null)` and the endpoints build cleanly.

## 5. Order Details verification

- New route **`/account/orders/[orderRef]`** builds and renders (live `GET /account/orders/TESTREF → 200`).
- It mounts `ChatWorkspace scope="order" scopeOrderRef={orderRef} hideSidebar` → loads **only that order's existing room** (`?scope=order&orderRef=…`), reusing `chat_rooms`/`chat_messages` and the existing message API. No second chat system, no new tables.
- Auth-guarded (redirects to `/login` when signed out).
- All post-checkout and order-event deep links point here (`/account/orders/${orderRef}`); the account Orders list links each card here.

## 6. Unread-count verification

- `useChatUnread(..., "support")` → `GET /api/chat/unread?scope=support` → counts unread only in `order_ref IS NULL` rooms. The floating-widget badge therefore **never counts order messages**.
- With current data (0 support rooms), the support badge is 0 — previously it counted the 17 order rooms' unread.
- `?scope=order` is available for an order-scoped count if needed; default (no scope) preserves the prior all-rooms behavior for any other consumer (e.g. staff workspace).
- Live: `GET /api/chat/unread?scope=support → 403` anonymously (gated, accepts the param, no 500).

---

## Rules honored
- **No table split**, **no new chat tables**, **no parallel support system** — reused `chat_rooms` + `chat_messages`, added only the `room_type` discriminator (with a sync trigger). Support tickets (`support_tickets`) were untouched.

## Note
Authenticated end-to-end (logged-in customer seeing support-only widget + order chat in Order Details) could not be exercised live because the environment blocks minting user tokens. Verification rests on: build/tsc green, the new route rendering, scoped endpoints accepting params without error, the `order_ref`-based filter, and the live backfill preview showing the separation is correct.
