-- ╔══════════════════════════════════════════════════════════════════════════╗
-- ║  Payment System V2 — Phase 2: Multi-wallet accounts + rotation          ║
-- ║  Migration 20260636_payment_method_accounts                              ║
-- ╚══════════════════════════════════════════════════════════════════════════╝
-- Each payment method can hold multiple accounts (wallets). The system picks
-- one per order using the method's rotation_mode. Fully backward compatible:
-- methods with no accounts keep using their own account_value.
-- Safe to re-run (idempotent).

BEGIN;

-- ─── 1. payment_method_accounts ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.payment_method_accounts (
  id             UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
  method_id      UUID          NOT NULL REFERENCES public.payment_methods(id) ON DELETE CASCADE,
  label          TEXT          NOT NULL DEFAULT 'Account',
  account_value  TEXT          NOT NULL,
  qr_image_url   TEXT,
  is_active      BOOLEAN       NOT NULL DEFAULT true,
  sort_order     INTEGER       NOT NULL DEFAULT 0,
  orders_count   INTEGER       NOT NULL DEFAULT 0,
  total_received NUMERIC(14,2) NOT NULL DEFAULT 0,
  last_used_at   TIMESTAMPTZ,
  created_at     TIMESTAMPTZ   NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ   NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_pma_method   ON public.payment_method_accounts (method_id, is_active, sort_order);
CREATE INDEX IF NOT EXISTS idx_pma_rotation ON public.payment_method_accounts (method_id, is_active, last_used_at NULLS FIRST);

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END;
$$;

DROP TRIGGER IF EXISTS pma_updated_at ON public.payment_method_accounts;
CREATE TRIGGER pma_updated_at
  BEFORE UPDATE ON public.payment_method_accounts
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ─── 2. Rotation config on payment_methods ────────────────────────────────────
ALTER TABLE public.payment_methods
  ADD COLUMN IF NOT EXISTS rotation_mode     TEXT NOT NULL DEFAULT 'manual', -- manual|round_robin|random|least_used
  ADD COLUMN IF NOT EXISTS active_account_id UUID REFERENCES public.payment_method_accounts(id) ON DELETE SET NULL;

-- ─── 3. RLS ───────────────────────────────────────────────────────────────────
ALTER TABLE public.payment_method_accounts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "authenticated_read_pma" ON public.payment_method_accounts;
CREATE POLICY "authenticated_read_pma"
  ON public.payment_method_accounts FOR SELECT TO authenticated USING (true);

-- ─── 4. Atomic per-account usage recorder ─────────────────────────────────────
CREATE OR REPLACE FUNCTION public.record_payment_account_usage(account_id UUID, amount NUMERIC)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
AS $$
  UPDATE public.payment_method_accounts
  SET orders_count   = orders_count + 1,
      total_received = total_received + COALESCE(amount, 0),
      last_used_at   = now()
  WHERE id = account_id;
$$;

-- ─── 5. Seed: migrate each method's single account_value into an account row ───
INSERT INTO public.payment_method_accounts (method_id, label, account_value, qr_image_url, is_active, sort_order)
  SELECT pm.id,
         COALESCE(NULLIF(pm.account_label, ''), 'Account 1'),
         pm.account_value,
         pm.qr_image_url,
         true,
         1
  FROM public.payment_methods pm
  WHERE pm.account_value IS NOT NULL
    AND pm.account_value <> ''
    AND NOT EXISTS (
      SELECT 1 FROM public.payment_method_accounts a WHERE a.method_id = pm.id
    );

COMMIT;
