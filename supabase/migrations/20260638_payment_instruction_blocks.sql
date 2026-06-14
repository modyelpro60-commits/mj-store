-- ╔══════════════════════════════════════════════════════════════════════════╗
-- ║  Payment System V2 — Phase 4: Rich instruction blocks                   ║
-- ║  Migration 20260638_payment_instruction_blocks                           ║
-- ╚══════════════════════════════════════════════════════════════════════════╝
-- Upgrades flat string instructions to typed instruction blocks
-- (text/warning/success/info/qr/image/video/link). Backward compatible:
-- the legacy `instructions` string[] column is preserved and used as a fallback.
-- Safe to re-run (idempotent).

BEGIN;

ALTER TABLE public.payment_methods
  ADD COLUMN IF NOT EXISTS instruction_blocks JSONB NOT NULL DEFAULT '[]'::jsonb;

-- Migrate existing string instructions into text blocks (only when empty).
UPDATE public.payment_methods pm
SET instruction_blocks = (
  SELECT COALESCE(
    jsonb_agg(jsonb_build_object('type', 'text', 'content', elem)),
    '[]'::jsonb
  )
  FROM jsonb_array_elements_text(pm.instructions) AS elem
)
WHERE (pm.instruction_blocks IS NULL OR pm.instruction_blocks = '[]'::jsonb)
  AND pm.instructions IS NOT NULL
  AND jsonb_typeof(pm.instructions) = 'array'
  AND jsonb_array_length(pm.instructions) > 0;

COMMIT;
