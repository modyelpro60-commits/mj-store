/**
 * lib/supabase-browser.ts
 *
 * THE single source of truth for the browser Supabase / GoTrueClient.
 *
 * Why globalThis?
 *   - React Strict Mode mounts → unmounts → remounts every component in dev.
 *     A module-level variable survives that cycle; `useMemo` / `useState` do not.
 *   - Next.js Fast Refresh can re-evaluate a module while the old instance is
 *     still alive.  Storing the client on `globalThis` means the second
 *     evaluation just returns the already-created instance rather than
 *     constructing a new GoTrueClient.
 *   - Multiple JS bundles (page chunk + shared chunk) that both import this
 *     file still share the same singleton because `globalThis` is the window.
 *
 * Server-side (SSR / API routes):
 *   When `typeof window === "undefined"` we return a plain anon client with
 *   auth persistence disabled.  It is NOT stored in globalThis, so it can
 *   never leak between requests and never conflicts with the browser singleton.
 *   API routes that need elevated access should call createClient() directly
 *   with the service-role key — they do not use this file at all.
 */

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// Extend globalThis so TypeScript knows about our sentinel property.
declare global {
  // eslint-disable-next-line no-var
  var __mjSupabaseBrowserClient: SupabaseClient | undefined;
}

export function getSupabaseBrowserClient(): SupabaseClient {
  // ── Server-side guard ──────────────────────────────────────────────────────
  // Next.js pre-renders "use client" components on the server.  We must not
  // create a GoTrueClient there because:
  //   1. localStorage / cookies are not available in the Node.js context.
  //   2. globalThis is shared across concurrent SSR requests on the same
  //      Node process, so storing a client there would be a security issue.
  if (typeof window === "undefined") {
    return createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
          detectSessionInUrl: false,
        },
      }
    );
  }

  // ── Browser singleton ──────────────────────────────────────────────────────
  if (!globalThis.__mjSupabaseBrowserClient) {
    globalThis.__mjSupabaseBrowserClient = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
        },
      }
    );
  }

  return globalThis.__mjSupabaseBrowserClient;
}
