-- ╔══════════════════════════════════════════════════════════════════════════╗
-- ║  Loyalty — DB-configurable level thresholds                             ║
-- ║  Migration 20260642_loyalty_thresholds                                   ║
-- ╚══════════════════════════════════════════════════════════════════════════╝
-- Levels are based on COMPLETED orders only. Thresholds live here so admins can
-- tune them without code changes. Levels are computed (never stored on profiles),
-- so changing a threshold safely re-levels every user. Safe to re-run.

BEGIN;

CREATE TABLE IF NOT EXISTS public.loyalty_thresholds (
  level_key            TEXT        PRIMARY KEY,
  min_completed_orders INTEGER     NOT NULL DEFAULT 0,
  sort_order           INTEGER     NOT NULL DEFAULT 0,
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO public.loyalty_thresholds (level_key, min_completed_orders, sort_order) VALUES
  ('bronze',   0,   1),
  ('silver',   5,   2),
  ('gold',     15,  3),
  ('platinum', 30,  4),
  ('diamond',  60,  5),
  ('elite',    100, 6)
ON CONFLICT (level_key) DO NOTHING;

ALTER TABLE public.loyalty_thresholds ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "authenticated_read_loyalty_thresholds" ON public.loyalty_thresholds;
CREATE POLICY "authenticated_read_loyalty_thresholds"
  ON public.loyalty_thresholds FOR SELECT TO authenticated USING (true);

COMMIT;
