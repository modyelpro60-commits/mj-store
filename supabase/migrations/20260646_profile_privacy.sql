-- ─── Profile Privacy Settings ──────────────────────────────────────────────────
-- Adds profile_privacy JSONB column to profiles.
-- Controls what is visible on the public /profile/[username] page.
-- Defaults: everything enabled (opt-out model).
-- ─────────────────────────────────────────────────────────────────────────────

BEGIN;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS profile_privacy jsonb NOT NULL DEFAULT
    '{"show_orders_count":true,"show_total_spent":true,"show_reviews":true,"show_recent_purchases":true}'::jsonb;

-- Backfill existing rows that may have NULL (won't happen due to DEFAULT NOT NULL, but safety net)
UPDATE public.profiles
SET profile_privacy = '{"show_orders_count":true,"show_total_spent":true,"show_reviews":true,"show_recent_purchases":true}'::jsonb
WHERE profile_privacy IS NULL;

COMMIT;
