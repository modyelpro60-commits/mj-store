# POST_CHECKOUT_CHAT_REGRESSION_REPORT

**Date:** 2026-06-26
**Auditor:** Claude (static trace — no code modified)
**Scope:** Post-checkout navigation to order chat after the Support/Order chat separation refactor

---

## Executive Summary

After the Support/Order chat separation refactor, the **legacy checkout flow** (`/checkout?product=…`) leaves customers on the account page with no order chat in sight. The button labelled "Open Chat" navigates to `/account`, not to `/account/orders/[orderRef]`. From there, any chat link a customer clicks leads to the **Support Chat** (`/chat`, `scope="support"`), which cannot display order rooms.

The **PaymentModal flow** (`/cart`) is correct: `goToChat()` already navigates to `/account/orders/${orderRef}`.

Additionally, the floating support widget's `mj_open_room` / `mj:open-room` mechanisms are now dead code — nothing in the codebase writes or dispatches them — but the listeners remain in `LiveChat.tsx`, silently doing nothing.

---

## Full Trace: Two Checkout Flows

### Flow A — PaymentModal (`/cart` → `/api/checkout`) ✅ CORRECT

```
User clicks "Pay Now" in cart
  → PaymentModal opens
  → User selects method, uploads proof (if required)
  → placeOrder() → POST /api/checkout
  → Response: { success, count, orderRef, roomId }
  → setPlacedOrderRef(d.orderRef)        ← orderRef captured in state
  → setStep("success")
  → useEffect([step]) fires → setTimeout(goToChat, 2600)
  → goToChat():
      target = /account/orders/${orderRef}   ← CORRECT
      reset() → onClose() → router.push(target)
  → /account/orders/[orderRef] page
  → <ChatWorkspace scope="order" scopeOrderRef={orderRef} hideSidebar />
  → GET /api/chat/rooms?scope=order&orderRef=…
  → Returns the order room (order_ref set, has system messages → passes lastMsg filter)
  → rooms.length === 1 → selectRoom(rooms[0].id)
  → Order chat displayed ✅
```

**`/api/checkout` return** (`app/api/checkout/route.ts`):
```ts
return NextResponse.json({ success: true, count: rows.length, orderRef, roomId });
//                                                             ^^^^^^^^ present ✅
```

---

### Flow B — Legacy checkout (`/checkout?product=…` → `/api/create-order`) ❌ BROKEN

```
User completes legacy checkout form
  → handleSubmit() → POST /api/create-order
  → Response: { success, orderId, roomId }   ← NO orderRef ❌
  → setOrderId(data.orderId)
  → setRoomId(data.roomId)
  → setSuccess(true)
  → SuccessScreen renders

  ── SuccessScreen (auto-redirect after 3 000 ms) ──
  → router.push("/account")              ← NOT order details ❌

  ── "Open Chat" button ──
  → onClick={() => router.push("/account")}  ← Same wrong destination ❌

  Customer lands on /account
  → No automatic chat routing
  → Sees "Chats & Support" link → clicks → /chat
  → <ChatWorkspace scope="support" />    ← SUPPORT chat only
  → GET /api/chat/rooms?scope=support    ← order_ref IS NULL filter
  → Order rooms (order_ref set) are excluded
  → Customer sees support chat with no order thread ❌
```

---

## Root Cause — Exact Lines

### Cause 1 (Primary): `create-order` does not return `orderRef`

**File:** `app/api/create-order/route.ts`, **line 225**

```ts
// CURRENT — orderRef generated internally but not returned
const orderRef = generateOrderRef();              // line 65 — generated
// ... used for DB inserts at lines 130 and 164 ...
return NextResponse.json({ success: true, orderId, roomId });  // ❌ orderRef missing
```

Because `orderRef` is absent from the response, `checkout-client.tsx` can never construct the URL `/account/orders/${orderRef}`.

---

### Cause 2 (Primary): `SuccessScreen` navigates to `/account` not to order details

**File:** `app/checkout/checkout-client.tsx`

