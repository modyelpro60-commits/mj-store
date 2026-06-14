-- ╔══════════════════════════════════════════════════════════════════════════╗
-- ║  Future-Ready Foundations (schema scaffolding only — no UI yet)          ║
-- ║  Migration 20260635_loyalty_foundations                                  ║
-- ╚══════════════════════════════════════════════════════════════════════════╝
-- Lays the data foundation for: Customer Levels, VIP Status, Reputation,
-- Referral hooks, Top Customers Leaderboard, and Support Tickets.
-- Nothing here is wired into UI — it exists so future phases have a home.
-- Fully backward compatible. Safe to re-run.

BEGIN;

-- ─── 1. Loyalty / reputation / referral columns on profiles ───────────────────
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS customer_level    TEXT        NOT NULL DEFAULT 'bronze', -- bronze|silver|gold|platinum|diamond
  ADD COLUMN IF NOT EXISTS vip_status        BOOLEAN     NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS reputation_points INTEGER     NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS referral_code     TEXT,
  ADD COLUMN IF NOT EXISTS referred_by       UUID        REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS total_spent       NUMERIC(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS orders_count      INTEGER     NOT NULL DEFAULT 0;

-- referral_code is unique when present
CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_referral_code
  ON public.profiles (referral_code) WHERE referral_code IS NOT NULL;

-- Leaderboard query support (top customers by spend / reputation)
CREATE INDEX IF NOT EXISTS idx_profiles_total_spent ON public.profiles (total_spent DESC);
CREATE INDEX IF NOT EXISTS idx_profiles_reputation  ON public.profiles (reputation_points DESC);

-- ─── 2. Support tickets (foundation) ──────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.support_tickets (
  id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID        NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  subject     TEXT        NOT NULL,
  body        TEXT,
  status      TEXT        NOT NULL DEFAULT 'open',     -- open|pending|resolved|closed
  priority    TEXT        NOT NULL DEFAULT 'normal',   -- low|normal|high|urgent
  assigned_to UUID        REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_support_tickets_user   ON public.support_tickets (user_id);
CREATE INDEX IF NOT EXISTS idx_support_tickets_status ON public.support_tickets (status);

DROP TRIGGER IF EXISTS support_tickets_updated_at ON public.support_tickets;
CREATE TRIGGER support_tickets_updated_at
  BEFORE UPDATE ON public.support_tickets
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ─── 3. Reputation events (foundation — append-only ledger) ───────────────────
CREATE TABLE IF NOT EXISTS public.reputation_events (
  id         UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    UUID        NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  delta      INTEGER     NOT NULL,
  reason     TEXT        NOT NULL,    -- 'order_completed' | 'referral' | 'manual' | ...
  metadata   JSONB       DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_reputation_events_user ON public.reputation_events (user_id, created_at DESC);

COMMIT;
