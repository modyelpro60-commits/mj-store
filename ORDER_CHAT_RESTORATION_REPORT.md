# ORDER CHAT RESTORATION REPORT

**Date:** 2026-06-26  
**Project:** MJ Store  
**Build Status:** ✅ Passed (`next build` — 90 pages, 0 errors)  
**Type Check:** ✅ Passed (`tsc --noEmit` — 0 errors)

---

## 1. Root Cause

The last refactor converted `app/account/orders/[orderRef]/page.tsx` from an **Order Details page** into a **standalone chat page**. The page rendered a full `ChatWorkspace` with scope `"all"`, which loaded every conversation a user had — order chats mixed with support chats — in a sidebar list, Messenger-style.

This broke the product architecture in two compounding ways:

1. **Order chat was severed from the order.** The user arrived at a messaging UI with no product context, no order status, no price — just a conversation list.
2. **The chat scope was wrong.** `scope="all"` made support rooms visible inside the order URL, turning an order-detail page into an inbox.

The post-checkout flow (`checkout-client.tsx`) redirected to `/account` instead of `/account/orders/${orderRef}`, so customers never reached the Order Details page at all. That regression was fixed separately (see `POST_CHECKOUT_CHAT_REGRESSION_REPORT.md`).

---

## 2. Intended Architecture vs. What Was Found

| Dimension | Intended | Found (before fix) |
|---|---|---|
| **Order Chat location** | Inside Order Details page, bottom section | Standalone page — full-width inbox |
| **Order Details content** | Product info → Status → Timeline → Payment → Chat | Nothing — page was only a ChatWorkspace |
| **Chat scope on order page** | `scope="order"`, `scopeOrderRef=X`, `hideSidebar` | `scope="all"`, sidebar visible, all rooms mixed |
| **Support Chat location** | Floating widget (bottom-right, every page) + `/chat` page | Unchanged ✅ |
| **Floating widget scope** | `scope="support"` only, never shows order rooms | `scope="support"` ✅ — was already correct |
| **Post-checkout redirect** | → `/account/orders/${orderRef}` | → `/account` (wrong) |
| **i18n labels** | "Support Chat", "Order Conversation" | "My Chats & Orders", "My Chats" (messaging-app language) |

---

## 3. Architecture Violations Found

### Violation 1 — Order Details page had no order data
`app/account/orders/[orderRef]/page.tsx` contained zero commerce context. No product name, no product image, no status badge, no price, no payment method, no date. The order reference in the URL was used only to label the chat header — not to show the customer what they ordered.

### Violation 2 — Chat scope was "all" instead of "order"  
`ChatWorkspace` was rendered with `scope="all"` and no `scopeOrderRef`. This caused the component to load **every room the user had**, including support rooms, inside a URL that is supposed to show one order.

### Violation 3 — Sidebar was not suppressed  
Without `hideSidebar`, the room-selection sidebar was visible whenever the user had more than one conversation. A customer would see a list of conversations instead of a direct view of their order's chat.

### Violation 4 — No API endpoint for order details  
There was no customer-facing endpoint to fetch order details by `orderRef`. The page had no way to display product, status, or payment information even if the UI had been written to show it.

### Violation 5 — Messaging-hub language in i18n  
All three language files used terminology borrowed from messaging applications:
- `"chat.title"`: "My Chats & Orders" → should be "Support Chat"
- `"chat.subtitle"`: described the chat as an inbox for tracking orders
- `"account.chatsAndSupport"`: "Order Chats & Support" → should be "Support"
- `"chat.workspace.myChats"`: "My Chats" → should be "Support"
- `"chat.workspace.selectOrder"`: "Select an order chat" → should be "Select a conversation"

---

## 4. Files Modified

### NEW — `app/api/orders/[orderRef]/route.ts`
Customer-facing API endpoint. Returns order details for the authenticated user by `orderRef`.

- Auth: `requireActiveUser` (JWT, active account required)
- Lookup strategy: primary match by `user_id`; fallback match by `customer_name` for backward-compatibility with orders created before `user_id` was added to the orders table
- Returns: `orderRef`, `productName`, `productImage`, `status`, `price`, `paymentMethod`, `createdAt`
- 404 if order not found or does not belong to authenticated user

### REWRITTEN — `app/account/orders/[orderRef]/page.tsx`
Transformed from a standalone chat window into a proper Order Details page.

**Before:** Tiny header with order ref + full-screen `ChatWorkspace(scope="all")` with sidebar  
**After:** Full Order Details page:

```
┌─────────────────────────────────────────┐
│  ← Back   📦 Orders · #ABC12345         │
├─────────────────────────────────────────┤
│  ORDER SUMMARY CARD                     │
│  [Product image]  Product Name     ●    │
│                   #ABC12345    Processing│
│                                         │
│  💵 1,200 EGP  💳 Vodafone  📅 Jun 2026 │
├─────────────────────────────────────────┤
│  💬 Order Conversation                  │
│     Updates and communication for       │
│     this order                          │
│  ┌───────────────────────────────────┐  │
│  │  ChatWorkspace                    │  │
│  │  scope="order"                    │  │
│  │  scopeOrderRef={orderRef}         │  │
│  │  hideSidebar                      │  │
│  │  (560px, no sidebar)              │  │
│  └───────────────────────────────────┘  │
└─────────────────────────────────────────┘
```

