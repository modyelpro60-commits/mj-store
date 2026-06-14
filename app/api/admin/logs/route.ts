import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requireRole, type UserRole } from "../../../lib/auth/requireAuthContext";

const STAFF_ROLES: UserRole[] = ["admin", "moderator", "helper"];

/* ─── GET /api/admin/logs ────────────────────────────────────────────────────
 * Returns the latest activity-log entries. Staff only.
 * ─────────────────────────────────────────────────────────────────────────── */
export async function GET(req: Request) {
  try {
    await requireRole(req, STAFF_ROLES);
  } catch (err) {
    if (err instanceof Response) return err;
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );

  // ── 1. Standard activity logs ──────────────────────────────────────────────
  const { data, error } = await supabase
    .from("activity_logs")
    .select("id, action, actor_name, actor_role, target_type, target_id, target_label, created_at")
    .order("created_at", { ascending: false })
    .limit(150);

  if (error) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }

  const logs = (data ?? []).map((l: any) => ({
    id:          `act_${l.id}`,
    action:      l.action,
    actorName:   l.actor_name ?? "Unknown",
    actorRole:   l.actor_role ?? null,
    targetType:  l.target_type ?? null,
    targetId:    l.target_id ?? null,
    targetLabel: l.target_label ?? null,
    createdAt:   l.created_at,
  }));

  // ── 2. RBAC / permission audit logs (merged into the unified feed) ─────────
  // These come from permission_audit_logs and need a profiles join for the
  // actor's name + role. Failures here are non-fatal (table may be empty).
  type AuditRow = {
    id: string;
    actor_id: string | null;
    action: string;
    target_type: string | null;
    target_id: string | null;
    metadata: Record<string, unknown> | null;
    created_at: string;
  };
  type ActorRow = {
    id: string;
    full_name: string | null;
    email: string | null;
    role: string | null;
  };

  try {
    const { data: auditData } = await supabase
      .from("permission_audit_logs")
      .select("id, actor_id, action, target_type, target_id, metadata, created_at")
      .order("created_at", { ascending: false })
      .limit(100);

    const auditRows = (auditData ?? []) as AuditRow[];

    if (auditRows.length > 0) {
      // Resolve actor names/roles in a single query
      const actorIds = Array.from(
        new Set(auditRows.map((r) => r.actor_id).filter((v): v is string => !!v))
      );
      const actorMap: Record<string, { name: string; role: string | null }> = {};

      if (actorIds.length > 0) {
        const { data: actorData } = await supabase
          .from("profiles")
          .select("id, full_name, email, role")
          .in("id", actorIds);
        for (const a of (actorData ?? []) as ActorRow[]) {
          actorMap[a.id] = {
            name: a.full_name ?? a.email ?? "Unknown",
            role: a.role ?? null,
          };
        }
      }

      for (const r of auditRows) {
        const actor = (r.actor_id && actorMap[r.actor_id]) || { name: "System", role: null };
        const meta = r.metadata ?? {};
        const pick = (k: string): string | null =>
          typeof meta[k] === "string" ? (meta[k] as string) : null;
        // Best-effort human label from metadata
        const label = pick("role_name") ?? pick("name") ?? pick("email") ?? pick("role");

        logs.push({
          id:          `aud_${r.id}`,
          action:      r.action,
          actorName:   actor.name,
          actorRole:   actor.role,
          targetType:  r.target_type ?? null,
          targetId:    r.target_id ?? null,
          targetLabel: label,
          createdAt:   r.created_at,
        });
      }
    }
  } catch {
    /* non-fatal — RBAC audit merge is additive */
  }

  // ── 3. Merge + sort by time, cap at 200 ────────────────────────────────────
  logs.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  return NextResponse.json({ success: true, data: logs.slice(0, 200) });
}
