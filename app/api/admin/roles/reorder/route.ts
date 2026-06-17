import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import {
  requirePermission,
  canManagePosition,
} from "../../../../lib/auth/requireAuthContext";

const supabaseService = () =>
  createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );

const LEGACY_POSITION: Record<string, number> = {
  owner: 100, admin: 80, moderator: 60, helper: 40, user: 10,
};
type RoleRow = { id: string; slug: string; name: string; position?: number; is_protected?: boolean };
function rolePosition(row: RoleRow): number {
  return typeof row.position === "number" ? row.position : (LEGACY_POSITION[row.slug] ?? 50);
}

/* ── POST /api/admin/roles/reorder ───────────────────────────────────────────
   Body: { roleId: string, direction: "up" | "down" }
   Swaps the role's hierarchy position with the adjacent role. Both the role
   and its neighbour must sit strictly below the caller. The Owner role is
   pinned to the top and can never be moved.                                   */
export async function POST(req: Request) {
  let ctx: Awaited<ReturnType<typeof requirePermission>>;
  try {
    ctx = await requirePermission(req, "manage_roles");
  } catch (err) {
    if (err instanceof Response) return err;
    return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });
  }

  const body = (await req.json()) as { roleId?: string; direction?: string };
  const roleId = body.roleId?.trim();
  const direction = body.direction;

  if (!roleId || (direction !== "up" && direction !== "down")) {
    return NextResponse.json({ success: false, error: "roleId and direction ('up'|'down') are required" }, { status: 400 });
  }

  const supabase = supabaseService();

  const { data: allRoles, error } = await supabase
    .from("roles")
    .select("id, slug, name, position, is_protected");

  if (error) return NextResponse.json({ success: false, error: error.message }, { status: 500 });

  const roles = (allRoles ?? []) as RoleRow[];
  const role = roles.find((r) => r.id === roleId);
  if (!role) return NextResponse.json({ success: false, error: "Role not found" }, { status: 404 });

  if (role.slug === "owner") {
    return NextResponse.json({ success: false, error: "The Owner role is pinned to the top." }, { status: 403 });
  }
  if (!canManagePosition(ctx, rolePosition(role))) {
    return NextResponse.json({ success: false, error: "You cannot move a role at or above your own rank." }, { status: 403 });
  }

  const myPos = rolePosition(role);

  // Find the adjacent role in the chosen direction (Owner is never a neighbour).
  const candidates = roles
    .filter((r) => r.id !== role.id && r.slug !== "owner")
    .map((r) => ({ r, pos: rolePosition(r) }));

  const neighbour =
    direction === "up"
      ? candidates.filter((c) => c.pos > myPos).sort((a, b) => a.pos - b.pos)[0]
      : candidates.filter((c) => c.pos < myPos).sort((a, b) => b.pos - a.pos)[0];

  if (!neighbour) {
    // Already at the top/bottom of the movable range — no-op.
    return NextResponse.json({ success: true, data: { moved: false } });
  }

  // Cannot swap with a role at or above your own rank.
  if (!canManagePosition(ctx, neighbour.pos)) {
    return NextResponse.json({ success: false, error: "You cannot move a role above your own rank." }, { status: 403 });
  }

  // Swap positions.
  const [a, b] = await Promise.all([
    supabase.from("roles").update({ position: neighbour.pos }).eq("id", role.id),
    supabase.from("roles").update({ position: myPos }).eq("id", neighbour.r.id),
  ]);
  if (a.error || b.error) {
    return NextResponse.json({ success: false, error: (a.error ?? b.error)!.message }, { status: 500 });
  }

  await supabase.from("permission_audit_logs").insert({
    actor_id: ctx.userId,
    target_type: "role",
    target_id: role.id,
    action: "role.reorder",
    metadata: { direction, swapped_with: neighbour.r.slug, from: myPos, to: neighbour.pos },
  });

  return NextResponse.json({ success: true, data: { moved: true } });
}
