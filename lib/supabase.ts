/**
 * lib/supabase.ts
 *
 * Convenience re-export so existing imports keep working without change.
 *
 * In the browser  → returns the shared GoTrueClient singleton (one per tab).
 * On the server   → returns a plain anon client with auth disabled (safe for
 *                   Server Components doing public data fetching).
 *
 * Client components that need auth (AuthProvider, login, register, chat)
 * should import getSupabaseBrowserClient() from lib/supabase-browser.ts
 * directly for clarity, but using this `supabase` export is also safe.
 */

export { getSupabaseBrowserClient } from "./supabase-browser";

import { getSupabaseBrowserClient } from "./supabase-browser";

export const supabase = getSupabaseBrowserClient();
