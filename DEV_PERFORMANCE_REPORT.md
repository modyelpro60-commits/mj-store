# DEV_PERFORMANCE_REPORT

**Project:** MJ Store (Next.js 16 + Turbopack)  
**Audit Date:** 2026-06-21  
**Scope:** Development server performance only. Production build untouched.  
**Total TS/TSX Files:** 219  
**Total API Routes:** 96  

---

## Executive Summary

The dev server is slow because of one core mistake repeated across the codebase: **enormous client components are statically imported all the way up to the root layout**, and the root provider tree does work (network I/O, polling, Supabase init) that blocks the first render of every page on every reload.

Fix the root bundle first. Everything else is secondary.

---

## Bottlenecks — Ranked by Impact

---

### #1 — CRITICAL: ChatWorkspace (1764 lines) Is in the Root Client Bundle

**Impact:** Dev startup, Fast Refresh for every file in the chat module tree

**Chain:**
```
app/layout.tsx
  └── <AppProviders>           (components/auth/AppProviders.tsx)
        └── <LiveChat />        (components/chat/LiveChat.tsx)
              └── import ChatWorkspace from "./ChatWorkspace"   ← static import, always compiled
```

`LiveChat.tsx` statically imports `ChatWorkspace.tsx` at the top of the file. This means:
- ChatWorkspace (1764 lines) is compiled as part of the **root client boundary** — the same chunk as `AuthProvider`, `CartProvider`, and `LanguageProvider`.
- framer-motion, lucide-react, every chat utility hook, and every component ChatWorkspace uses are all pulled into the root bundle.
- `ChatWorkspace` is only conditionally rendered (`{open && <ChatWorkspace />}`) but the module is **always compiled and always included**.
- Any file that ChatWorkspace imports — even a small helper — will, when edited, bust the root HMR boundary and force a full root client re-render.

**What it costs:** The root client chunk is disproportionately large. Fast Refresh cycles on ANY chat-adjacent file are slow because Turbopack must re-process the entire root boundary graph.

**Fix — 1 line change in LiveChat.tsx:**
```tsx
// BEFORE
import ChatWorkspace from "./ChatWorkspace";

// AFTER
import dynamic from "next/dynamic";
const ChatWorkspace = dynamic(() => import("./ChatWorkspace"), { ssr: false });
```

This moves ChatWorkspace (and framer-motion, and everything it pulls in) into a separate lazy chunk, loaded only when the user clicks the chat button. Root bundle shrinks dramatically. Fast Refresh on chat files no longer touches the root boundary.

---

### #2 — HIGH: useChatUnread Polls Every 5 Seconds — on Every Page, Always

**Impact:** Constant background noise, network tab pollution, CPU wakeups during dev

**File:** `components/chat/useChatUnread.ts`

```ts
// Fires immediately, then every 5000ms, on every page load for logged-in users
const id = setInterval(tick, intervalMs);  // intervalMs = 5000
```

LiveChat is mounted at root. useChatUnread is called immediately inside it:
```tsx
const unread = useChatUnread(accessToken, loggedIn, 5000, "support");
```

This means:
- Every page load starts a 5-second polling interval hitting `/api/chat/unread`.
- During dev, this pollutes the browser network panel and makes it harder to see meaningful requests.
- Next.js dev server also uses its own SSE long-polling for HMR. The extra unread poll adds network contention.
- On each HMR reload, the interval is torn down and immediately recreated — `tick()` fires on mount, before any delay.

**Fix — add a startup delay in dev:**
```ts
// In useChatUnread.ts — delay the first tick during dev to avoid boot noise
const startDelay = process.env.NODE_ENV === "development" ? 10_000 : 0;
const timer = setTimeout(() => {
  tick();
  const id = setInterval(tick, intervalMs);
  return () => clearInterval(id);
}, startDelay);
return () => clearTimeout(timer);
```

Or simply increase the polling interval in dev by passing a higher `intervalMs` from LiveChat:
```tsx
const unread = useChatUnread(accessToken, loggedIn,
  process.env.NODE_ENV === "development" ? 30_000 : 5_000,
  "support"
);
```

