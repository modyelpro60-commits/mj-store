-- ─── Dynamic Role Hierarchy ──────────────────────────────────────────────────
-- Adds an explicit `position` to roles. Higher position = higher authority.
-- A role can only manage / reorder / delete / assign roles STRICTLY BELOW its
-- own position. Owner is always the top of the hierarchy.
--
-- Reuses the existing roles / role_permissions / profiles.role_id RBAC tables.
-- MANUAL MIGRATION: apply via the Supabase dashboard SQL editor. Idempotent.
-- ─────────────────────────────────────────────────────────────────────────────

BEGIN;

ALTER TABLE public.roles
  ADD COLUMN IF NOT EXISTS position integer NOT NULL DEFAULT 0;

-- Backfill positions for the seeded system roles; any other (custom) role that
-- still has position 0 is parked in the middle of the hierarchy.
UPDATE public.roles SET position = CASE slug
  WHEN 'owner'     THEN 100
  WHEN 'admin'     THEN 80
  WHEN 'moderator' THEN 60
  WHEN 'helper'    THEN 40
  WHEN 'user'      THEN 10
  ELSE position
END
WHERE position = 0 OR slug IN ('owner','admin','moderator','helper','user');

-- Anything still at 0 (custom roles created before this migration) → 50.
UPDATE public.roles SET position = 50 WHERE position = 0;

-- Owner must always be strictly the highest.
UPDATE public.roles
SET position = (SELECT COALESCE(MAX(position), 0) + 10 FROM public.roles WHERE slug <> 'owner')
WHERE slug = 'owner'
  AND position <= (SELECT COALESCE(MAX(position), 0) FROM public.roles WHERE slug <> 'owner');

CREATE INDEX IF NOT EXISTS idx_roles_position ON public.roles (position DESC);

COMMIT;
