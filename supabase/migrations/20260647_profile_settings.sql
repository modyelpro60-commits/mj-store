-- ─── Profile Settings: gender + display-name change cooldown ──────────────────
-- Adds two columns to profiles:
--   • gender           — 'male' | 'female'. Defaults to 'male' for every new
--                        signup automatically (used later for default avatars).
--                        Customer can change it any time from Account → Settings.
--   • name_changed_at  — timestamp of the last display-name (full_name) change.
--                        Used to enforce a 20-day cooldown between name changes.
--                        NULL = never changed → first change is allowed immediately.
-- Idempotent + backfill-safe.
-- ─────────────────────────────────────────────────────────────────────────────

BEGIN;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS gender text NOT NULL DEFAULT 'male'
    CHECK (gender IN ('male','female')),
  ADD COLUMN IF NOT EXISTS name_changed_at timestamptz;

-- Safety net: ensure any pre-existing NULL gender becomes 'male'
UPDATE public.profiles SET gender = 'male' WHERE gender IS NULL;

COMMIT;
