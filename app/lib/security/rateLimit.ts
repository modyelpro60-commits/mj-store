import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * DB-backed sliding-window rate limiter.
 * Fail-open: if the rate_limit_events table is missing or the query errors, it
 * logs and allows the request (so an unapplied migration never breaks auth).
 */

export function getClientIp(req: Request): string {
  const xff = req.headers.get("x-forwarded-for");
  if (xff) {
    const first = xff.split(",")[0]?.trim();
    if (first) return first;
  }
  return (
    req.headers.get("x-real-ip") ||
    req.headers.get("cf-connecting-ip") ||
    "unknown"
  );
}

export type RateResult = { ok: boolean; retryAfter: number; remaining: number };

export async function rateLimit(
  db: SupabaseClient,
  bucket: string,
  identifier: string,
  max: number,
  windowSec: number
): Promise<RateResult> {
  const sinceMs = Date.now() - windowSec * 1000;
  const sinceIso = new Date(sinceMs).toISOString();

  try {
    const { data, error } = await db
      .from("rate_limit_events")
      .select("created_at")
      .eq("bucket", bucket)
      .eq("identifier", identifier)
      .gte("created_at", sinceIso)
      .order("created_at", { ascending: true });

    if (error) {
      console.warn("[rateLimit] degraded (table missing / error), failing open:", error.message);
      return { ok: true, retryAfter: 0, remaining: max };
    }

    const hits = data ?? [];
    if (hits.length >= max) {
      const oldest = new Date(hits[0].created_at as string).getTime();
      const retryAfter = Math.max(1, Math.ceil((oldest + windowSec * 1000 - Date.now()) / 1000));
      return { ok: false, retryAfter, remaining: 0 };
    }

    await db.from("rate_limit_events").insert({ bucket, identifier });
    // Opportunistic cleanup of expired rows for this key (non-blocking).
    void db.from("rate_limit_events").delete()
      .eq("bucket", bucket).eq("identifier", identifier).lt("created_at", sinceIso);

    return { ok: true, retryAfter: 0, remaining: Math.max(0, max - hits.length - 1) };
  } catch (e) {
    console.warn("[rateLimit] unexpected error, failing open:", e instanceof Error ? e.message : e);
    return { ok: true, retryAfter: 0, remaining: max };
  }
}

/**
 * Count-only check (does NOT record a hit). Pair with recordRateHit() to count
 * only failures (e.g. failed logins) so legitimate traffic isn't penalized.
 */
export async function peekRateLimit(
  db: SupabaseClient,
  bucket: string,
  identifier: string,
  max: number,
  windowSec: number
): Promise<RateResult> {
  const sinceMs = Date.now() - windowSec * 1000;
  try {
    const { data, error } = await db
      .from("rate_limit_events")
      .select("created_at")
      .eq("bucket", bucket)
      .eq("identifier", identifier)
      .gte("created_at", new Date(sinceMs).toISOString())
      .order("created_at", { ascending: true });
    if (error) return { ok: true, retryAfter: 0, remaining: max };
    const hits = data ?? [];
    if (hits.length >= max) {
      const oldest = new Date(hits[0].created_at as string).getTime();
      return { ok: false, retryAfter: Math.max(1, Math.ceil((oldest + windowSec * 1000 - Date.now()) / 1000)), remaining: 0 };
    }
    return { ok: true, retryAfter: 0, remaining: max - hits.length };
  } catch {
    return { ok: true, retryAfter: 0, remaining: max };
  }
}

/** Record a single hit (insert only). */
export async function recordRateHit(db: SupabaseClient, bucket: string, identifier: string): Promise<void> {
  try { await db.from("rate_limit_events").insert({ bucket, identifier }); } catch { /* fail-open */ }
}

/** Standard 429 JSON body with a clear retry window. */
export function tooManyRequests(retryAfter: number, message?: string) {
  return new Response(
    JSON.stringify({
      success: false,
      error: message ?? `Too many requests. Please try again in ${retryAfter}s.`,
      retryAfter,
    }),
    { status: 429, headers: { "content-type": "application/json", "Retry-After": String(retryAfter) } }
  );
}
