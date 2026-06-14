-- ╔══════════════════════════════════════════════════════════════════════════╗
-- ║  Payment System V2 — Phase 3: Analytics aggregation                     ║
-- ║  Migration 20260637_payment_analytics                                    ║
-- ╚══════════════════════════════════════════════════════════════════════════╝
-- DB-side aggregation so analytics stay accurate beyond Supabase's 1000-row
-- select cap and never ship raw orders to the client. Read-only. Safe to re-run.

BEGIN;

-- Per-method order + revenue aggregates. Matches both V2 orders (payment_method_id)
-- and legacy orders (payment_method slug). Revenue = sum of COMPLETED orders.
CREATE OR REPLACE FUNCTION public.payment_method_analytics()
RETURNS TABLE (
  method_id       UUID,
  method_slug     TEXT,
  orders_count    BIGINT,
  completed_count BIGINT,
  revenue         NUMERIC
)
LANGUAGE sql
SECURITY DEFINER
AS $$
  SELECT
    pm.id,
    pm.slug,
    COUNT(o.id),
    COUNT(o.id) FILTER (WHERE o.status = 'Completed'),
    COALESCE(SUM(o.price) FILTER (WHERE o.status = 'Completed'), 0)
  FROM public.payment_methods pm
  LEFT JOIN public.orders o
    ON o.payment_method_id = pm.id
    OR (o.payment_method_id IS NULL AND o.payment_method = pm.slug)
  GROUP BY pm.id, pm.slug;
$$;

COMMIT;
