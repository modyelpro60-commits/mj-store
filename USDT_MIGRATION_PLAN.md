# USDT Pricing — Canonicalization Plan (Phase 1 Preparation)

**Goal:** make USDT rate/fee **owned by the canonical payment-method configuration**, so the canonical checkout no longer depends on legacy `store_settings`. **No deletions. No customer-visible behavior change. Plan only — awaiting approval.**

---

## 1. Current state (verified)

USDT pricing today lives in **`store_settings`** (`usdt_rate_egp`, `usdt_fee_pct`; live values **50** and **3**).

**Read path (canonical flow):**
1. `components/cart/PaymentModal.tsx:177-182` fetches `GET /api/settings` and parses `usdt_rate_egp`/`usdt_fee_pct`.
2. Computes the USDT amount client-side: `PaymentModal.tsx:108-110` → `Math.ceil((subtotal / rate) * (1 + fee/100) * 100)/100`.
3. Sends `usdt_rate` + `usdt_fee_pct` in the body to `POST /api/checkout` (`:305-306`).
4. `api/checkout/route.ts:44-45,177-178` stores those **client-supplied** values onto the order snapshot (`orders.usdt_rate`, `orders.usdt_fee_pct`). No server recompute.

**Editing:** `app/admin/settings/page.tsx` (legacy surface) → `POST /api/admin/settings` → `store_settings`.

**Canonical USDT method identity:** `isUsdt(method)` = `method.slug` contains `"usdt"` (`PaymentModal.tsx:40-42`). Live row: `payment_methods` "USDT (BEP20)".

**Gap:** `payment_methods` has no rate/fee field (columns observed: `slug, name, is_active, rotation_mode, account_value, account_label, qr_image_url, active_account_id, theme_color, icon_url, is_featured, category_id, instruction_blocks`). There is no `config`/`pricing` column yet.

---

## 2. Target design

USDT rate + fee become attributes of the **canonical USDT `payment_methods` row**, surfaced through the existing `/api/payment-methods` response, consumed by `PaymentModal`, and read **server-side** by `/api/checkout`.

**Schema (additive, non-destructive):** add two nullable columns to `payment_methods`:
- `usdt_rate_egp numeric` (EGP per 1 USDT)
- `usdt_fee_pct numeric`

> Alternative: a single `pricing jsonb` column. Recommendation: **two typed numeric columns** — simplest, queryable, only meaningful on the USDT method (null elsewhere). No new table → **no third system**.

---

## 3. Migration path (each step shippable, behavior-preserving)

**Step A — Schema + backfill (additive migration, manual apply)**
- `ALTER TABLE payment_methods ADD COLUMN IF NOT EXISTS usdt_rate_egp numeric, ADD COLUMN IF NOT EXISTS usdt_fee_pct numeric;`
- Backfill the canonical USDT method from current `store_settings`:
  `UPDATE payment_methods SET usdt_rate_egp = 50, usdt_fee_pct = 3 WHERE slug ILIKE '%usdt%';`
  (Values read live: `usdt_rate_egp=50`, `usdt_fee_pct=3`.)
- **No reads change yet** → zero behavior change.

**Step B — Surface on the canonical API/normalizer**
- Include `usdt_rate_egp`/`usdt_fee_pct` in `GET /api/payment-methods` and the method normalizer (`app/lib/payment/methods.ts` / `normalizePaymentMethod`) so the method object carries them.

**Step C — Switch the canonical READ path (dual-source, safe)**
- `PaymentModal`: read rate/fee from the **selected method object**; if null, **fall back to `/api/settings`** (so nothing breaks if a method row isn't backfilled). Same compute, same display → identical totals.
- `/api/checkout`: read rate/fee from the **USDT method row server-side** (authoritative); fall back to the request body only if the column is null. Continue snapshotting onto `orders.usdt_rate`/`usdt_fee_pct`. *(Bonus: removes the current client-trust of pricing — but the number is unchanged, so no customer-visible difference.)*

**Step D — Move the admin editor into canonical (later, separate approval)**
- Add USDT rate/fee editing to `/admin/payment-methods` (edit the USDT method).
- Keep `/admin/settings` USDT editor working until cutover (both write the same logical value; document precedence: method row wins once Step C ships).

**Step E — Independence achieved (gate for the deletion phase)**
- Once Steps B–C ship and the USDT method is backfilled, the **canonical flow no longer needs `/api/settings`** for pricing. `store_settings.usdt_rate_egp/usdt_fee_pct` become legacy-only and are safe to retire in the later deletion phase (out of scope here).

---

## 4. Backfill data required
- Only one row: the canonical USDT method (`slug ILIKE '%usdt%'`) ← `usdt_rate_egp=50`, `usdt_fee_pct=3` from `store_settings`.
- Historical orders already carry frozen `usdt_rate`/`usdt_fee_pct` (snapshot) → **no order backfill needed**; `app/admin/orders/page.tsx` keeps reading the per-order snapshot.

## 5. "Canonical operates independently from legacy store_settings" — checklist
- [ ] `payment_methods.usdt_rate_egp/usdt_fee_pct` populated for the USDT method.
- [ ] `/api/payment-methods` returns them.
- [ ] `PaymentModal` computes USDT from the method (settings only as fallback).
- [ ] `/api/checkout` reads rate/fee from the method row (body only as fallback).
- [ ] Grep shows no **canonical** path reading `usdt_rate_egp`/`usdt_fee_pct` from `/api/settings` (only legacy `/checkout` does).

## 6. No-behavior-change guarantees
- Same rate (50) and fee (3) preserved via backfill → identical USDT totals and on-screen breakdown (`PaymentModal.tsx:453`, `:691`).
- Fallback to `/api/settings`/body during transition → no failure if a row is unbackfilled.
- Legacy `/checkout` + `/api/create-order` untouched and keep using `store_settings` until the separate deletion phase.

## 7. Verification (after Steps A–C, before approving deletion)
- `npx tsc --noEmit` + `npm run build` green.
- Live: cart → USDT method → amount equals `ceil(subtotal/50 * 1.03, 2)` (unchanged); order row stores rate=50/fee=3.
- Temporarily change the **method row** rate → PaymentModal + checkout reflect it (proves ownership moved); revert.
- Confirm `store_settings` USDT values are no longer required by the canonical flow.

## 8. Rollback
- Steps B–D are code → revert via git.
- Step A is additive only (new nullable columns) → harmless to leave; or `DROP COLUMN` to fully revert.

---

**Deliverables produced:** `PAYMENT_CONSOLIDATION_REPORT.md`, `USDT_MIGRATION_PLAN.md`. **No code, routes, APIs, pages, tables, or migrations were changed.** Awaiting approval before implementation.
