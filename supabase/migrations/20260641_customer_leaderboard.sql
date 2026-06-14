-- ╔══════════════════════════════════════════════════════════════════════════╗
-- ║  Loyalty Phase 3 — Top Customers leaderboard aggregation                ║
-- ║  Migration 20260641_customer_leaderboard                                 ║
-- ╚══════════════════════════════════════════════════════════════════════════╝
-- Per-customer aggregation with an optional time window (for monthly vs all-time).
-- Read-only, DB-side (no 1000-row cap). Safe to re-run.

BEGIN;

CREATE OR REPLACE FUNCTION public.customer_leaderboard(p_since TIMESTAMPTZ DEFAULT NULL)
RETURNS TABLE (
  user_id         UUID,
  orders_count    BIGINT,
  completed_count BIGINT,
  total_spent     NUMERIC,
  last_order_at   TIMESTAMPTZ
)
LANGUAGE sql
SECURITY DEFINER
AS $$
  SELECT
    o.user_id,
    COUNT(*),
    COUNT(*) FILTER (WHERE o.status = 'Completed'),
    COALESCE(SUM(o.price) FILTER (WHERE o.status = 'Completed'), 0),
    MAX(o.created_at)
  FROM public.orders o
  WHERE o.user_id IS NOT NULL
    AND (p_since IS NULL OR o.created_at >= p_since)
  GROUP BY o.user_id;
$$;

COMMIT;
