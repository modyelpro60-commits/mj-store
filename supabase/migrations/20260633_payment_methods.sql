-- ╔══════════════════════════════════════════════════════════════════════════╗
-- ║  Dynamic Payment Method Manager                                         ║
-- ║  Migration 20260633_payment_methods                                      ║
-- ╚══════════════════════════════════════════════════════════════════════════╝
-- Replaces the hardcoded Vodafone/InstaPay/USDT cards with a fully dynamic,
-- admin-managed table. Safe to re-run (idempotent).

BEGIN;

-- ─── 1. payment_methods table ────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.payment_methods (
  id               UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  name             TEXT        NOT NULL,
  slug             TEXT        UNIQUE NOT NULL,
  description      TEXT,
  type             TEXT        NOT NULL DEFAULT 'manual',   -- 'manual' | 'gateway'
  icon_url         TEXT,
  qr_image_url     TEXT,
  theme_color      TEXT        NOT NULL DEFAULT '#a855f7',
  account_label    TEXT,
  account_value    TEXT,
  instructions     JSONB       NOT NULL DEFAULT '[]'::jsonb, -- string[]
  requires_receipt BOOLEAN     NOT NULL DEFAULT true,
  is_active        BOOLEAN     NOT NULL DEFAULT true,
  is_featured      BOOLEAN     NOT NULL DEFAULT false,
  sort_order       INTEGER     NOT NULL DEFAULT 0,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_payment_methods_active_sort
  ON public.payment_methods (is_active, sort_order);

-- ─── 2. updated_at trigger (reuse / (re)create the shared helper) ─────────────
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS payment_methods_updated_at ON public.payment_methods;
CREATE TRIGGER payment_methods_updated_at
  BEFORE UPDATE ON public.payment_methods
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ─── 3. Optional link on orders (nullable, no data loss) ──────────────────────
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS payment_method_id UUID
    REFERENCES public.payment_methods(id) ON DELETE SET NULL;

-- ─── 4. RLS: anyone authenticated can read; writes via service role only ──────
ALTER TABLE public.payment_methods ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "authenticated_read_payment_methods" ON public.payment_methods;
CREATE POLICY "authenticated_read_payment_methods"
  ON public.payment_methods FOR SELECT TO authenticated USING (true);

-- ─── 5. RBAC permission: manage_payment_methods ───────────────────────────────
-- Only seeded if the permissions table exists (RBAC migration already ran).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables
             WHERE table_schema='public' AND table_name='permissions') THEN

    INSERT INTO public.permissions (key, name, description, category, sort_order)
    VALUES ('manage_payment_methods', 'Manage Payment Methods',
            'Create, edit, enable/disable, reorder, and delete payment methods',
            'Payments', 50)
    ON CONFLICT (key) DO NOTHING;

    -- Grant to Owner and Admin (operational permission, not owner-exclusive)
    INSERT INTO public.role_permissions (role_id, permission_key)
      SELECT r.id, 'manage_payment_methods'
      FROM public.roles r
      WHERE r.slug IN ('owner', 'admin')
    ON CONFLICT DO NOTHING;
  END IF;
END $$;

-- ─── 6. Seed the three existing methods (metadata) ────────────────────────────
INSERT INTO public.payment_methods
  (name, slug, description, type, theme_color, account_label, account_value,
   instructions, requires_receipt, is_active, is_featured, sort_order)
VALUES
  ('Vodafone Cash', 'vodafone', 'Transfer to wallet number', 'manual', '#ef4444',
   'Wallet Number', '',
   '["Open the Vodafone Cash app","Tap Money Transfer","Transfer the amount shown to the number above","Take a screenshot of the receipt"]'::jsonb,
   true, true, false, 1),

  ('InstaPay', 'instapay', 'Transfer via InstaPay', 'manual', '#a855f7',
   'InstaPay Handle', '',
   '["Open InstaPay or your bank app","Transfer the amount shown to the account above","Take a screenshot of the receipt"]'::jsonb,
   true, true, false, 2),

  ('USDT (BEP20)', 'usdt', 'BNB Smart Chain (BEP20)', 'manual', '#f59e0b',
   'USDT Wallet', '',
   '["Open your wallet (Trust Wallet / MetaMask / Binance)","Select the BNB Smart Chain (BEP20) network","Send the exact USDT amount to the address above","Take a screenshot of the transaction"]'::jsonb,
   true, true, true, 3)
ON CONFLICT (slug) DO NOTHING;

-- ─── 7. Carry over live account values + QR from payment_accounts ─────────────
-- Picks the most recently used active account per method so existing numbers
-- are not lost. Only fills empty values (won't overwrite admin edits on re-run).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables
             WHERE table_schema='public' AND table_name='payment_accounts') THEN

    UPDATE public.payment_methods pm
    SET account_value = COALESCE(NULLIF(pm.account_value, ''), pa.value),
        qr_image_url  = COALESCE(pm.qr_image_url, pa.qr_image)
    FROM (
      SELECT DISTINCT ON (method) method, value, qr_image
      FROM public.payment_accounts
      WHERE is_active = true
      ORDER BY method, last_used_at DESC NULLS LAST
    ) pa
    WHERE pm.slug = pa.method
      AND (pm.account_value IS NULL OR pm.account_value = '');
  END IF;
END $$;

COMMIT;
