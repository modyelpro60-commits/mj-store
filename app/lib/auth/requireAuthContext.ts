import { createClient } from "@supabase/supabase-js";
import {
  type PermissionKey,
  getDefaultPermissions,
} from "../../../lib/rbac/permissions";

export type UserRole = "user" | "helper" | "moderator" | "admin" | "owner";
export type UserStatus = "Active" | "Suspended" | "Banned";

export type AuthContext = {
  userId: string;
  role: UserRole;
  /** Raw role slug from the DB (may be a custom/dynamic role, e.g. "queen"). */
  roleSlug: string;
  /** Hierarchy position of the user's role. Higher = more authority. Owner = ∞. */
  position: number;
  status: UserStatus;
  permissions: PermissionKey[];
};

/**
 * Hierarchy check: can the actor manage something at `targetPosition`?
 * Owner can always manage everything; otherwise the actor must sit STRICTLY
 * above the target in the hierarchy.
 */
export function canManagePosition(
  ctx: { role: string; position: number },
  targetPosition: number
): boolean {
  if (ctx.role === "owner") return true;
  return ctx.position > targetPosition;
}

/* ── Dynamic hierarchy positions (built-in baselines; custom roles use DB) ── */
const ROLE_BASE_POSITION: Record<string, number> = {
  owner: 100, admin: 80, moderator: 60, helper: 40, user: 10,
};
export const STAFF_MIN_POSITION = ROLE_BASE_POSITION.helper; // 40 — lowest staff tier
export const ADMIN_MIN_POSITION = ROLE_BASE_POSITION.admin;  // 80

/** Lowest position among a set of allowed role slugs (for dynamic requireRole). */
function minAllowedPosition(roles: string[]): number {
  let min = Number.POSITIVE_INFINITY;
  for (const r of roles) {
    const p = ROLE_BASE_POSITION[r] ?? 50;
    if (p < min) min = p;
  }
  return min;
}

/** Staff = Owner, or any role positioned at/above the helper baseline (dynamic). */
export function isStaff(ctx: { role: string; position: number }): boolean {
  return ctx.role === "owner" || ctx.position >= STAFF_MIN_POSITION;
}

/** Admin-level = Owner, or any role positioned at/above the admin baseline. */
export function isAdminLevel(ctx: { role: string; position: number }): boolean {
  return ctx.role === "owner" || ctx.position >= ADMIN_MIN_POSITION;
}

const ROLE_OPTIONS: UserRole[] = ["user", "helper", "moderator", "admin", "owner"];
const STATUS_OPTIONS: UserStatus[] = ["Active", "Suspended", "Banned"];

function getBearerToken(req: Request): string | null {
  const auth = req.headers.get("authorization");
  if (!auth) return null;

  const parts = auth.trim().split(" ");
  if (parts.length !== 2) return null;

  const [scheme, token] = parts;
  if (!/^Bearer$/i.test(scheme)) return null;

  return token || null;
}

function normalizeRole(value: unknown): UserRole {
  if (typeof value !== "string") return "user";
  const normalized = value.trim().toLowerCase();

  // Pre-migration safeguards — DB backfilled to "user" in migration 20260611.
  // Kept so stale tokens / edge-case rows never break auth.
  if (normalized === "customer") return "user";
  if (normalized === "member") return "user";

  if (ROLE_OPTIONS.includes(normalized as UserRole)) return normalized as UserRole;
  return "user";
}

function normalizeStatus(value: unknown): UserStatus {
  if (typeof value !== "string") return "Active";
  const normalized = value.trim();
  if (STATUS_OPTIONS.includes(normalized as UserStatus)) return normalized as UserStatus;
  return "Active";
}

function forbiddenResponse(message: string) {
  return new Response(JSON.stringify({ error: message }), {
    status: 403,
    headers: { "content-type": "application/json" },
  });
}

