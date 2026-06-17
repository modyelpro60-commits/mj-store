# Payment Consolidation — Phase 0 Verification Audit

**Status:** preparation only. **Nothing deleted, dropped, or modified.** All findings verified against the actual codebase + a read-only live DB query.

Canonical = `payment_categories` / `payment_methods` / `payment_method_accounts`.
Legacy = `payment_accounts` + `store_settings` payment keys + the `/checkout` flow.

---

## 0. Verification answers (the questions that gate any future change)

| Question | Answer | Evidence |
|---|---|---|
| Which checkout flow is actually used? | **Canonical** is primary: Cart → `PaymentModal` → `POST /api/checkout`. Legacy `/checkout` is still reachable but secondary. | `app/cart/page.tsx:418`, `PaymentModal.tsx:308` |
| Does `FeaturedProductsSpotlight` still point to `/checkout`? | **YES — the only live legacy entry point.** | `components/storefront/FeaturedProductsSpotlight.tsx:51` ``buyHref = `/checkout?product=${id}` `` → used at line 264 |
| Hidden callers of `/api/create-order`? | **None.** Sole caller is the legacy checkout page. | only `app/checkout/checkout-client.tsx:399` |
| Does `payment_accounts` still receive writes? | **Not recently.** 2 rows; most recent `last_used_at = 2026-06-12` (vodafone, usage=7); usdt account never used. It *can* still be written via the legacy `/checkout` path, but no canonical order touches it. | live DB |
| Is `orders.payment_account_id` still actively used? | **Write-only, legacy-only.** 8/15 orders have it (all ≤ 2026-06-12); newer canonical orders leave it `null`. **No UI/route reads it.** `payment_account_snapshot` is on **all 15** orders and IS the live record. | live DB; grep shows no reader |

**Live DB snapshot (read-only):**
- `payment_accounts`: 2 rows — `usdt` (active, usage 0, never used), `vodafone` (active, usage 7, last_used 2026-06-12).
- `payment_method_accounts`: 2 rows. `payment_methods`: 3 (Vodafone Cash, USDT BEP20, InstaPay — all `rotation_mode=manual`).
- `orders`: 15 total · 8 with `payment_account_id` (latest 2026-06-12) · **15 with `payment_account_snapshot`**.
- `store_settings`: `usdt_rate_egp=50`, `usdt_fee_pct=3`, `vodafone_number` set, `instapay_handle`/`usdt_wallet_address` empty.

---

## 1. Payment-related PAGES / routes (Next pages)

| Page | System | Role |
|---|---|---|
| `app/cart/page.tsx` | Canonical | hosts `PaymentModal` (live buy flow) |
| `app/admin/payment-methods/page.tsx` | Canonical | admin CRUD (in nav) |
| `app/checkout/page.tsx` + `app/checkout/checkout-client.tsx` | **Legacy** | secondary buy flow |
| `app/admin/settings/page.tsx` | **Legacy** (payment section) | manages `payment_accounts` + `store_settings` USDT rate/fee |
| `app/admin/orders/page.tsx` | shared | displays `order.usdt_rate`/`usdt_fee_pct` (order snapshot — safe) |

## 2. Payment-related APIs

**Canonical (keep):** `api/checkout` · `api/payment-methods` · `api/payment-methods/[id]/account` · `api/payment-categories` · `api/admin/payment-methods/**` (route, `[id]`, `[id]/accounts/**`, `bulk`, `import`, `export`) · `api/admin/payment-categories/**` · `api/admin/payment-analytics`.

**Legacy (remove later):** `api/create-order` · `api/payment-accounts/next` · `api/admin/payment-accounts/**`.

**Shared config:** `api/settings` (GET, public) + `api/admin/settings` (POST) — `store_settings`, incl. USDT rate/fee (canonical still depends on this — see §7/§8).

**Order-side (unaffected):** `api/chat/rooms/[roomId]/confirm-payment` · `reject-payment` (operate on `orders`/`chat`, not on the method tables).

## 3. Payment-related COMPONENTS

| Component | System |
|---|---|
| `components/cart/PaymentModal.tsx` | **Canonical** (category→method→pay→receipt) |
| `components/admin/PaymentAnalyticsPanel.tsx` | Canonical (analytics) |
| `app/lib/payment/config.ts` | **Legacy** (hardcoded vodafone/instapay/usdt + `payment_accounts`) |
| `components/storefront/FeaturedProductsSpotlight.tsx` | Entry point → **legacy** `/checkout` |

## 4. Checkout ENTRY POINTS

