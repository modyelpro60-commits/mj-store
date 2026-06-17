# Payment Systems Consolidation — Migration Plan

**Goal:** remove the duplicate payment-method implementations, keep one canonical system, port any missing functionality into it, then safely delete the legacy code/tables. **No third implementation is introduced.**

> This is a plan only. No code has been changed.

---

## 1. Inventory (evidence-based)

There are **two-and-a-half** payment representations in the codebase:

### A) CANONICAL — dynamic payment methods ✅ keep
- **Tables:** `payment_categories`, `payment_methods`, `payment_method_accounts` (+ instruction blocks). Migrations `20260633/34/36/37/38`.
- **Libs:** `lib/payment/methods.ts` (`normalizePaymentMethod`, `pickRotationAccount`, rotation modes).
- **Customer flow:** `app/cart/page.tsx` → `components/cart/PaymentModal.tsx` → `POST /api/checkout`.
- **Account selection:** `GET /api/payment-methods/[id]/account` (honors `rotation_mode`/`active_account_id`).
- **Server:** `app/api/checkout/route.ts` (writes order, records usage via `record_payment_account_usage` / `increment_payment_method_usage`).
- **Public APIs:** `payment-methods`, `payment-methods/[id]/account`, `payment-categories`.
- **Admin:** `app/admin/payment-methods/page.tsx` (in `lib/admin/nav.ts`) + `api/admin/payment-methods/**`, `payment-categories/**`, `payment-analytics`.
- Already supports: categories, multiple accounts/method, rotation, QR per account, analytics, import/export, bulk.

### B) LEGACY — `payment_accounts` round-robin ❌ delete
- **Table:** `payment_accounts` (+ `orders.payment_account_id` FK, `orders.payment_account_snapshot`, RPC `increment_account_usage`). Migration `20260627_payment_accounts.sql`.
- **Lib:** `app/lib/payment/config.ts` (hardcoded `vodafone|instapay|usdt`).
- **Customer flow:** `app/checkout/` (`page.tsx` + `checkout-client.tsx`) → `POST /api/create-order`. Reads `GET /api/payment-accounts/next?method=…` + `GET /api/settings`.
- **APIs:** `api/payment-accounts/next`, `api/admin/payment-accounts/**`, `api/create-order`.
- **Admin:** payment-accounts section inside `app/admin/settings/page.tsx`.
- **Entry point still live:** `components/storefront/FeaturedProductsSpotlight.tsx:51` → `/checkout?product=…` (so this legacy flow is **reachable in production**, not orphaned).

### C) `store_settings` payment keys ⚠️ partially shared
- **Table:** `store_settings` (keys: `vodafone_number`, `instapay_handle`, `*_qr_image`, `*_enabled`, `usdt_rate_egp`, `usdt_fee_pct`). Migration `20260625_payment_settings.sql`.
- **APIs:** `GET /api/settings` (public), `POST /api/admin/settings`.
- **Consumed by BOTH flows.** Legacy uses all of it. **Canonical still depends on `usdt_rate_egp` + `usdt_fee_pct`** — `PaymentModal.tsx:181–182` reads them from `/api/settings` and passes them to `/api/checkout` (`checkout/route.ts:43–45,176–178`). This is the **one piece of legacy functionality the canonical system needs**.

---

## 2. Canonical decision

**Keep (A).** Rationale: it is the system the live cart + `/api/checkout` use, it is the only one in the admin nav, and it is strictly a superset (categories, multi-account, rotation, QR, analytics). Legacy (B) is a precursor; (C) is leftover global config.

---

## 3. Gap analysis — what must move into canonical first

| Legacy capability | Already in canonical? | Action |
|---|---|---|
| Round-robin account rotation | ✅ `rotation_mode` + `pickRotationAccount` | none |
| Multiple accounts per method | ✅ `payment_method_accounts` | none |
| QR image per account | ✅ `qr_image_url` | none |
| Per-method enable/disable | ✅ `payment_methods.is_active` | verify parity, then drop `*_enabled` keys |
| Order account snapshot | ✅ `orders.payment_account_snapshot` (written by canonical) | keep column (data), drop the FK to `payment_accounts` |
| **USDT rate + fee (`usdt_rate_egp`,`usdt_fee_pct`)** | ❌ lives in `store_settings` | **MOVE into the canonical USDT `payment_methods` row** (e.g. a `config` JSONB / dedicated columns), and read it server-side in `/api/checkout` instead of trusting the client body |
| Account "value" data (real phone/handle/wallet) | maybe only in `payment_accounts` | **DATA AUDIT + backfill** into `payment_method_accounts` before deletion |

> Note: `usdt_rate`/`usdt_fee_pct` are currently sent from the **client** body into `/api/checkout` — moving them server-side (read from the method config) also closes a minor trust issue.

---

## 4. Execution order (safe, incremental — each step shippable)