/**
 * Load a user's effective permissions.
 *
 * Resolution order:
 *   1. If profiles.role_id is set → load from role_permissions JOIN
 *   2. Else → use the default permission set for the legacy role string
 *   3. Owner always has every permission (fast-path, no DB needed)
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function loadPermissions(
  supabase: any,
  userId: string,
  role: UserRole,
  roleId: string | null
): Promise<PermissionKey[]> {
  // Owner: all permissions, no DB query needed
  if (role === "owner") return getDefaultPermissions("owner");

  // If user has a custom role_id, load from DB
  if (roleId) {
    const { data } = await supabase
      .from("role_permissions")
      .select("permission_key")
      .eq("role_id", roleId);

    if (data && data.length > 0) {
      return data.map((r: { permission_key: string }) => r.permission_key as PermissionKey);
    }
  }

  // Fall back to default mapping for legacy role string
  return getDefaultPermissions(role);
}

export async function getAuthContext(req: Request): Promise<AuthContext> {
  const token = getBearerToken(req);

  if (!token) {
    throw forbiddenResponse("Unauthorized");
  }

  const supabaseAnon = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  );

  const { data: userData, error: userError } = await supabaseAnon.auth.getUser(token);

  if (userError || !userData?.user) {
    throw forbiddenResponse("Unauthorized");
  }

  const userId = userData.user.id;

  const supabaseService = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );

  const { data: profile, error: profileError } = await supabaseService
    .from("profiles")
    .select("id, role, status, role_id")
    .eq("id", userId)
    .single();

  if (profileError || !profile) {
    throw forbiddenResponse("Unauthorized");
  }

  const role = normalizeRole(profile.role);
  const roleId = (profile.role_id as string | null) ?? null;
  const permissions = await loadPermissions(supabaseService, userId, role, roleId);

  // ── Hierarchy position + raw (possibly custom) slug ──────────────────────────
  const rawSlug = ((): string => {
    if (typeof profile.role === "string") {
      const v = profile.role.trim().toLowerCase();
      if (v === "customer" || v === "member") return "user";
      return v || "user";
    }
    return "user";
  })();

  // Legacy fallback positions (used if the position column isn't migrated yet).
  const LEGACY_POSITION: Record<string, number> = {
    owner: 100, admin: 80, moderator: 60, helper: 40, user: 10,
  };
  let position = LEGACY_POSITION[role] ?? 50;
  let roleSlug = rawSlug;
  {
    const base = supabaseService.from("roles").select("slug, position");
    const { data: roleRow } = roleId
      ? await base.eq("id", roleId).maybeSingle()
      : await base.eq("slug", rawSlug).maybeSingle();
    if (roleRow) {
      const pos = (roleRow as { position?: number }).position;
      if (typeof pos === "number") position = pos;
      roleSlug = (roleRow as { slug?: string }).slug ?? rawSlug;
    }
  }
  // Owner is always the top of the hierarchy, regardless of stored position.
  if (role === "owner") position = Number.MAX_SAFE_INTEGER;

  return {
    userId,
    role,
    roleSlug,
    position,
    status: normalizeStatus(profile.status),
    permissions,
  };
}

export async function requireActiveUser(req: Request, allowedRoles?: UserRole[]) {
  const ctx = await getAuthContext(req);

  if (ctx.status === "Suspended") throw forbiddenResponse("Account Suspended");
  if (ctx.status === "Banned") throw forbiddenResponse("Account Banned");

  if (allowedRoles) {
    // Dynamic: Owner always; exact legacy slug match; OR any (custom) role whose
    // hierarchy position is at/above the lowest allowed role. Never removes
    // existing access — only extends it to custom roles by rank.
    const effective =
      ctx.role === "owner" ||
      allowedRoles.includes(ctx.role) ||
      ctx.position >= minAllowedPosition(allowedRoles);
    if (!effective) throw forbiddenResponse("Forbidden");
  }

  return ctx;
}

export async function requireRole(
  req: Request,
  allowedRoles: UserRole[]
) {
  return requireActiveUser(req, allowedRoles);
}

/**
 * requireOwner
 * ─────────────
 * Hard gate: only the Owner role passes.
 * Use for any action that must NEVER be reachable by Admin or below —
 * regardless of what permissions Admin holds.
 *
 * @throws Response (403) if the caller is not Owner
 */
export async function requireOwner(req: Request): Promise<AuthContext> {
  const ctx = await getAuthContext(req);

  if (ctx.status === "Suspended") throw new Response(
    JSON.stringify({ error: "Account Suspended" }),
    { status: 403, headers: { "content-type": "application/json" } }
  );
  if (ctx.status === "Banned") throw new Response(
    JSON.stringify({ error: "Account Banned" }),
    { status: 403, headers: { "content-type": "application/json" } }
  );

  if (ctx.role !== "owner") {
    throw new Response(
      JSON.stringify({ error: "Owner access required." }),
      { status: 403, headers: { "content-type": "application/json" } }
    );
  }

  return ctx;
}

/**
 * requirePermission
 * ─────────────────
 * Gates a route on a specific permission key.
 * Owner always passes. Other roles must have the key in their permission set.
 *
 * @throws Response (403) if the user lacks the permission
 */
export async function requirePermission(
  req: Request,
  permission: PermissionKey
): Promise<AuthContext> {
  const ctx = await getAuthContext(req);

  if (ctx.status === "Suspended") throw forbiddenResponse("Account Suspended");
  if (ctx.status === "Banned") throw forbiddenResponse("Account Banned");

  // Owner is always permitted
  if (ctx.role === "owner") return ctx;

  if (!ctx.permissions.includes(permission)) {
    throw forbiddenResponse(`Missing permission: ${permission}`);
  }

  return ctx;
}

/**
 * hasPermission
 * ─────────────
 * Non-throwing helper — checks whether a loaded AuthContext has a permission.
 */
export function hasPermission(ctx: AuthContext, permission: PermissionKey): boolean {
  if (ctx.role === "owner") return true;
  return ctx.permissions.includes(permission);
}