**State shape** (lines 234–236) — `orderRef` state does not exist:
```ts
const [success,  setSuccess]  = useState(false);
const [orderId,  setOrderId]  = useState<number | null>(null);
const [roomId,   setRoomId]   = useState<string | null>(null);
// ← no orderRef state
```

**Response type** (line 404) — `orderRef` field absent:
```ts
const data = await res.json() as {
  success?: boolean; orderId?: number; roomId?: string; error?: string
  // ← no orderRef
};
```

**`SuccessScreen` auto-redirect** (lines 115–120):
```tsx
useEffect(() => {
  const t = setTimeout(() => {
    router.push("/account");   // ❌ should be /account/orders/${orderRef}
  }, 3000);
  return () => clearTimeout(t);
}, [roomId, router]);
```

**"Open Chat" button** (line 173):
```tsx
<motion.button onClick={() => router.push("/account")}>   {/* ❌ */}
  <MessageCircle className="h-4 w-4" />
  {translate("checkout.success.openChat")}
</motion.button>
```

The button label says "Open Chat" but the destination is the account page, which has no chat.

---

### Cause 3 (Secondary): `mj_open_room` / `mj:open-room` are dead code in `LiveChat`

**File:** `components/chat/LiveChat.tsx`, lines 39–63

```ts
// After a manual payment we open the chat on that specific order thread.
// Event → handles client-side navigation (LiveChat stays mounted).
// localStorage → handles a full page reload.
useEffect(() => {
  if (!loggedIn) return;
  const r = localStorage.getItem("mj_open_room");   // ← reads
  if (r) { setInitialRoomId(r); setOpen(true); }    // ← opens support widget
  window.addEventListener("mj:open-room", onOpenRoom);
}, [loggedIn]);
```

**Grep result for writers/dispatchers — zero results:**

| Pattern | Files that write/dispatch | Count |
|---|---|---|
| `localStorage.setItem.*mj_open_room` | none | 0 |
| `mj:open-room.*dispatchEvent` / `CustomEvent.*mj:open-room` | none | 0 |

The old checkout code that called `localStorage.setItem("mj_open_room", roomId)` was removed during the refactor. The mechanism was replaced by direct navigation to `/account/orders/${orderRef}` in `PaymentModal` — but was never replaced for `checkout-client.tsx`.

**Even if something DID write `mj_open_room`**, the widget is now `scope="support"`:
```tsx
<ChatWorkspace variant="floating" scope="support" ... initialRoomId={initialRoomId} />
```
`/api/chat/rooms?scope=support` filters to `order_ref IS NULL`. An order room (with `order_ref` set) is excluded. The auto-select `rooms.some((r) => r.id === initialRoomId)` would always return `false`. The order room could never appear in the widget regardless.

---

### Cause 4 (Tertiary): `ensureRoom()` fallback creates a support room on the order details page

**File:** `components/chat/ChatWorkspace.tsx`

```ts
const ensureRoom = useCallback(async (): Promise<string | null> => {
  const res = await fetch("/api/chat/rooms", { method: "POST", ... });
  // POST /api/chat/rooms always inserts order_ref: null  ← SUPPORT room
  return d.success ? d.roomId : null;
}, [accessToken, hdrs]);

async function send() {
  let roomId = activeRoomId;
  if (!roomId && !isStaff) {
    roomId = await ensureRoom();   // ← creates support room ❌
    if (roomId) setActiveRoomId(roomId);
  }
  ...
}
```

If a customer on `/account/orders/${orderRef}` tries to send a message before the order room auto-selects (race condition — rooms fetch in flight), `ensureRoom()` creates a SUPPORT room and routes the message there. The customer's message goes to the wrong room type.

---

## What Changed During the Refactor

