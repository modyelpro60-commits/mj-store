-- ╔══════════════════════════════════════════════════════════════════════════╗
-- ║  Loyalty Phase 2 — VIP tiers                                            ║
-- ║  Migration 20260640_vip_tier                                             ║
-- ╚══════════════════════════════════════════════════════════════════════════╝
-- Manually-assigned VIP tiers: 'vip' | 'trusted' | 'verified' (NULL = none).
-- The legacy boolean vip_status (from 20260635) is left intact for compat.
-- Safe to re-run.

BEGIN;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS vip_tier TEXT;  -- NULL | 'vip' | 'trusted' | 'verified'

-- Backfill: anyone already flagged vip_status = true becomes a 'vip' tier.
UPDATE public.profiles
SET vip_tier = 'vip'
WHERE vip_tier IS NULL AND vip_status = true;

COMMIT;
