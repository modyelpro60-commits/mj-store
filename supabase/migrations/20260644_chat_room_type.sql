-- ─── Chat: explicit room_type discriminator (support vs order) ────────────────
-- Reuses the existing chat_rooms / chat_messages tables. No table split.
--   room_type = 'order'   when the room belongs to an order (order_ref set)
--   room_type = 'support' otherwise (the global support chat)
-- A trigger keeps room_type in sync with order_ref automatically, so existing
-- and future code paths never have to set it by hand.
--
-- MANUAL MIGRATION: apply via the Supabase dashboard SQL editor. Additive only.
-- ─────────────────────────────────────────────────────────────────────────────

BEGIN;

ALTER TABLE public.chat_rooms
  ADD COLUMN IF NOT EXISTS room_type text NOT NULL DEFAULT 'support'
    CHECK (room_type IN ('support', 'order'));

-- Backfill from order_ref.
UPDATE public.chat_rooms
SET room_type = CASE WHEN order_ref IS NOT NULL THEN 'order' ELSE 'support' END;

CREATE INDEX IF NOT EXISTS idx_chat_rooms_type_user
  ON public.chat_rooms (room_type, user_id);

-- Keep room_type synced with order_ref on every insert/update.
CREATE OR REPLACE FUNCTION public.sync_chat_room_type()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.room_type := CASE WHEN NEW.order_ref IS NOT NULL THEN 'order' ELSE 'support' END;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_chat_room_type ON public.chat_rooms;
CREATE TRIGGER trg_sync_chat_room_type
  BEFORE INSERT OR UPDATE OF order_ref ON public.chat_rooms
  FOR EACH ROW EXECUTE FUNCTION public.sync_chat_room_type();

COMMIT;
