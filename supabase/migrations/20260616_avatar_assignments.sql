-- ─── Avatar Assignment System ────────────────────────────────────────────────
-- Mirrors the Frames rule-based assignment model, but for the BASE avatar image.
-- Admin uploads one avatar per Role / VIP tier / Loyalty level; the system
-- applies it automatically by priority: Role → VIP → Loyalty → Default art.
--
-- NO per-user override, NO uploads by users, NO inventory/marketplace.
-- A single self-contained table holds the image URL directly (no catalog).
--
-- MANUAL MIGRATION: apply via the Supabase dashboard SQL editor.
-- Every statement is idempotent / guarded.
-- ─────────────────────────────────────────────────────────────────────────────

BEGIN;

-- ── Storage bucket (public read, staff write) ────────────────────────────────
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('avatars', 'avatars', true, 5242880,
   ARRAY['image/png','image/webp','image/gif','image/apng','image/vnd.mozilla.apng','image/jpeg'])
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "avatars_public_read"  ON storage.objects;
DROP POLICY IF EXISTS "avatars_staff_upload" ON storage.objects;
DROP POLICY IF EXISTS "avatars_staff_delete" ON storage.objects;

CREATE POLICY "avatars_public_read"  ON storage.objects FOR SELECT USING (bucket_id = 'avatars');
CREATE POLICY "avatars_staff_upload" ON storage.objects FOR INSERT
  WITH CHECK (
    bucket_id = 'avatars' AND
    EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role IN ('owner','admin','moderator'))
  );
CREATE POLICY "avatars_staff_delete" ON storage.objects FOR DELETE
  USING (
    bucket_id = 'avatars' AND
    EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role IN ('owner','admin','moderator'))
  );

-- ── Assignment table ─────────────────────────────────────────────────────────
-- ONE avatar image per (assignment_type, assignment_key).
--   role    : 'owner' | 'admin' | 'moderator' | 'helper'
--   vip     : 'vip'   | 'trusted' | 'verified'
--   loyalty : 'bronze'|'silver'|'gold'|'platinum'|'diamond'|'elite'
CREATE TABLE IF NOT EXISTS public.avatar_assignments (
  id               bigint      PRIMARY KEY GENERATED ALWAYS AS IDENTITY,
  assignment_type  text        NOT NULL CHECK (assignment_type IN ('role','vip','loyalty')),
  assignment_key   text        NOT NULL,
  image_url        text        NOT NULL,
  updated_at       timestamptz NOT NULL DEFAULT now(),
  UNIQUE (assignment_type, assignment_key)
);

-- ── RLS: public read (guest profile/review pages), staff write ───────────────
ALTER TABLE public.avatar_assignments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "avatar_assignments_public_read" ON public.avatar_assignments;
DROP POLICY IF EXISTS "avatar_assignments_staff_write" ON public.avatar_assignments;

CREATE POLICY "avatar_assignments_public_read" ON public.avatar_assignments
  FOR SELECT USING (true);

CREATE POLICY "avatar_assignments_staff_write" ON public.avatar_assignments
  FOR ALL
  USING (EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role IN ('owner','admin','moderator')));

COMMIT;
