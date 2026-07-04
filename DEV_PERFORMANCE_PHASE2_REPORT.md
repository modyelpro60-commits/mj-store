# DEV_PERFORMANCE_PHASE2_REPORT

**Phase:** 2 of N  
**Date:** 2026-06-21  
**Files changed:** 2  
**Lines added:** 14 / Lines removed: 3  

---

## Changes Made

### 1. Polling interval — development noise reduction

**File:** `components/chat/LiveChat.tsx`

```diff
- const unread = useChatUnread(accessToken, loggedIn, 5000, "support");
+ const unread = useChatUnread(
+   accessToken,
+   loggedIn,
+   process.env.NODE_ENV === "development" ? 30_000 : 5_000,
+   "support"
+ );
```

**Before:** `/api/chat/unread` was polled every 5 seconds in all environments.  
**After:** 30 s in dev, 5 s in production. Turbopack strips dead `process.env.NODE_ENV` branches at build time so the production bundle sees only `5_000` — zero runtime cost.

**What is preserved:**
- Unread badge count still works in dev (just refreshes every 30 s instead of 5 s)
- Production behavior identical to before
- `useChatUnread` signature unchanged — the change is only at the call site

**Dev benefit:** The browser network panel goes from a `/api/chat/unread` request every 5 seconds (12/minute, 720/hour) to one every 30 seconds (2/minute, 120/hour). That is an 83% reduction in background network noise. The HMR event stream is the only thing left polling constantly, which makes it much easier to spot real requests during active development.

---

### 2. PaymentModal — dynamic import

**File:** `app/cart/page.tsx`

```diff
- import PaymentModal from "../../components/cart/PaymentModal";
+ import dynamic from "next/dynamic";
+
+ // Lazily loaded — PaymentModal (816 lines) is only needed after the user
+ // clicks "Pay Now". Keeps the cart page's initial bundle lean.
+ const PaymentModal = dynamic(() => import("../../components/cart/PaymentModal"), {
+   ssr: false,
+   loading: () => null, // modal starts closed; nothing to render during chunk fetch
+ });
```

**PaymentModal props, behavior, and animations are completely unchanged** — the component itself was not touched.

**Why `loading: () => null`:**  
`PaymentModal` is always mounted in the JSX (`<PaymentModal open={paymentOpen} ... />`), but starts with `open={false}`. While the lazy chunk is fetching, `null` renders — which is exactly what `open={false}` renders anyway (the `AnimatePresence` block inside the modal returns nothing when `open` is false). There is no visible flash or layout shift.

**Why `ssr: false`:**  
`app/cart/page.tsx` is already `"use client"`. PaymentModal uses browser APIs (clipboard, FileReader, fetch) and `AnimatePresence`. `ssr: false` is valid inside Client Components per the Next.js docs, and avoids any prerender attempt.

**What this changes in the module graph:**

```
Before:
  app/cart/page.tsx (client bundle)
    ├── framer-motion (cart's own animations)
    ├── lucide-react
    ├── PaymentModal.tsx       ← 816 lines, always compiled with cart page
    │     ├── QrCode component
    │     ├── framer-motion (PaymentModal's animations)
    │     └── payment/methods.ts
    └── CommandBar

After:
  app/cart/page.tsx (client bundle)
    ├── framer-motion (cart's own animations)
    ├── lucide-react
    ├── CommandBar
    └── [lazy chunk] ──→ PaymentModal.tsx + QrCode + payment/methods.ts
                         (fetched on first cart page render, parallel to page paint)
```

PaymentModal's 816 lines and its sub-imports (QrCode, `payment/methods.ts`) are now a separate Turbopack chunk. The cart page initial bundle is smaller.

**HMR benefit:** Editing `PaymentModal.tsx` previously invalidated the entire `app/cart/page.tsx` module graph. Now it only invalidates the lazy chunk. Fast Refresh on PaymentModal changes is scoped to that chunk alone.

---

### 3. CommandBar — skipped (condition not met)

The task specified: *"Lazy-load Command Palette **if it is globally mounted**."*

**Finding:** CommandBar is **not** globally mounted. It appears in four individual page files:

| File | Component type | Already route-split by Turbopack? |
|---|---|---|
| `app/page.tsx` | **Server Component** | Yes |
| `app/cart/page.tsx` | Client Component | Yes |
| `app/chat/page.tsx` | Client Component | Yes |
| `app/account/orders/[orderRef]/page.tsx` | Client Component | Yes |

Because these are all page-level files, Turbopack already emits each as a separate chunk. CommandBar is **never included in the root bundle** — it is always route-split.

Additionally, `app/page.tsx` (the homepage) is a **Server Component**. The Next.js docs explicitly state: *"`ssr: false` is not allowed with `next/dynamic` in Server Components."* Applying `dynamic()` with `ssr: false` there would require wrapping CommandBar in an intermediate client component, which is beyond the scope of this phase.

**Decision:** No change. The condition "if globally mounted" is false. The existing Turbopack route-splitting already achieves the same isolation benefit.

---

## Summary Table

| Item | File(s) changed | Change | Status |
|---|---|---|---|
| Polling interval | `components/chat/LiveChat.tsx` | 5 s → 30 s in dev only | Done |
| PaymentModal lazy | `app/cart/page.tsx` | `dynamic()` + `ssr: false` | Done |
| CommandBar lazy | — | Not globally mounted; skipped | Skipped (by design) |

---

## Cumulative Phase 1 + 2 Impact

| Concern | Before Phases 1–2 | After Phases 1–2 |
|---|---|---|
| Root client bundle | Included ChatWorkspace (1764 lines) + all its imports | ChatWorkspace is a separate lazy chunk |
| Cart page bundle | Included PaymentModal (816 lines) + QrCode + methods.ts | PaymentModal is a separate lazy chunk |
| Background polling | `/api/chat/unread` every 5 s always | 30 s in dev, 5 s in production |
| HMR on chat file edits | Root boundary re-render | Lazy chunk re-render only |
| HMR on PaymentModal edits | Cart page re-render | Lazy chunk re-render only |
| Files changed (total) | — | 3 files, ~26 lines net |

Phase 2 complete. Stopped here per instructions.