| Before refactor | After refactor |
|---|---|
| `PaymentModal.goToChat()` wrote `localStorage.setItem("mj_open_room", roomId)` then navigated to `/account` | `goToChat()` navigates directly to `/account/orders/${orderRef}` ✅ |
| `checkout-client.tsx` likely wrote `mj_open_room` then navigated to `/account` | Writes removed, navigation to `/account` unchanged ❌ |
| Floating widget was `scope="all"` — order rooms visible | Floating widget is `scope="support"` — order rooms hidden |
| `/account/orders/[orderRef]` did not exist | Page added with `scope="order"` ✅ |
| `mj_open_room` + `mj:open-room` opened the widget with the order room | Mechanisms orphaned — nothing writes/dispatches them |

The refactor correctly updated `PaymentModal` but left `checkout-client.tsx` behind.

---

## Scope Verification

| Question | Answer |
|---|---|
| Does `/api/checkout` create the room with `order_ref` set? | ✅ Yes — `order_ref: orderRef` in insert |
| Does `/api/create-order` create the room with `order_ref` set? | ✅ Yes — `order_ref: orderRef` (line 164) |
| Does `create-order` return `orderRef` to the client? | ❌ No — only `{ orderId, roomId }` |
| Does `checkout-client.tsx` navigate to the order details page? | ❌ No — navigates to `/account` |
| Is `mj_open_room` written anywhere in the codebase? | ❌ No — only read in `LiveChat` |
| Is `mj:open-room` dispatched anywhere in the codebase? | ❌ No — only listened for in `LiveChat` |
| Does the order details page use `scope="order"`? | ✅ Yes |
| Is `room_type = 'order'` set correctly for checkout rooms? | ✅ Yes — trigger `trg_sync_chat_room_type` fires on insert of `order_ref`, sets `room_type = 'order'` automatically |
| Does the floating widget show order rooms? | ❌ No — `scope="support"` excludes `order_ref IS NOT NULL` rooms |
| Is the `PaymentModal` flow correct end-to-end? | ✅ Yes |

---

## Minimal Fix

Three targeted changes. No unrelated refactors.

---

### Fix 1 — `app/api/create-order/route.ts` (1 line)

Add `orderRef` to the response:

```diff
- return NextResponse.json({ success: true, orderId, roomId });
+ return NextResponse.json({ success: true, orderId, roomId, orderRef });
```

`orderRef` is already in scope at the return site (declared on line 65 via `generateOrderRef()`).

---

### Fix 2 — `app/checkout/checkout-client.tsx` (5 targeted changes)

**a) Extend the response type** (line 404):
```diff
- const data = await res.json() as { success?: boolean; orderId?: number; roomId?: string; error?: string };
+ const data = await res.json() as { success?: boolean; orderId?: number; roomId?: string; orderRef?: string; error?: string };
```

**b) Add `orderRef` state** (after line 236):
```diff
  const [roomId,   setRoomId]   = useState<string | null>(null);
+ const [orderRef, setOrderRef] = useState<string | null>(null);
```

**c) Capture `orderRef` from API response** (after line 408):
```diff
  setOrderId(data.orderId ?? null);
  setRoomId(data.roomId ?? null);
+ setOrderRef(data.orderRef ?? null);
  setSuccess(true);
```

**d) Pass `orderRef` to `SuccessScreen`** (line 465):
```diff
- if (success) return <SuccessScreen orderId={orderId} roomId={roomId} />;
+ if (success) return <SuccessScreen orderId={orderId} roomId={roomId} orderRef={orderRef} />;
```

**e) Update `SuccessScreen` to navigate to order details** (lines 111–120, 173):
```diff
- function SuccessScreen({ orderId, roomId }: { orderId: number | null; roomId: string | null }) {
+ function SuccessScreen({ orderId, roomId, orderRef }: { orderId: number | null; roomId: string | null; orderRef: string | null }) {
  const router = useRouter();
  const { translate } = useLanguage();

+ const chatTarget = orderRef ? `/account/orders/${encodeURIComponent(orderRef)}` : "/account";

  useEffect(() => {
    const t = setTimeout(() => {
-     router.push("/account");
+     router.push(chatTarget);
    }, 3000);
    return () => clearTimeout(t);
- }, [roomId, router]);
+ }, [chatTarget, router]);

  // ...

  <motion.button
-   onClick={() => router.push("/account")}
+   onClick={() => router.push(chatTarget)}
  >
    <MessageCircle className="h-4 w-4" />
    {translate("checkout.success.openChat")}
  </motion.button>
```

