-- ╔══════════════════════════════════════════════════════════════════════════╗
-- ║  Loyalty Phase 1 — Customer order stats aggregation                     ║
-- ║  Migration 20260639_customer_stats                                       ║
-- ╚══════════════════════════════════════════════════════════════════════════╝
-- DB-side per-customer aggregation (orders, completed, spent, last order) from
-- existing order history. Read-only, avoids the 1000-row select cap. Safe to re-run.

BEGIN;

CREATE OR REPLACE FUNCTION public.customer_order_stats()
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
  GROUP BY o.user_id;
$$;

COMMIT;