- **Canonical → `/cart`:** `components/nav/CommandBar.tsx:302`, `components/storefront/CipherCard.tsx:94` (`router.push("/cart")`), `components/storefront/ProductDetailsViewV2.tsx:235` (`router.push("/cart")`).
- **Legacy → `/checkout`:** `components/storefront/FeaturedProductsSpotlight.tsx:51` (**only** legacy entry point).

## 5. Callers of the method tables

- **`payment_accounts`** (legacy): `api/create-order/route.ts:78,97` (round-robin read), `api/payment-accounts/next`, `api/admin/payment-accounts/**`, `app/admin/settings/page.tsx:207,278,317,341,375`, `app/lib/payment/config.ts`. *(RBAC permission keys `*_payment_accounts` in `lib/rbac/permissions.ts` are name-only, not table callers.)*
- **`payment_methods`** (canonical): `api/checkout`, `api/payment-methods`, `api/payment-methods/[id]/account`, `api/admin/payment-methods/**`, `api/admin/payment-categories/route.ts`, `api/admin/payment-analytics`, `components/cart/PaymentModal.tsx`, `app/admin/payment-methods/page.tsx`.
- **`payment_method_accounts`** (canonical): `api/checkout`, `api/payment-methods/[id]/account`, `api/admin/payment-methods/[id]/accounts/**`, `import`/`export`, `components/cart/PaymentModal.tsx`, `app/admin/payment-methods/page.tsx`.

## 6. Callers of `/checkout`, `/cart`, `/api/create-order`, `/api/checkout`

- `/checkout`: **only** `FeaturedProductsSpotlight.tsx:51`.
- `/cart`: `CommandBar.tsx:302`, `CipherCard.tsx:94`, `ProductDetailsViewV2.tsx:235` (+ `app/cart/page.tsx` itself).
- `/api/create-order`: **only** `checkout-client.tsx:399`.
- `/api/checkout`: **only** `PaymentModal.tsx:308`.

## 7. References to `usdt_rate_egp` / `usdt_fee_pct`

- **Source of truth:** `store_settings` (`api/settings/route.ts:19-20` defaults; admin writes via `api/admin/settings`).
- **Admin editor (legacy surface):** `app/admin/settings/page.tsx:153-154,194-195,234-235,399-400,723,731`.
- **Canonical consumer:** `components/cart/PaymentModal.tsx:181-182` reads them from `/api/settings`, computes amount (`:108-110`), sends `usdt_rate`/`usdt_fee_pct` in the order body (`:305-306`).
- **Legacy consumer:** `app/checkout/checkout-client.tsx:301-302,304,395-396,691` (same pattern from `/api/settings`).
- **Server (both):** `api/checkout/route.ts:44-45,177-178` and `api/create-order/route.ts:57-58,134-135` store the client-sent values onto the order (no server-side recompute).
- **Display (safe):** `app/admin/orders/page.tsx:52-53,321-323` shows the frozen per-order `usdt_rate`/`usdt_fee_pct`.

## 8. Dependencies that would BREAK if legacy were removed (do NOT remove yet)

1. **`FeaturedProductsSpotlight` → `/checkout`** — deleting the `/checkout` page first 404s the homepage "Buy". *Must repoint to `/cart` first.*
2. **`checkout-client.tsx` imports `app/lib/payment/config.ts`** — coupled deletion.
3. **`/api/create-order`** — only the legacy page calls it; safe only after the page is gone.
4. **`orders.payment_account_id` → FK `payment_accounts(id)`** — the `payment_accounts` table **cannot be dropped** until this FK/column is removed (8 historical orders reference it). `payment_account_snapshot` (all 15 orders) must be **kept**.
5. **Dead leftover in canonical:** `api/checkout/route.ts:212` calls `increment_account_usage` (a `payment_accounts` RPC) with a `payment_method_accounts` id — a no-op to clean up, but it is a legacy reference inside the canonical route.
6. **USDT pricing dependency:** the **canonical** `PaymentModal` + `/api/checkout` currently get USDT rate/fee from `store_settings` via `/api/settings`. **Removing the `store_settings` USDT keys would break canonical USDT pricing** until ownership is moved (see `USDT_MIGRATION_PLAN.md`).
7. **Admin settings page** — `/admin/settings` mixes legacy payment-accounts + USDT rate/fee with (possibly) non-payment settings; can't be deleted wholesale.

---

## Conclusion

The earlier audit is **confirmed**. Canonical is the live system; legacy is secondary and quiescent (no `payment_accounts` write since 2026-06-12) but **still reachable** via one homepage entry point and **still owns USDT rate/fee**. The single hard blocker before any deletion is **moving USDT pricing into the canonical method config** — addressed in `USDT_MIGRATION_PLAN.md`. No deletions performed.
