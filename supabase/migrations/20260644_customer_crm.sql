-- ─── Customer CRM ────────────────────────────────────────────────────────────
-- Adds:
--   1. username column to profiles (nullable unique, used by Phase 2 public profiles)
--   2. customer_notes  — staff-only internal notes per customer
--   3. customer_tags   — staff-managed labels per customer
-- ─────────────────────────────────────────────────────────────────────────────

BEGIN;

-- ── 1. Username on profiles ──────────────────────────────────────────────────
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS username text;

-- Case-insensitive unique index (partial — only when set)
CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_username_ci
  ON public.profiles (lower(username))
  WHERE username IS NOT NULL;

-- ── 2. Customer internal notes ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.customer_notes (
  id          bigint      PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  customer_id uuid        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  staff_id    uuid        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  body        text        NOT NULL CHECK (char_length(body) BETWEEN 1 AND 2000),
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_customer_notes_customer
  ON public.customer_notes(customer_id, created_at DESC);

ALTER TABLE public.customer_notes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "notes_staff_all" ON public.customer_notes;
CREATE POLICY "notes_staff_all" ON public.customer_notes FOR ALL
  USING (EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid()
      AND role IN ('owner','admin','moderator','helper')
  ));

-- ── 3. Customer tags ─────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.customer_tags (
  id          bigint      PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  customer_id uuid        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  tag         text        NOT NULL CHECK (char_length(tag) BETWEEN 1 AND 50),
  color       text        NOT NULL DEFAULT 'purple'
    CHECK (color IN ('purple','blue','green','amber','red','pink','cyan','orange')),
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (customer_id, tag)
);

CREATE INDEX IF NOT EXISTS idx_customer_tags_customer
  ON public.customer_tags(customer_id);

ALTER TABLE public.customer_tags ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tags_staff_all" ON public.customer_tags;
CREATE POLICY "tags_staff_all" ON public.customer_tags FOR ALL
  USING (EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid()
      AND role IN ('owner','admin','moderator','helper')
  ));

COMMIT;
