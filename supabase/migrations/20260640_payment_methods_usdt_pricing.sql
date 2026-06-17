-- ─── Phase 2: USDT pricing owned by the canonical payment method ──────────────
-- Additive ONLY. No drops, no destructive changes.
-- Adds usdt_rate_egp / usdt_fee_pct to payment_methods and backfills the
-- canonical USDT method from the legacy store_settings values.
--
-- MANUAL MIGRATION: apply via the Supabase dashboard SQL editor.
-- The application code reads these columns when present and FALLS BACK to
-- store_settings until this migration is applied — so behavior is identical
-- before and after.
-- ─────────────────────────────────────────────────────────────────────────────

BEGIN;

ALTER TABLE public.payment_methods
  ADD COLUMN IF NOT EXISTS usdt_rate_egp numeric,
  ADD COLUMN IF NOT EXISTS usdt_fee_pct  numeric;

-- Backfill the canonical USDT method from the live store_settings values
-- (do not overwrite if already set). Live values at planning time: 50 / 3.
UPDATE public.payment_methods
SET
  usdt_rate_egp = COALESCE(
    usdt_rate_egp,
    (SELECT NULLIF(value, '')::numeric FROM public.store_settings WHERE key = 'usdt_rate_egp')
  ),
  usdt_fee_pct = COALESCE(
    usdt_fee_pct,
    (SELECT NULLIF(value, '')::numeric FROM public.store_settings WHERE key = 'usdt_fee_pct')
  )
WHERE slug ILIKE '%usdt%';

COMMIT;