---

### #3 — HIGH: 3-Step Serial Initialization Chain Blocks Every First Render

**Impact:** Perceived load time on every hard reload in dev

The root provider chain has a sequential dependency:

```
1. AuthProvider mounts
   → supabase.auth.getSession()        [async, hits Supabase]
   → await reloadProfile(token)        [async, hits /api/auth/me — compiled on first hit in dev]
   → setIsLoading(false)

2. CartProvider sees isLoading === false
   → fetch("/api/cart")                [async, compiled on first hit in dev]
   → setItems(...)
```

This is a serial chain of 3 network round-trips before the page is interactive. In dev, each API route is JIT-compiled on its first request, adding an extra 200-800ms on top of the network RTT.

The `reloadProfile` function also does this:
```ts
const res = await fetch("/api/auth/me", { headers: { Authorization: `Bearer ${token}` } });
```

…inside the `onAuthStateChange` listener too, meaning any auth state change fires another `/api/auth/me` request.

**Fix — parallelize where possible:**
```ts
// Instead of sequential in AuthProvider:
// await reloadProfile(token);

// Kick off both in parallel where session is already known:
const [sessionData] = await Promise.all([
  supabase.auth.getSession(),
  // pre-warm the route: fire a backgrounded fetch but don't await yet
]);
```

A simpler immediate win: defer the CartProvider fetch by one tick so it doesn't block rendering:
```ts
// CartProvider — wrap refresh() in a setTimeout(0) so the page paints first
useEffect(() => {
  if (isLoading) return;
  const id = setTimeout(() => refresh(), 0);
  return () => clearTimeout(id);
}, [isLoading, accessToken]);
```

---

### #4 — HIGH: All 3 i18n Dictionaries Always Compiled into the Root Bundle

**Impact:** ~3,453 lines of string data always compiled, even for single-language users

**File:** `lib/i18n/index.ts`

```ts
import { ar } from "./ar";   // 1101 lines
import { en } from "./en";   // 1244 lines
import { fr } from "./fr";   // 1108 lines

export const dictionaries = { en, ar, fr };
```

All three language dictionaries are statically imported unconditionally. A user running in English (the default) compiles and bundles Arabic and French translation data they will never use. This is in the root bundle because `LanguageProvider` → `index.ts` → all three dicts.

**Fix — lazy-load non-default languages:**
```ts
// lib/i18n/index.ts
import { en } from "./en";  // always load default

const loaders: Record<Language, () => Promise<Record<string, string>>> = {
  en: async () => en,
  ar: async () => (await import("./ar")).ar,
  fr: async () => (await import("./fr")).fr,
};
```

In LanguageProvider, switch to async dict loading when language changes. The default (English) remains synchronous — no flash of un-translated content. Arabic and French are loaded on demand.

---

### #5 — MEDIUM: Zero Dynamic Imports — No Component-Level Code Splitting

**Impact:** Fast Refresh for shared components, cold start compilation

Turbopack handles route-level code splitting automatically, so admin pages don't bloat the homepage bundle. But **within a route**, there is no lazy loading. Notable missing splits:

| Component | Lines | Used Where | Should Be Lazy? |
|---|---|---|---|
| `ChatWorkspace` | 1764 | Root (AppProviders) | **YES** — see #1 |
| `PaymentModal` | 816 | `checkout-client.tsx` | YES — only shown on checkout |
| `CommandBar` | 607 | `StorefrontNavbar` | YES — only on keyboard shortcut |
| `NotificationBell` | 559 | Navbar | OPTIONAL |

PaymentModal is particularly wasteful: it's a modal that only appears when the user clicks "Proceed to Payment", but it compiles all its payment animation code, QR imports, and framer-motion immediately.

**Fix:**
```tsx
// In StorefrontNavbar.tsx
const CommandBar = dynamic(() => import("../nav/CommandBar"), { ssr: false });

// In checkout-client.tsx
const PaymentModal = dynamic(() => import("../cart/PaymentModal"), { ssr: false });
```

