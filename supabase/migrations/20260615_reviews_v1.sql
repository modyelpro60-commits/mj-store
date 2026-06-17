-- ─── Reviews V1 ───────────────────────────────────────────────────────────────
-- Extends the existing public.product_reviews table with the minimal fields
-- required by Reviews V1:
--   • order_id          → links a review to the completed order that earned it
--   • verified_purchase → always true in V1 (every review requires a completed order)
--   • updated_at        → bookkeeping
--
-- Also enforces "one review per customer per product" and ensures the
-- lookup indexes exist.
--
-- The review text continues to live in the existing `comment` column.
--
-- MANUAL MIGRATION: apply via the Supabase dashboard SQL editor.
-- Every statement is idempotent / guarded so it is safe to re-run.
-- ─────────────────────────────────────────────────────────────────────────────

BEGIN;

-- ── 1. New columns ───────────────────────────────────────────────────────────
ALTER TABLE public.product_reviews
  ADD COLUMN IF NOT EXISTS order_id          bigint,
  ADD COLUMN IF NOT EXISTS verified_purchase boolean    NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS updated_at        timestamptz NOT NULL DEFAULT now();

-- ── 2. Foreign key: order_id → orders(id) ────────────────────────────────────
--    ON DELETE SET NULL keeps the review even if the order row is removed.
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname  = 'product_reviews_order_id_fkey'
      AND conrelid = 'public.product_reviews'::regclass
  ) THEN
    ALTER TABLE public.product_reviews
      ADD CONSTRAINT product_reviews_order_id_fkey
      FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE SET NULL;
  END IF;
END $$;

-- ── 3. Lookup indexes (idempotent) ───────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_product_reviews_user_id    ON public.product_reviews(user_id);
CREATE INDEX IF NOT EXISTS idx_product_reviews_product_id ON public.product_reviews(product_id);

-- ── 4. One review per customer per product ───────────────────────────────────
--    De-duplicate any pre-existing rows (keep the most recent) before adding
--    the unique index.
DELETE FROM public.product_reviews a
USING public.product_reviews b
WHERE a.user_id    = b.user_id
  AND a.product_id = b.product_id
  AND a.id < b.id;

CREATE UNIQUE INDEX IF NOT EXISTS uniq_product_reviews_user_product
  ON public.product_reviews(user_id, product_id);

COMMIT;
