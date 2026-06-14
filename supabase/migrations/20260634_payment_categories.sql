-- ╔══════════════════════════════════════════════════════════════════════════╗
-- ║  Payment System V2 — Phase 1: Categories layer                          ║
-- ║  Migration 20260634_payment_categories                                   ║
-- ╚══════════════════════════════════════════════════════════════════════════╝
-- Adds a Category → Method hierarchy + smart-sort fields.
-- Fully backward compatible: category_id is nullable, existing methods keep working.
-- Safe to re-run (idempotent).

BEGIN;

-- ─── 1. payment_categories ────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.payment_categories (
  id           UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  name         TEXT        NOT NULL,
  slug         TEXT        UNIQUE NOT NULL,
  description  TEXT,
  icon         TEXT        NOT NULL DEFAULT '💳',  -- emoji | lucide name | image URL
  color        TEXT        NOT NULL DEFAULT '#a855f7',
  sort_order   INTEGER     NOT NULL DEFAULT 0,
  is_active    BOOLEAN     NOT NULL DEFAULT true,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_payment_categories_active_sort
  ON public.payment_categories (is_active, sort_order);

-- updated_at trigger (shared helper already created by RBAC migration)
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS payment_categories_updated_at ON public.payment_categories;
CREATE TRIGGER payment_categories_updated_at
  BEFORE UPDATE ON public.payment_categories
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ─── 2. Extend payment_methods ────────────────────────────────────────────────
ALTER TABLE public.payment_methods
  ADD COLUMN IF NOT EXISTS category_id     UUID REFERENCES public.payment_categories(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS usage_count     INTEGER     NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS last_success_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_payment_methods_category ON public.payment_methods (category_id);

-- ─── 3. RLS: authenticated read; writes via service role only ─────────────────
ALTER TABLE public.payment_categories ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "authenticated_read_payment_categories" ON public.payment_categories;
CREATE POLICY "authenticated_read_payment_categories"
  ON public.payment_categories FOR SELECT TO authenticated USING (true);

-- ─── 4. Seed default categories ───────────────────────────────────────────────
INSERT INTO public.payment_categories (name, slug, description, icon, color, sort_order, is_active) VALUES
  ('Wallets',                'wallets',       'Mobile wallets and instant transfers', '📱', '#ef4444', 1, true),
  ('Crypto',                 'crypto',        'Cryptocurrency payments',              '🪙', '#f59e0b', 2, true),
  ('Bank Transfer',          'bank_transfer', 'Direct bank transfers',                '🏦', '#3b82f6', 3, true),
  ('Gift Cards',             'gift_cards',    'Prepaid and gift cards',               '🎁', '#ec4899', 4, true),
  ('International Payments',  'international',  'Global payment options',               '🌍', '#10b981', 5, true),
  ('Local Payments',         'local',         'Local payment options',                '📍', '#8b5cf6', 6, true)
ON CONFLICT (slug) DO NOTHING;

-- ─── 4b. Atomic usage increment (popularity + smart sorting) ──────────────────
CREATE OR REPLACE FUNCTION public.increment_payment_method_usage(method_id UUID)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
AS $$
  UPDATE public.payment_methods
  SET usage_count     = usage_count + 1,
      last_success_at = now()
  WHERE id = method_id;
$$;

-- ─── 5. Assign existing methods to sensible categories (only if unassigned) ───
UPDATE public.payment_methods pm
SET category_id = c.id
FROM public.payment_categories c
WHERE pm.category_id IS NULL
  AND (
    (c.slug = 'wallets' AND pm.slug IN ('vodafone', 'instapay'))
    OR (c.slug = 'crypto'  AND pm.slug LIKE 'usdt%')
  );

COMMIT;
