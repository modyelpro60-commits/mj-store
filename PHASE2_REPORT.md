# Phase 2 — USDT Pricing Canonicalization (Report)

**Scope:** make USDT rate/fee owned by the canonical `payment_methods` model, with a temporary fallback to `store_settings`, preserving identical customer-visible pricing.
**Constraints honored:** no route/API/page deletions, no table/column drops, no legacy code removed. **Additive only.**

---

## 1. Schema changes (additive)

**Migration:** `supabase/migrations/20260640_payment_methods_usdt_pricing.sql` (manual apply, per repo convention)
- `ALTER TABLE public.payment_methods ADD COLUMN IF NOT EXISTS usdt_rate_egp numeric, ADD COLUMN IF NOT EXISTS usdt_fee_pct numeric;` (nullable, only meaningful on the USDT method)
- Backfill `UPDATE` pulls live values from `store_settings` into the row where `slug ILIKE '%usdt%'`, using `COALESCE` so it never overwrites an existing value.

**Model/code (canonical):**
- `app/lib/payment/methods.ts` — added `usdt_rate_egp` / `usdt_fee_pct` to the `PaymentMethod` interface, `PaymentMethodInput`, and `normalizePaymentMethod` (defensive: `null` when the column is absent/empty).
- `app/api/payment-methods` already `select("*")` → new columns surface automatically through the normalizer.
- `components/cart/PaymentModal.tsx` — derives `effUsdtRate`/`effUsdtFeePct` from the selected method, **falling back** to the `store_settings` values; used in the amount memo and the order body.
- `app/api/checkout/route.ts` — derives `methodUsdtRate`/`methodUsdtFee` from the method row and stores `methodUsdtRate ?? raw.usdt_rate` (and fee) on the order; falls back to the client body until the row is backfilled.

> No existing column/route/page/table changed destructively. The legacy `/api/settings`, `store_settings`, `/checkout`, `payment_accounts`, etc. remain untouched.

---

## 2. Backfill results

| Item | Value (verified, read-only) |
|---|---|
| Backfill source `store_settings.usdt_rate_egp` | **50** |
| Backfill source `store_settings.usdt_fee_pct` | **3** |
| Backfill target method | `name="USDT (BEP20)"`, `slug="usdt"` → matches `slug ILIKE '%usdt%'` ✓ |
| New columns present pre-migration? | **No** — `column payment_methods.usdt_rate_egp does not exist` (confirms migration not yet applied) |

**Apply status:** the schema + backfill ship in the migration file. DDL cannot be applied over PostgREST, so — exactly like every other migration in this repo — **it is applied manually via the Supabase SQL editor.** The application code is written to work **identically before and after** that apply (fallback path), so applying it is non-breaking and can be done at any time.

Once applied, the USDT method row will hold `usdt_rate_egp=50`, `usdt_fee_pct=3`.

---

## 3. Verification results

- `npx tsc --noEmit` → **exit 0**
- `npm run build` → **Compiled successfully** (`/api/checkout`, `/api/payment-methods` build).
- **Pre-migration live state confirmed:** new columns absent → `normalizePaymentMethod` returns `usdt_rate_egp=null` → PaymentModal uses the `store_settings` fallback (50/3) → `/api/checkout` falls back to the client body. **Behavior unchanged.**
- **Backfill target confirmed:** USDT method `slug="usdt"` matches the backfill predicate.
- **Not runnable here:** an authenticated end-to-end checkout could not be executed live (the environment blocks minting user tokens). Pricing is deterministic from the formula + sources below, and the fallback guarantees no change pre-migration.

---

## 4. Before / after pricing comparison

Formula (unchanged in all paths): `usdt = ceil( (subtotal / rate) * (1 + fee/100) * 100 ) / 100`, with `rate=50`, `fee=3`.

| Subtotal (EGP) | Before (rate/fee from `store_settings` 50/3) | After (rate/fee from method 50/3) | Identical? |
|---|---|---|---|
| 500 | `ceil(500/50 * 1.03 *100)/100 = 10.30` | `10.30` | ✅ |
| 1,000 | `20.60` | `20.60` | ✅ |
| 1,200 | `ceil(24 * 1.03 *100)/100 = 24.72` | `24.72` | ✅ |
| 999 | `ceil(19.98 * 1.03 *100)/100 = 20.58` | `20.58` | ✅ |

Because the backfill copies the **same** 50/3 into the method, and the formula is unchanged, every total is byte-for-byte identical. The on-screen breakdown (`PaymentModal` amount line) and the per-order snapshot (`orders.usdt_rate`/`usdt_fee_pct`) are unchanged.

**Source precedence after Phase 2:** method row (if set) → `store_settings`/client body (fallback). Pre-migration: fallback only. Post-migration: method row.

---

## 5. Remaining blockers before legacy removal (NOT addressed in Phase 2 — by design)

1. **Apply migration `20260640` (manual)** and re-verify post-migration that the canonical flow sources 50/3 from the method row (temporarily change the method rate → totals follow → revert).
2. **`store_settings` still the editing surface:** USDT rate/fee are still edited in `/admin/settings` (legacy). Move the editor into `/admin/payment-methods` (canonical) before retiring the `store_settings` keys / the `/api/settings` fallback.
3. **Legacy entry point live:** `components/storefront/FeaturedProductsSpotlight.tsx:51` → `/checkout`. Must be repointed to `/cart` before deleting the legacy checkout.
4. **`/api/create-order` + `app/checkout/*` + `app/lib/payment/config.ts`** — still present; only removable after #3.
5. **`orders.payment_account_id` FK → `payment_accounts`** — blocks dropping `payment_accounts` (keep `payment_account_snapshot`).
6. **Dead leftover:** `app/api/checkout/route.ts` still calls `increment_account_usage` (legacy `payment_accounts` RPC) with a `null` account id — a no-op to clean up later.

Until the canonical flow no longer reads `/api/settings` for pricing (i.e., #1+#2 done and the fallback removed), the `store_settings` USDT keys must remain.

---

**Status:** Phase 2 code + migration complete and build-verified. No deletions performed. **Stopping — awaiting approval** before applying the migration / proceeding to the next phase.