---

### Fix 3 (Optional cleanup) — `components/chat/LiveChat.tsx`

The `mj_open_room` / `mj:open-room` listeners are now dead code. Two options:

**Option A — Remove** (recommended): Delete the useEffect block (lines 42–63). Nothing calls these mechanisms. Removing them eliminates a confusing localStorage side-effect on every login.

**Option B — Keep with comment**: If these mechanisms may be revived for future use, add a comment clarifying they are intentionally unused:
```ts
// NOTE (2026-06): mj_open_room writes and mj:open-room dispatches were removed
// during the Support/Order chat separation refactor. PaymentModal now navigates
// directly to /account/orders/[orderRef]. checkout-client.tsx Fix 2 above adds
// the same. This block can be removed once all checkout paths use direct navigation.
```

---

### Fix 4 (Optional hardening) — `components/chat/ChatWorkspace.tsx`

Block `ensureRoom()` when `scope === "order"` to prevent support-room creation from the order details page:

```diff
  if (!roomId && !isStaff) {
+   if (scope === "order") {
+     toast.error(translate("chat.workspace.toast.sendFailed"));
+     return;
+   }
    roomId = await ensureRoom();
    if (roomId) setActiveRoomId(roomId);
  }
```

---

## File Responsibility Matrix

| File | Role in regression | Fix required |
|---|---|---|
| `app/api/create-order/route.ts` | Does not return `orderRef` | Fix 1 — add `orderRef` to response |
| `app/checkout/checkout-client.tsx` | Navigates to `/account` instead of order details; no `orderRef` state | Fix 2 — 5 targeted edits |
| `components/chat/LiveChat.tsx` | Reads dead `mj_open_room` / `mj:open-room`; widget `scope="support"` blocks order rooms even if triggered | Fix 3 — cleanup (optional) |
| `components/chat/ChatWorkspace.tsx` | `ensureRoom()` creates support room from order-details context | Fix 4 — guard (optional) |
| `app/api/checkout/route.ts` | Returns `orderRef` correctly | No change needed ✅ |
| `components/cart/PaymentModal.tsx` | `goToChat()` navigates correctly | No change needed ✅ |
| `app/account/orders/[orderRef]/page.tsx` | Uses `scope="order"` correctly | No change needed ✅ |

---

## Regression Timeline

```
Before refactor
  checkout-client.tsx → localStorage.setItem("mj_open_room", roomId)
                      → router.push("/account")
  LiveChat (scope="all") → reads mj_open_room → setOpen(true) → shows order room in widget

  Support/Order chat separation refactor
  ✅ Added /account/orders/[orderRef] page with scope="order"
  ✅ Updated PaymentModal.goToChat() → /account/orders/${orderRef}
  ✅ Changed LiveChat widget to scope="support"
  ✅ Added room_type column + trigger
  ❌ Removed mj_open_room writes — but only from PaymentModal, not from checkout-client.tsx
  ❌ Did not update checkout-client.tsx to navigate to /account/orders/${orderRef}
  ❌ Did not add orderRef to create-order API response

After refactor (current broken state)
  checkout-client.tsx → router.push("/account")   ← no chat opened
  Customer clicks "Chats & Support" → /chat → scope="support" → no order rooms
  ← "taken to the Support Chat" ✅ explained
```

---

## Do Not Modify

Per the audit scope:

- `app/account/orders/[orderRef]/page.tsx` — correct, no change
- `components/cart/PaymentModal.tsx` — correct, no change
- `app/api/checkout/route.ts` — correct, no change
- `components/chat/ChatWorkspace.tsx` — Fix 4 is optional hardening, not required for the navigation regression
- Any admin, analytics, or i18n files
