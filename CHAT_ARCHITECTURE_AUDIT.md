# Chat Architecture Audit

**Question:** are Order Chats and Support Chats separate systems, or do they share infrastructure — and is the global floating widget incorrectly showing order conversations?

**Verdict:** They are **one shared system**. Order chats and support/general chats live in the **same table, same messages, same APIs, same component**, distinguished only by an `order_ref` column. The global floating widget **does display order conversations**. *(This is an audit — no code was changed.)*

---

## 1. Current architecture (evidence)

### Tables
| Table | Purpose | Notes |
|---|---|---|
| `chat_rooms` | **Both** support AND order chats | Originally "one room per user" (`user_id UNIQUE`, `20260615_chat_system.sql:8-13`). `20260621_order_chats.sql` added `order_ref` + `title` and **dropped the unique constraint** (`:18`) so a user has "one general + one per order". `order_ref IS NULL` = support/general; `order_ref` set = order chat. |
| `chat_messages` | Messages for both | `20260621` added `is_system` and made `sender_id` nullable (system messages for order events). |
| `support_tickets` | Support **tickets** (separate) | `20260643_support_tickets.sql`. A *different* support system (the `/support` pages), not the chat widget. |
| `ticket_messages` | Ticket replies | Separate from `chat_messages`. |

**There is no dedicated `order_chats` table and no dedicated `support_chats` table.** Order vs support is a soft distinction via `chat_rooms.order_ref`.

### APIs (all shared between order + support)
- `GET /api/chat/rooms` — lists rooms. For a customer it returns **all** their rooms incl. `order_ref` rooms (`app/api/chat/rooms/route.ts` — filters only `user_id`, then processes `order_ref`, order statuses, auto-close of order rooms).
- `GET/POST /api/chat/rooms/[roomId]/messages`, `PATCH/DELETE /api/chat/rooms/[roomId]`, `GET /api/chat/unread`, `POST /api/chat/upload`.
- **Order-specific actions live under the same `/api/chat/rooms/[roomId]/` path:** `confirm-payment`, `reject-payment`, `deliver`, `cancel-order` (staff act on an order via its chat room) — more coupling.

### Components (all shared)
- `components/chat/LiveChat.tsx` — the **global floating widget**, mounted app-wide in `components/auth/AppProviders.tsx:15` (`<LiveChat />`). Renders `<ChatWorkspace variant="floating" />` (`LiveChat.tsx:66`).
- `components/chat/ChatWorkspace.tsx` — **one component for everything** (floating widget, `/chat` page, `/admin/chat`). Renders an order panel when `orderRef` is set (`:839 showOrderPanel`, `:982`, `:1070`, `:1519`) and a room sidebar when `rooms.length > 1` (`:830`).
- `app/chat/page.tsx` — full-page chat (`ChatWorkspace variant="page"`), opened by order success via `/chat?room=<id>` (`PaymentModal.tsx:260`, `checkout-client.tsx:117`).
- Order chat is created at checkout (`/api/checkout` inserts a `chat_rooms` row with `order_ref` + `title`).

### Entry points
- **Support chat:** floating button (global) → `ChatWorkspace(floating)`.
- **Order chat:** after checkout → `/chat?room=<orderRoomId>` (the full `/chat` page) — **not** in Order Details.
- **Account → Orders:** the account page only has a single global `"/chat"` link (`app/account/page.tsx:662,1006`). **There is no per-order chat inside Order Details.**

---

## 2. Incorrect coupling (the actual problems)

1. **Shared table, no real separation.** `chat_rooms` holds both kinds; the only discriminator is `order_ref` (NULL vs set). Order and support messages share `chat_messages`.

2. **The floating support widget displays order conversations.** ❌
   - `LiveChat` is global → `ChatWorkspace(floating)` → `GET /api/chat/rooms` returns **all** of the customer's rooms (general + every order room).
   - `ChatWorkspace` shows the room **sidebar when `rooms.length > 1`** (`:830`) and renders the **order panel** for `order_ref` rooms. So a customer with any order sees their order chats **listed and openable inside the bottom-right support widget** — exactly what must not happen.

3. **Order chat is in the wrong place.** It opens the global `/chat` page (mixed list), not `Account → Orders → Order Details → Chat`. Order Details has no chat panel.

