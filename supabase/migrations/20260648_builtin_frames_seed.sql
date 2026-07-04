-- ─── Built-in Avatar Frames seed ─────────────────────────────────────────────
-- Seeds the code-rendered (SVG/CSS) frame definitions so they appear in the
-- admin Frames page ready to assign, and wires sensible default assignments by
-- loyalty tier + VIP so frames are visible across the site immediately.
--
-- These frames have NO image_url — components/ui/AvatarFrame.tsx renders them
-- from their slug. Admins can still upload an image to any frame later, or
-- re-point assignments. Fully idempotent.
-- ─────────────────────────────────────────────────────────────────────────────

BEGIN;

-- 1) Frame definitions (slug must match BUILTIN_FRAMES in AvatarFrame.tsx)
INSERT INTO public.frames (name, slug, description, frame_type, category, rarity, sort_order)
VALUES
  ('Bronze Ring',   'bronze-ring',   'Bronze loyalty frame',        'static',   'loyalty', 'common',    10),
  ('Silver Ring',   'silver-ring',   'Silver loyalty frame',        'static',   'loyalty', 'common',    20),
  ('Gold Ring',     'gold-ring',     'Gold loyalty frame',          'static',   'loyalty', 'rare',      30),
  ('Platinum Ring', 'platinum-ring', 'Platinum loyalty frame',      'animated', 'loyalty', 'epic',      40),
  ('Diamond Ring',  'diamond-ring',  'Diamond loyalty frame',       'animated', 'loyalty', 'epic',      50),
  ('Elite Aura',    'elite-aura',    'Elite loyalty frame',         'animated', 'loyalty', 'legendary', 60),
  ('VIP Aura',      'vip-aura',      'VIP members frame',           'animated', 'vip',     'legendary', 70),
  ('Neon Pulse',    'neon-pulse',    'Neon special frame',          'animated', 'special', 'epic',      80),
  ('Purple Glow',   'glow',          'Simple purple glow frame',    'static',   'special', 'common',    90)
ON CONFLICT (slug) DO NOTHING;

-- 2) Default rule assignments (loyalty tier → frame, VIP → frame).
--    UNIQUE(assignment_type, assignment_key) makes these idempotent.
INSERT INTO public.frame_assignments (frame_id, assignment_type, assignment_key)
SELECT f.id, v.atype, v.akey
FROM (VALUES
  ('bronze-ring',   'loyalty', 'bronze'),
  ('silver-ring',   'loyalty', 'silver'),
  ('gold-ring',     'loyalty', 'gold'),
  ('platinum-ring', 'loyalty', 'platinum'),
  ('diamond-ring',  'loyalty', 'diamond'),
  ('elite-aura',    'loyalty', 'elite'),
  ('vip-aura',      'vip',     'vip')
) AS v(slug, atype, akey)
JOIN public.frames f ON f.slug = v.slug
ON CONFLICT (assignment_type, assignment_key) DO NOTHING;

COMMIT;
