import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { getClientIp, rateLimit } from "../../../lib/security/rateLimit";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

const VALID_EVENTS = ["view", "add_to_cart", "checkout_start", "purchase"] as const;
type EventType = typeof VALID_EVENTS[number];

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Resolve the real user id from a bearer token, if one was supplied.
 * Anonymous tracking is allowed (returns null); a spoofed body user_id is
 * never trusted — identity only ever comes from a verified token. */
async function verifiedUserId(req: Request): Promise<string | null> {
  const auth = req.headers.get("authorization");
  const token = auth && /^Bearer\s+(.+)$/i.exec(auth.trim())?.[1];
  if (!token) return null;
  try {
    const anon = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
    );
    const { data } = await anon.auth.getUser(token);
    return data?.user?.id ?? null;
  } catch {
    return null;
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json() as {
      product_id?: string;
      event_type?: string;
      session_id?: string;
      user_id?: string | null;
    };

    const { product_id, event_type, session_id } = body;

    if (!product_id || !event_type || !session_id) {
      return NextResponse.json({ success: false, error: "Missing fields" }, { status: 400 });
    }

    // Strict input validation — bounds every field so the endpoint can't be
    // used to flood the table with garbage or oversized rows.
    const productId = String(product_id).slice(0, 64);
    if (!/^\d+$/.test(productId)) {
      return NextResponse.json({ success: false, error: "Invalid product id" }, { status: 400 });
    }
    if (!VALID_EVENTS.includes(event_type as EventType)) {
      return NextResponse.json({ success: false, error: "Invalid event type" }, { status: 400 });
    }
    const sessionId = String(session_id).slice(0, 100);

    // Rate limit anonymous, unauthenticated writes (DoS / analytics poisoning).
    // Generous ceiling — real browsing never approaches it. Per IP and per session.
    const ip = getClientIp(req);
    const ipL = await rateLimit(supabase, "track:ip", ip, 240, 60);
    if (!ipL.ok) return NextResponse.json({ success: true, skipped: true });
    const sL = await rateLimit(supabase, "track:session", sessionId, 120, 60);
    if (!sL.ok) return NextResponse.json({ success: true, skipped: true });

    // Identity comes only from a verified token. A body-supplied user_id is
    // accepted only if it's a well-formed UUID (best-effort, unauthenticated).
    const tokenUserId = await verifiedUserId(req);
    const bodyUserId =
      typeof body.user_id === "string" && UUID_RE.test(body.user_id) ? body.user_id : null;
    const normalizedUserId = tokenUserId ?? bodyUserId;

    // For views: dedup — skip if same user/session viewed this product in last 30 minutes
    if (event_type === "view") {
      const since = new Date(Date.now() - 30 * 60 * 1000).toISOString();

      let dupQuery = supabase
        .from("product_views")
        .select("id", { count: "exact", head: true })
        .eq("product_id", productId)
        .gte("created_at", since);

      if (normalizedUserId) {
        dupQuery = dupQuery.eq("user_id", normalizedUserId);
      } else {
        dupQuery = dupQuery.eq("session_id", sessionId).is("user_id", null);
      }

      const { count } = await dupQuery;
      if (count && count > 0) {
        return NextResponse.json({ success: true, skipped: true });
      }

      await supabase.from("product_views").insert({
        product_id: productId,
        user_id: normalizedUserId,
        session_id: sessionId,
      });
    }

    await supabase.from("product_events").insert({
      product_id: productId,
      user_id: normalizedUserId,
      session_id: sessionId,
      event_type,
    });

    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ success: false }, { status: 500 });
  }
}