**Phase 0 — Freeze & audit (no deletion)**
1. Data audit: `SELECT count(*) FROM payment_accounts` vs `payment_method_accounts`; list active `payment_accounts` not represented in `payment_method_accounts`. Confirm what real accounts customers currently pay to via the legacy `/checkout`.
2. Confirm `/api/create-order` has **no** caller other than `checkout-client.tsx` (grep already shows only that). Confirm `/api/payment-accounts/next` callers = `checkout-client.tsx` + `lib/payment/config.ts` only.

**Phase 1 — Port missing functionality into canonical**
3. Add USDT `rate`/`fee` to the canonical USDT `payment_methods` row (new columns or `config` JSONB). Backfill from current `store_settings.usdt_rate_egp/usdt_fee_pct`.
4. Update `/api/checkout` to read rate/fee from the method row (stop trusting client body). Update `PaymentModal` to get rate/fee from the method instead of `/api/settings`.
5. Backfill any legacy `payment_accounts` values into `payment_method_accounts` (from the Phase 0 audit) so no real account is lost.

**Phase 2 — Repoint all entry points to canonical**
6. `FeaturedProductsSpotlight.tsx:51`: change Buy from `/checkout?product=…` to the canonical path (add-to-cart → `/cart`, same as `ProductDetailsViewV2` "Buy Now").
7. Grep again for any remaining `/checkout` links — repoint all.

**Phase 3 — Remove legacy code (after Phases 1–2 verified)**
8. Delete: `app/checkout/` (page + `checkout-client.tsx`), `app/lib/payment/config.ts`, `app/api/create-order/route.ts`, `app/api/payment-accounts/next/route.ts`, `app/api/admin/payment-accounts/**`.
9. Remove the payment-accounts section from `app/admin/settings/page.tsx` (keep any non-payment settings there).
10. Clean canonical leftovers in `app/api/checkout/route.ts`: remove the dead `increment_account_usage` RPC call (it targets `payment_accounts`, not `payment_method_accounts`) and stop writing `payment_account_id` (the FK target is being dropped).

**Phase 4 — Database migration (new migration file, manual apply)**
11. `ALTER TABLE orders DROP CONSTRAINT orders_payment_account_id_fkey;` then `ALTER TABLE orders DROP COLUMN payment_account_id;` (keep `payment_account_snapshot` JSONB — it is frozen historical data).
12. `DROP FUNCTION IF EXISTS increment_account_usage(uuid);`
13. `DROP TABLE IF EXISTS payment_accounts;`
14. Remove now-unused `store_settings` payment keys (`vodafone_number`, `instapay_handle`, `*_qr_image`, `*_enabled`, `usdt_rate_egp`, `usdt_fee_pct`) **only after** Phase 1 moved rate/fee. Keep `store_settings` table if it holds other settings; otherwise retire `/api/settings` + `/api/admin/settings` payment usage.

> Do migrations **last** and as a separate manual SQL file (matches this repo's manual-migration workflow). Dropping the table before the code stops referencing it would break checkout.

---

## 5. Files / objects to DELETE (final state)

**Code**
- `app/checkout/page.tsx`, `app/checkout/checkout-client.tsx`
- `app/lib/payment/config.ts`
- `app/api/create-order/route.ts`
- `app/api/payment-accounts/next/route.ts`
- `app/api/admin/payment-accounts/route.ts`, `app/api/admin/payment-accounts/[id]/route.ts`
- payment-accounts section of `app/admin/settings/page.tsx`

**Database (Phase 4 migration)**
- table `payment_accounts`; function `increment_account_usage`
- `orders.payment_account_id` (column + FK)
- `store_settings` payment keys (after rate/fee moved)

**Keep:** everything under "Canonical (A)", plus `orders.payment_account_snapshot` (historical data).

---

## 6. Risks & mitigations
- **R1 — real accounts only in `payment_accounts`:** customers paying via the legacy `/checkout` may rely on accounts that aren't in `payment_method_accounts`. → Phase 0 audit + Phase 1.5 backfill is mandatory before deletion.
- **R2 — historical orders reference `payment_account_id`:** dropping the column loses the link but `payment_account_snapshot` preserves the human-readable record. Acceptable; document.
- **R3 — USDT pricing regression:** if rate/fee aren't ported first, USDT totals break. → Phase 1 before Phase 3/4.
- **R4 — hidden `/checkout` entry points:** re-grep before deleting the page.

## 7. Verification checklist (after each phase)
- `npx tsc --noEmit` and `npm run build` green.
- Live: cart → PaymentModal → each category/method → pay → `/api/checkout` creates an order; USDT total uses the ported rate/fee.
- Anonymous probe: removed routes (`/api/create-order`, `/api/payment-accounts/next`) return 404; no client references remain (grep).
- DB: `payment_accounts` gone; `orders` rows intact; new orders carry `payment_account_snapshot`.
- Admin: `/admin/payment-methods` fully manages methods/accounts/categories; `/admin/settings` no longer shows payment-accounts.

## 8. Rollback
- Phases 1–3 are code — revert via git.
- Phase 4 is destructive; take a DB snapshot/export of `payment_accounts` + affected `orders` columns before running, so the table can be recreated and re-linked if needed.
