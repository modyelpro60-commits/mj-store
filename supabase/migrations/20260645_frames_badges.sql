-- ─── Frame & Badge System ─────────────────────────────────────────────────────
-- Creates:
--   frames            — frame image definitions
--   frame_assignments — rule-based frame→(loyalty|vip|role) assignments
--   user_frames       — per-user frame override (highest priority)
--   badges            — badge definitions
--   user_badges       — badge→user assignments
--   storage buckets   — "frames" and "badges" (public)
-- ─────────────────────────────────────────────────────────────────────────────

BEGIN;

-- ── Storage buckets ───────────────────────────────────────────────────────────
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('frames', 'frames', true, 5242880,
   ARRAY['image/png','image/webp','image/gif','image/apng','image/vnd.mozilla.apng']),
  ('badges', 'badges', true, 2097152,
   ARRAY['image/png','image/webp','image/gif','image/svg+xml'])
ON CONFLICT (id) DO NOTHING;

-- Storage RLS: public read, staff write
CREATE POLICY "frames_public_read"  ON storage.objects FOR SELECT USING (bucket_id = 'frames');
CREATE POLICY "badges_public_read"  ON storage.objects FOR SELECT USING (bucket_id = 'badges');

CREATE POLICY "frames_staff_upload" ON storage.objects FOR INSERT
  WITH CHECK (
    bucket_id = 'frames' AND
    EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role IN ('owner','admin','moderator'))
  );
CREATE POLICY "frames_staff_delete" ON storage.objects FOR DELETE
  USING (
    bucket_id = 'frames' AND
    EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role IN ('owner','admin','moderator'))
  );

CREATE POLICY "badges_staff_upload" ON storage.objects FOR INSERT
  WITH CHECK (
    bucket_id = 'badges' AND
    EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role IN ('owner','admin','moderator'))
  );
CREATE POLICY "badges_staff_delete" ON storage.objects FOR DELETE
  USING (
    bucket_id = 'badges' AND
    EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role IN ('owner','admin','moderator'))
  );

-- ── Frames ────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.frames (
  id           bigint      PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  name         text        NOT NULL CHECK (char_length(name) BETWEEN 1 AND 100),
  slug         text        NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9-]+$'),
  description  text,
  image_url    text,
  preview_url  text,
  frame_type   text        NOT NULL DEFAULT 'static'
               CHECK (frame_type IN ('static','animated')),
  category     text        NOT NULL DEFAULT 'special',
  rarity       text        NOT NULL DEFAULT 'common'
               CHECK (rarity IN ('common','rare','epic','legendary')),
  is_active    boolean     NOT NULL DEFAULT true,
  sort_order   integer     NOT NULL DEFAULT 0,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_frames_active_sort
  ON public.frames (is_active, sort_order);

-- Rule-based frame assignments: loyalty level, VIP tier, or role
-- Only ONE frame per (type, key) — e.g. only one frame for "bronze" loyalty
CREATE TABLE IF NOT EXISTS public.frame_assignments (
  id               bigint      PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  frame_id         bigint      NOT NULL REFERENCES public.frames(id) ON DELETE CASCADE,
  assignment_type  text        NOT NULL CHECK (assignment_type IN ('loyalty','vip','role')),
  assignment_key   text        NOT NULL,  -- 'bronze'|'silver'|'vip'|'admin' etc.
  created_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (assignment_type, assignment_key)
);

-- Per-user frame override (highest priority — trumps all rules)
CREATE TABLE IF NOT EXISTS public.user_frames (
  user_id      uuid        PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  frame_id     bigint      REFERENCES public.frames(id) ON DELETE SET NULL,
  assigned_by  uuid        REFERENCES auth.users(id) ON DELETE SET NULL,
  assigned_at  timestamptz NOT NULL DEFAULT now()
);

-- ── Badges ────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.badges (
  id          bigint      PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  name        text        NOT NULL CHECK (char_length(name) BETWEEN 1 AND 100),
  slug        text        NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9-]+$'),
  icon_url    text,
  description text,
  color       text        NOT NULL DEFAULT '#a855f7',
  is_active   boolean     NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

-- User badge assignments (many-to-many, unique per user+badge)
CREATE TABLE IF NOT EXISTS public.user_badges (
  id          bigint      PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  user_id     uuid        NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  badge_id    bigint      NOT NULL REFERENCES public.badges(id) ON DELETE CASCADE,
  assigned_by uuid        REFERENCES auth.users(id) ON DELETE SET NULL,
  assigned_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, badge_id)
);

CREATE INDEX IF NOT EXISTS idx_user_badges_user
  ON public.user_badges (user_id);

-- ── RLS ───────────────────────────────────────────────────────────────────────

ALTER TABLE public.frames            ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.frame_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_frames       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.badges            ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_badges       ENABLE ROW LEVEL SECURITY;

-- Public read (profile pages need these without auth)
DROP POLICY IF EXISTS "frames_public_read"           ON public.frames;
DROP POLICY IF EXISTS "frame_assignments_public_read" ON public.frame_assignments;
DROP POLICY IF EXISTS "user_frames_public_read"      ON public.user_frames;
DROP POLICY IF EXISTS "badges_public_read"           ON public.badges;
DROP POLICY IF EXISTS "user_badges_public_read"      ON public.user_badges;

CREATE POLICY "frames_public_read"            ON public.frames            FOR SELECT USING (true);
CREATE POLICY "frame_assignments_public_read" ON public.frame_assignments FOR SELECT USING (true);
CREATE POLICY "user_frames_public_read"       ON public.user_frames       FOR SELECT USING (true);
CREATE POLICY "badges_public_read"            ON public.badges            FOR SELECT USING (true);
CREATE POLICY "user_badges_public_read"       ON public.user_badges       FOR SELECT USING (true);

-- Staff write (owner / admin / moderator)
DROP POLICY IF EXISTS "frames_staff_write"            ON public.frames;
DROP POLICY IF EXISTS "frame_assignments_staff_write" ON public.frame_assignments;
DROP POLICY IF EXISTS "user_frames_staff_write"       ON public.user_frames;
DROP POLICY IF EXISTS "badges_staff_write"            ON public.badges;
DROP POLICY IF EXISTS "user_badges_staff_write"       ON public.user_badges;

CREATE POLICY "frames_staff_write" ON public.frames FOR ALL
  USING (EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role IN ('owner','admin','moderator')));

CREATE POLICY "frame_assignments_staff_write" ON public.frame_assignments FOR ALL
  USING (EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role IN ('owner','admin','moderator')));

CREATE POLICY "user_frames_staff_write" ON public.user_frames FOR ALL
  USING (EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role IN ('owner','admin','moderator')));

CREATE POLICY "badges_staff_write" ON public.badges FOR ALL
  USING (EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role IN ('owner','admin','moderator')));

CREATE POLICY "user_badges_staff_write" ON public.user_badges FOR ALL
  USING (EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role IN ('owner','admin','moderator')));

COMMIT;