Key properties:
- Fetches order from `/api/orders/${orderRef}` with auth header
- Loading skeleton while order loads; chat waits until order fetch completes
- Status badges with colour-coded pills (5 statuses: Awaiting Payment, Pending, Processing, Completed, Cancelled)
- `ChatWorkspace` props: `variant="page" scope="order" scopeOrderRef={orderRef} hideSidebar`
- Chat height: `min(560px, calc(100vh - 22rem))`, `minHeight: 380px`
- Auth guard: redirects to `/login` if unauthenticated
- RTL support, framer-motion fade-in, CommandBar

### MODIFIED — `lib/i18n/en.ts`

| Key | Before | After |
|---|---|---|
| `chat.title` | "My Chats & Orders" | "Support Chat" |
| `chat.subtitle` | "Track your orders and technical support — each order has its own chat" | "General questions, account help, and technical support" |
| `account.chatsAndSupport` | "Order Chats & Support" | "Support" |
| `account.orderConversation` | *(missing)* | "Order Conversation" |
| `account.orderConversationDesc` | *(missing)* | "Updates and communication for this order" |
| `chat.workspace.myChats` | "My Chats" | "Support" |
| `chat.workspace.selectOrder` | "Select an order chat" | "Select a conversation" |

### MODIFIED — `lib/i18n/ar.ts`

| Key | Before | After |
|---|---|---|
| `chat.title` | "محادثاتي وطلباتي" | "الدعم الفني" |
| `chat.subtitle` | "تابع حالة طلباتك والدعم الفني — كل طلب في محادثة لوحده" | "الأسئلة العامة ومشاكل الحساب والدعم التقني" |
| `account.chatsAndSupport` | "محادثات الطلبات والدعم" | "الدعم" |
| `account.orderConversation` | *(missing)* | "محادثة الطلب" |
| `account.orderConversationDesc` | *(missing)* | "التحديثات والتواصل المتعلق بهذا الطلب" |
| `chat.workspace.myChats` | "محادثاتي" | "الدعم" |
| `chat.workspace.selectOrder` | "اختر محادثة طلب" | "اختر محادثة" |

### MODIFIED — `lib/i18n/fr.ts`

| Key | Before | After |
|---|---|---|
| `chat.title` | "Mes chats et commandes" | "Support client" |
| `chat.subtitle` | "Suivez vos commandes et le support technique — chaque commande a son propre chat" | "Questions générales, aide au compte et support technique" |
| `account.chatsAndSupport` | "Chats de commande et support" | "Support" |
| `account.orderConversation` | *(missing)* | "Conversation de commande" |
| `account.orderConversationDesc` | *(missing)* | "Mises à jour et communication pour cette commande" |
| `chat.workspace.myChats` | "Mes chats" | "Support" |
| `chat.workspace.selectOrder` | "Sélectionnez un chat de commande" | "Sélectionnez une conversation" |

---

## 5. What Was Restored

### ✅ Order Details is a commerce page again
Customers see what they bought — product image, product name, order reference, status, price, payment method, order date — before the conversation. The chat is a bottom section of the order, not the whole page.

### ✅ Order Chat is scoped to exactly one order
`ChatWorkspace` receives `scope="order"` and `scopeOrderRef={orderRef}`. The component's internal filter (`order_ref IS NOT NULL AND order_ref = scopeOrderRef`) ensures only the room for this specific order is shown. Support rooms never appear on this page.

### ✅ Sidebar suppressed on Order Details
`hideSidebar` removes the room-selection panel. The customer arrives directly in their order's chat — no room list to navigate, no Messenger-style sidebar.

### ✅ Support Chat stays completely independent
- `/chat` page: `scope="support"` — unchanged
- `LiveChat` floating widget: `scope="support"` — unchanged
- Neither was touched. They continue to show only support rooms, never order rooms.

### ✅ Customer-facing customer journey restored
```
Browse → Add to Cart → Checkout → Order Created
  → redirect to /account/orders/${orderRef}
  → Order Details (product · status · price · payment)
  → Order Conversation (embedded, scoped, no sidebar)
```

### ✅ Language corrected across all three locales
Support Chat is named as a support channel. Order Conversation is described as being about the order. No messaging-app terminology remains in customer-facing strings.

---

## 6. What Was Left Unchanged

| File / System | Reason |
|---|---|
| `components/chat/ChatWorkspace.tsx` | Already correct — reused as-is with different props |
| `components/chat/LiveChat.tsx` | Already correct — `scope="support"`, independent |
| `app/chat/page.tsx` | Already correct — support chat page, kept as-is |
| `app/account/page.tsx` | Unchanged — "Chats & Support" nav label updates via i18n fix |
| All admin pages (`/admin/chat`, `/admin/support`, etc.) | Out of scope — not customer-facing |
| Payment logic | Not touched |
| Database schema | Not touched — `order_ref` discriminator and `room_type` column already existed |
| Supabase realtime subscriptions | Not touched |
| All other customer pages | Not touched |

---

## 7. TypeScript Import Note

The new API route at `app/api/orders/[orderRef]/route.ts` required the import path `"../../../lib/auth/requireAuthContext"` (3 levels up to reach `app/`, then into `lib/`). An initial 4-level path (`"../../../../lib/..."`) was caught by `tsc --noEmit` and corrected before the build.

---

## 8. Verification

```
npx tsc --noEmit    → 0 errors
npx next build      → ✅ Compiled successfully (24.6s)
                       90 pages generated
                       /account/orders/[orderRef]  → ƒ Dynamic ✅
                       /api/orders/[orderRef]      → ƒ Dynamic ✅
```