---

### #6 — MEDIUM: framer-motion in the Root Client Chunk (Side Effect of #1)

**Impact:** Bundle size of root chunk, Fast Refresh cost when motion props change

framer-motion v12 is imported in 58 files. Its presence in the root bundle is caused by ChatWorkspace (via LiveChat). Fixing #1 removes framer-motion from the root chunk entirely.

After fixing #1, framer-motion will only appear in route-specific chunks, which is the correct behavior. No additional action required — this issue is a corollary of #1.

---

### #7 — MEDIUM: Monolithic "use client" Files — Fast Refresh Re-Processes Entire File Per Edit

**Impact:** HMR cycle time when editing large files

Fast Refresh re-processes the entire module graph starting from the edited file. When a component is 1764 lines in a single file, even a 1-line change causes Turbopack to reparse and re-evaluate the entire file.

Files where this is most painful (edited frequently during dev):

| File | Lines | Edits Expected |
|---|---|---|
| `components/chat/ChatWorkspace.tsx` | 1764 | High |
| `app/admin/payment-methods/page.tsx` | 1592 | Medium |
| `app/admin/roles/page.tsx` | 1376 | Medium |
| `app/account/page.tsx` | 1088 | Medium |
| `app/checkout/checkout-client.tsx` | 1114 | Medium |
| `components/cart/PaymentModal.tsx` | 816 | High |

**Fix — structural (do in order of edit frequency):**

Split each large file into logical sub-components in adjacent files. Example for PaymentModal:
```
PaymentModal.tsx         ← orchestrator (state, step routing)
PaymentModal.Pay.tsx     ← pay step UI (QR, account number)
PaymentModal.Upload.tsx  ← proof upload UI
PaymentModal.Success.tsx ← success step
```

This reduces the file Turbopack must re-evaluate on each keypress. A change to the QR layout only invalidates `PaymentModal.Pay.tsx`, not the 816-line orchestrator.

---

### #8 — MEDIUM: AppProviders HMR Boundary Is Too Broad

**Impact:** Any edit to a provider-adjacent file triggers root client re-evaluation

`AppProviders.tsx` is the root client boundary. Its static import graph currently includes:

```
AppProviders
  ├── AuthProvider        (223 lines + supabase-js)
  ├── LanguageProvider    (79 lines + ALL 3 i18n dicts)
  ├── CartProvider        (183 lines)
  └── LiveChat            (129 lines + ChatWorkspace 1764 lines)
```

Any file in this graph, when edited, invalidates the root HMR boundary. Since ChatWorkspace imports 35+ files (hooks, lucide icons, framer-motion, payment utilities), editing even a small chat helper forces root re-evaluation.

**Fix:** Fixing #1 (lazify ChatWorkspace) immediately narrows this boundary. The remaining three providers (Auth, Language, Cart) are small enough that their HMR impact is acceptable.

---

### #9 — LOW: 96 API Routes — JIT Compilation Delay on First Hit

**Impact:** First visit to any page/action in a dev session feels sluggish

Turbopack compiles API routes on-demand (not at startup), which is correct. But with 96 routes, the first time a route is hit it compiles — this is noticeable as a 200-1000ms pause before the response.

The worst case: routes that import complex utilities (checkout/route.ts imports payment methods, account resolution, order creation logic).

**No structural fix needed** — this is normal Turbopack behavior. The only practical improvement is to increase dev machine memory so Turbopack's module cache isn't evicted.

One optional improvement: during active development of a specific feature, note which routes you'll hit and `curl` them once at startup to pre-warm the JIT cache.

---

### #10 — LOW: All Admin Pages Are Single-File "use client" Components

**Impact:** Fast Refresh when editing admin UI, not dev startup

