import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requireActiveUser } from "../../../lib/auth/requireAuthContext";

const USERNAME_RE = /^[a-z0-9_-]{3,30}$/;

function svc() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );
}

/* ── PATCH /api/profile/username ────────────────────────────────────────────
   Allows authenticated users to claim or update their own public username.
   Body: { username: string }
   Validation:
     • 3–30 characters
     • Lowercase alphanumeric, underscores, hyphens only  (a-z 0-9 _ -)
     • Case-insensitive uniqueness enforced by DB partial index
   ─────────────────────────────────────────────────────────────────────────── */
export async function PATCH(req: Request) {
  let ctx: Awaited<ReturnType<typeof requireActiveUser>>;
  try {
    ctx = await requireActiveUser(req);
  } catch (err) {
    if (err instanceof Response) return err;
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }

  let body: { username?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ success: false, error: "Invalid JSON body" }, { status: 400 });
  }

  const raw = typeof body.username === "string" ? body.username.trim().toLowerCase() : null;

  if (!raw) {
    return NextResponse.json({ success: false, error: "Username is required" }, { status: 400 });
  }

  if (!USERNAME_RE.test(raw)) {
    return NextResponse.json(
      {
        success: false,
        error:
          "Username must be 3–30 characters and contain only lowercase letters, numbers, underscores, or hyphens.",
      },
      { status: 422 }
    );
  }

  // Reserved usernames
  const RESERVED = new Set([
    "admin", "administrator", "support", "help", "me", "profile",
    "settings", "account", "login", "signup", "register", "api",
    "www", "mail", "root", "system", "moderator", "staff", "owner",
    "null", "undefined", "anonymous", "guest", "user",
  ]);
  if (RESERVED.has(raw)) {
    return NextResponse.json(
      { success: false, error: "That username is reserved and cannot be used." },
      { status: 422 }
    );
  }

  const db = svc();

  // Check uniqueness before write (better error message than DB constraint)
  const { data: existing } = await db
    .from("profiles")
    .select("id")
    .ilike("username", raw)
    .maybeSingle();

  if (existing && (existing as { id: string }).id !== ctx.userId) {
    return NextResponse.json(
      { success: false, error: "That username is already taken." },
      { status: 409 }
    );
  }

  const { data, error } = await db
    .from("profiles")
    .update({ username: raw })
    .eq("id", ctx.userId)
    .select("username")
    .single();

  if (error) {
    // Catch unique constraint violation from DB (race condition)
    if (error.code === "23505") {
      return NextResponse.json(
        { success: false, error: "That username is already taken." },
        { status: 409 }
      );
    }
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }

  return NextResponse.json({
    success: true,
    username: (data as { username: string }).username,
  });
}
