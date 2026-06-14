/**
 * app/lib/supabase.ts — re-exports the canonical singleton.
 * Nothing currently imports this file; it is kept only so any future
 * relative import from app/ still resolves correctly.
 */
export { supabase, getSupabaseBrowserClient } from "../../lib/supabase";