Admin pages are route-split by Turbopack (only compiled when navigated to). The single-file issue (#7) applies here but only matters when you're actively editing those files.

| File | Lines |
|---|---|
| `app/admin/payment-methods/page.tsx` | 1592 |
| `app/admin/roles/page.tsx` | 1376 |
| `app/admin/customers/[userId]/page.tsx` | 1146 |
| `app/admin/products/page.tsx` | 1000 |
| `app/admin/settings/page.tsx` | 775 |
| `app/admin/orders/page.tsx` | 731 |
| `app/admin/page.tsx` (dashboard) | 723 |
| `app/admin/support/page.tsx` | 698 |
| `app/admin/admin-shell.tsx` | 696 |

The shell (`admin-shell.tsx`) is particularly important — it's shared across all admin routes, so a change to it busts every admin page's HMR boundary simultaneously.

---

## Files Over 500 Lines

| File | Lines | Category |
|---|---|---|
| `components/chat/ChatWorkspace.tsx` | 1764 | Component |
| `app/admin/payment-methods/page.tsx` | 1592 | Admin page |
| `app/admin/roles/page.tsx` | 1376 | Admin page |
| `lib/i18n/en.ts` | 1244 | Data |
| `app/admin/customers/[userId]/page.tsx` | 1146 | Admin page |
| `app/checkout/checkout-client.tsx` | 1114 | Page component |
| `lib/i18n/fr.ts` | 1108 | Data |
| `lib/i18n/ar.ts` | 1101 | Data |
| `app/account/page.tsx` | 1088 | Page component |
| `app/admin/products/page.tsx` | 1000 | Admin page |
| `components/cart/PaymentModal.tsx` | 816 | Component |
| `app/profile/[username]/page.tsx` | 803 | Page component |
| `app/admin/settings/page.tsx` | 775 | Admin page |
| `app/admin/orders/page.tsx` | 731 | Admin page |
| `app/admin/page.tsx` | 723 | Admin page |
| `app/admin/support/page.tsx` | 698 | Admin page |
| `app/admin/admin-shell.tsx` | 696 | Shared shell |
| `components/auth/StorefrontNavbar.tsx` | 637 | Component |
| `app/admin/frames/page.tsx` | 622 | Admin page |
| `components/nav/CommandBar.tsx` | 607 | Component |
| `components/storefront/ProductDetailsViewV2.tsx` | 605 | Component |
| `app/admin/analytics/page.tsx` | 602 | Admin page |
| `components/notifications/NotificationBell.tsx` | 559 | Component |
| `app/notifications/page.tsx` | 530 | Page |
| `app/admin/users/page.tsx` | 505 | Admin page |

---

## Components Over 1000 Lines

| File | Lines | Root Bundle? | HMR Risk |
|---|---|---|---|
| `components/chat/ChatWorkspace.tsx` | 1764 | **YES** (via LiveChat → AppProviders) | CRITICAL |
| `app/admin/payment-methods/page.tsx` | 1592 | No (route-split) | HIGH when editing |
| `app/admin/roles/page.tsx` | 1376 | No (route-split) | HIGH when editing |
| `app/admin/customers/[userId]/page.tsx` | 1146 | No (route-split) | MEDIUM |
| `app/checkout/checkout-client.tsx` | 1114 | No (route-split) | MEDIUM |
| `app/account/page.tsx` | 1088 | No (route-split) | MEDIUM |

---

## Root Providers Analysis

**File:** `components/auth/AppProviders.tsx`

```
AppProviders (root client boundary)
  ├── LanguageProvider
  │     └── lib/i18n/index.ts → en.ts (1244L) + ar.ts (1101L) + fr.ts (1108L)  [ALL 3]
  ├── AuthProvider
  │     ├── getSupabaseBrowserClient()   [module-level singleton — runs once]
  │     └── useEffect: getSession() → /api/auth/me  [2 serial async calls]
  ├── CartProvider
  │     └── useEffect (waits for isLoading=false): /api/cart  [1 more serial call]
  └── LiveChat
        ├── useChatUnread → setInterval(5000ms)   [global polling timer]
        └── import ChatWorkspace   ← STATIC, 1764 lines, framer-motion, 35+ imports
```

### What runs before your page renders:

1. Supabase initializes browser client (module-level, synchronous)
2. `supabase.auth.getSession()` — async, hits Supabase
3. `fetch("/api/auth/me")` — async, hits your dev server (JIT compiles route on first call)
4. `fetch("/api/cart")` — async, only after step 3 completes
5. `setInterval` created for `/api/chat/unread` — runs immediately, then every 5s
6. ChatWorkspace module fully parsed and evaluated (even though it renders `null` until chat is opened)

Steps 2-4 are serial. In dev with cold routes, each can take 500ms+. Total: 1.5-3s before any page-specific content can render.

### What's clean (don't touch):

- `LanguageProvider` itself is well-written — `localStorage` read is deferred to `useEffect`, no synchronous blocking
- `AuthProvider` correctly uses a module-level Supabase singleton (prevents double-init on Fast Refresh)
- `CartProvider` correctly waits for `isLoading` before fetching
- `Toaster` (sonner) is small and in the server layout — zero client cost

---

## Fast Refresh Bottlenecks

Fast Refresh works by finding the closest React component boundary above the changed file, and re-rendering from there. The larger and more deeply shared that boundary is, the slower the cycle.

| Scenario | Boundary Hit | Cost |
|---|---|---|
| Edit any file in `components/chat/` | Root (AppProviders) | Very slow — entire root tree |
| Edit `AuthProvider.tsx` | Root (AppProviders) | Slow |
| Edit `CartProvider.tsx` | Root (AppProviders) | Slow |
| Edit `PaymentModal.tsx` | `checkout-client.tsx` | Medium |
| Edit `CommandBar.tsx` | `StorefrontNavbar.tsx` | Medium |
| Edit an admin page | That page only | Fast (route-isolated) |
| Edit `admin-shell.tsx` | All admin pages using it | Slow |
| Edit `StorefrontNavbar.tsx` | Root layout (server) → AppProviders | Medium-slow |

The fix that addresses the most scenarios: lazify `ChatWorkspace` so that edits to `components/chat/` hit `LiveChat.tsx` as their boundary (129 lines), not `AppProviders` (root).

---

## Recommended Fixes — Priority Order

Do these in order. Each fix is independent; earlier ones have higher ROI.

### Fix 1 — Lazify ChatWorkspace in LiveChat (30 min)

**File:** `components/chat/LiveChat.tsx`

```tsx
// Replace:
import ChatWorkspace from "./ChatWorkspace";

// With:
import dynamic from "next/dynamic";
const ChatWorkspace = dynamic(() => import("./ChatWorkspace"), { ssr: false });
```

**Expected gain:** Removes 1764 lines + framer-motion from the root bundle. Fast Refresh on chat files drops from root re-render to `LiveChat.tsx`-boundary re-render. Immediately noticeable.

---

### Fix 2 — Increase Polling Interval in Dev (10 min)

**File:** `components/chat/LiveChat.tsx`

```tsx
// Before:
const unread = useChatUnread(accessToken, loggedIn, 5000, "support");

// After:
const unread = useChatUnread(
  accessToken,
  loggedIn,
  process.env.NODE_ENV === "development" ? 30_000 : 5_000,
  "support"
);
```

**Expected gain:** Cleans up the network tab in dev. Reduces background CPU/network noise during HMR-heavy sessions.

---

### Fix 3 — Lazy-Load Non-English i18n Dictionaries (45 min)

**File:** `lib/i18n/index.ts`

```ts
// Before — all 3 always imported:
import { ar } from "./ar";
import { en } from "./en";
import { fr } from "./fr";

// After — only en is synchronous:
import { en } from "./en";

const loaders = {
  en: () => Promise.resolve(en),
  ar: () => import("./ar").then((m) => m.ar),
  fr: () => import("./fr").then((m) => m.fr),
};

export async function loadDict(lang: Language): Promise<Record<string, string>> {
  return loaders[lang]?.() ?? loaders.en();
}
```

Update `LanguageProvider` to call `loadDict(language)` and hold the loaded dict in state. Use `en` synchronously as the initial value to avoid flicker.

**Expected gain:** Removes ~2200 lines of string data from the root bundle for English-only users. Improves initial parse time.

---

### Fix 4 — Lazify PaymentModal and CommandBar (20 min)

**Files:** `app/checkout/checkout-client.tsx`, `components/auth/StorefrontNavbar.tsx`

```tsx
// checkout-client.tsx
const PaymentModal = dynamic(() => import("../../components/cart/PaymentModal"), { ssr: false });

// StorefrontNavbar.tsx
const CommandBar = dynamic(() => import("../nav/CommandBar"), { ssr: false });
```

**Expected gain:** PaymentModal (816 lines) and CommandBar (607 lines) removed from their parent route bundles. Fast Refresh on these files only re-evaluates the lazy boundary, not the full parent.

---

### Fix 5 — Split ChatWorkspace into Sub-Components (2-3 hours)

**File:** `components/chat/ChatWorkspace.tsx` (1764 lines)

Suggested split:
```
ChatWorkspace.tsx          ← orchestrator: state, room selection, top nav (~300 lines)
ChatWorkspace.Room.tsx     ← message list + input area (~500 lines)
ChatWorkspace.Order.tsx    ← order detail panel (~400 lines)
ChatWorkspace.Staff.tsx    ← staff-specific controls (~300 lines)
ChatWorkspace.Empty.tsx    ← empty state + loading skeleton (~100 lines)
```

**Expected gain:** HMR cycle time for chat edits drops significantly. Turbopack only re-evaluates the specific sub-file changed, not all 1764 lines. Also makes the code easier to reason about.

---

### Fix 6 — Split Large Admin Pages (ongoing, low urgency)

Do this incrementally as you edit those files. When you open `admin/payment-methods/page.tsx` to change something, split off the part you're changing into a sibling file first.

Priority order based on edit frequency:
1. `app/admin/payment-methods/page.tsx` (1592 lines)
2. `app/admin/roles/page.tsx` (1376 lines)
3. `app/admin/customers/[userId]/page.tsx` (1146 lines)
4. `app/admin/products/page.tsx` (1000 lines)

---

### Fix 7 — Add `skipLibCheck: true` to tsconfig.json (5 min)

**File:** `tsconfig.json`

```json
{
  "compilerOptions": {
    "skipLibCheck": true
  }
}
```

TypeScript will stop type-checking `.d.ts` files in `node_modules`. Irrelevant for runtime correctness (the library authors are responsible for their types). Reduces type-check time during `next dev` type inference passes.

**Expected gain:** Small but free. Noticeable in editors (VS Code IntelliSense becomes snappier).

---

## What Is Already Fine — Do Not Touch

| Item | Status | Notes |
|---|---|---|
| `next.config.ts` | ✅ Turbopack enabled | Correct config |
| `app/layout.tsx` | ✅ Server Component | No client code at root |
| `AuthProvider` Supabase singleton | ✅ Module-level | Prevents double-init on HMR |
| `CartProvider` optimistic updates | ✅ Correct pattern | No issues |
| `globals.css` | ✅ Clean | GPU-only animations, no `@import` chains |
| Admin layout | ✅ Server Component | 11 lines, no client code |
| framer-motion imports per-route | ✅ OK after Fix 1 | Route-split chunks are fine |
| No barrel exports in components/ | ✅ | Direct imports = fast resolution |
| No middleware | ✅ Fine for dev | No unnecessary intercept overhead |
| No lodash / moment / heavy deps | ✅ | Clean dependency list |

---

## Expected Outcomes After Fixes 1-4

| Metric | Before | After (estimated) |
|---|---|---|
| Root client chunk size | Large (ChatWorkspace + framer-motion + all deps) | Small (providers + language + cart only) |
| Fast Refresh on chat file edit | Root re-render (~2-4s) | LiveChat boundary re-render (<500ms) |
| Background network activity in dev | `/api/chat/unread` every 5s always | Every 30s — near silent |
| i18n bundle weight (English users) | 3,453 lines bundled | ~1,244 lines bundled |
| First render waterfall | 3 serial fetches | 2 parallel + 1 deferred |
| `npm run dev` cold start | Full graph parse including ChatWorkspace | Root graph 60% smaller |