4. **Order business logic lives under the chat API.** `confirm-payment` / `reject-payment` / `deliver` / `cancel-order` are `/api/chat/rooms/[roomId]/*` endpoints — order operations coupled to the chat room.

5. **Three overlapping "support" surfaces.** The general `chat_rooms` room (widget), the order `chat_rooms` rooms, and the separate `support_tickets` system all coexist, so "support" is fragmented.

**Answers to the required determinations:**
- *Do order chats and support chats share infrastructure?* → **Yes — table, messages, APIs, and component are all shared; `order_ref` is the only separator.**
- *Is the floating widget incorrectly displaying order conversations?* → **Yes — `/api/chat/rooms` returns order rooms and `ChatWorkspace(floating)` lists/opens them.**

---

## 3. Required changes (recommended; not yet implemented)

**Guiding principle:** the data already encodes the distinction (`order_ref`), so the lowest-risk fix is to **enforce scoping**, not to split tables.

### A. Scope the support widget to support-only (highest priority)
- `GET /api/chat/rooms` (or a new `?scope=support`) must, for the floating widget, return **only** rooms where `order_ref IS NULL` (the single general room).
- `ChatWorkspace(variant="floating")` must never receive/list `order_ref` rooms; hide the room sidebar and the order panel in the floating variant.
- `GET /api/chat/unread` must count **support** unread separately from order unread.

### B. Move order chat into Order Details
- `Account → Orders → <Order> → Chat`: render a chat bound to that order's room (`order_ref = <order>`), via a scoped endpoint (e.g. `?scope=order&orderRef=…` or `GET /api/orders/[ref]/chat`).
- Order success should deep-link to the order's chat **in Order Details**, not the global `/chat` page.

### C. Make the separation explicit (recommended, low cost)
- Add a `chat_rooms.room_type` discriminator (`'support' | 'order'`) and backfill: `room_type = CASE WHEN order_ref IS NULL THEN 'support' ELSE 'order' END`. Filtering by an explicit column is safer and clearer than relying on `order_ref IS NULL` everywhere. *(No data loss; additive.)*
- Optionally split the admin workspace into two tabs: **Order Chats** vs **Support Chats**.

### D. Out of scope but note
- The order-action endpoints (`confirm-payment`, etc.) can remain operating on order rooms; they already target `order_ref` rooms. The separate `support_tickets` system is unrelated to this split.

**What NOT to do:** a full table split (`order_chats` / `support_chats`) is unnecessary, higher-risk (data migration of historical rooms + messages, FK churn, RLS rewrite) and the `order_ref`/`room_type` discriminator achieves the same isolation.

---

## 4. Migration risk

| Change | Risk | Notes |
|---|---|---|
| Filter widget to `order_ref IS NULL` (A) | **Low** | No schema change; data already supports it. Main risk: a customer currently reaching an order chat via the widget must instead use Order Details (B) — ship B together. |
| `room_type` column + backfill (C) | **Low** | Additive, idempotent; `CASE` backfill from existing `order_ref`. Manual-apply migration (repo convention). |
| Move order chat to Order Details (B) | **Medium** | UI work + a scoped order-chat endpoint. Must guarantee existing order rooms remain reachable (no orphaned order conversations) and update the post-checkout deep-link. |
| Unread split (A) | **Low–Medium** | `/api/chat/unread` + the header/badge consumers must distinguish support vs order counts. |
| Full table split | **High** | Rejected — large data migration, RLS/policy rewrite, FK changes; no benefit over the discriminator. |

**Data-safety:** order rooms already carry `order_ref`; general rooms have `order_ref IS NULL` — so the partition is already present in production data. No message data needs to move. The `chat_rooms` RLS policies (`20260615`) are role-string based (`role in ('admin','moderator','helper')`) and would continue to work, but note they don't grant the Owner select on all rooms (pre-existing, unrelated to this split).

---

## 5. Summary
Order and support chats are **one coupled system** (`chat_rooms` + `chat_messages` + `/api/chat/*` + `ChatWorkspace`), and the **global floating widget shows order conversations** because the rooms API returns order rooms and the workspace lists them. The correct target — order chat inside Order Details, support chat in the floating widget, never mixed — is achievable with **scoping + an explicit `room_type` discriminator (low risk)** plus moving the order-chat UI into Order Details (medium risk), without a table split. **No code changed in this audit.**
