-- ─── Security: rate-limit event log ──────────────────────────────────────────
-- Backs per-IP / per-identifier rate limiting for OTP send, OTP verify, login,
-- and password reset. Additive only.
--
-- MANUAL MIGRATION: apply via the Supabase dashboard SQL editor.
-- The rate-limit helper FAILS OPEN (logs a warning) if this table is absent, so
-- nothing breaks before it is applied — but per-IP limits are only enforced once
-- it exists. (Per-email OTP cooldown also works without it, via otp_verifications.)
-- ─────────────────────────────────────────────────────────────────────────────

BEGIN;

CREATE TABLE IF NOT EXISTS public.rate_limit_events (
  id         bigint      PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  bucket     text        NOT NULL,   -- e.g. 'otp_send:ip' | 'login:email'
  identifier text        NOT NULL,   -- the IP or email being limited
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_rate_limit_events_lookup
  ON public.rate_limit_events (bucket, identifier, created_at DESC);

-- Service-role only (routes use the service client, which bypasses RLS).
ALTER TABLE public.rate_limit_events ENABLE ROW LEVEL SECURITY;

COMMIT;
