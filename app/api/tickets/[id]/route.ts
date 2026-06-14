import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requireActiveUser } from "../../../lib/auth/requireAuthContext";

const STAFF_ROLES = ["owner", "admin", "moderator", "helper"];

function svc() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );
}

/* ── GET /api/tickets/[id] ─────────────────────────────────────────────────── */
export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  let ctx;
  try { ctx = await requireActiveUser(req); }
  catch (err) {
    if (err instanceof Response) return err;
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }

  const db = svc();
  const isStaff = STAFF_ROLES.includes(ctx.role);

  const { data: ticket, error } = await db
    .from("support_tickets")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (error || !ticket)
    return NextResponse.json({ success: false, error: "Ticket not found" }, { status: 404 });

  if (!isStaff && ticket.user_id !== ctx.userId)
    return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });

  // Messages: customers don't see internal notes
  let mq = db
    .from("ticket_messages")
    .select("id,sender_id,body,is_internal,created_at")
    .eq("ticket_id", id)
    .order("created_at", { ascending: true });

  if (!isStaff) mq = mq.eq("is_internal", false);

  const { data: messages } = await mq;
  const msgList = messages ?? [];

  // Sender names
  const senderIds = Array.from(new Set(msgList.map((m) => m.sender_id).filter(Boolean)));
  const profMap = new Map<string, { full_name: string; role: string }>();
  if (senderIds.length > 0) {
    const { data: profs } = await db.from("profiles").select("id,full_name,role").in("id", senderIds);
    (profs ?? []).forEach((p: { id: string; full_name: string; role: string }) =>
      profMap.set(p.id, { full_name: p.full_name, role: p.role })
    );
  }

  // Owner name (for staff)
  let ownerName: string | null = null;
  if (isStaff) {
    const { data: owner } = await db.from("profiles").select("full_name").eq("id", ticket.user_id).maybeSingle();
    ownerName = owner?.full_name ?? null;
  }

  const data = msgList.map((m) => {
    const prof = m.sender_id ? profMap.get(m.sender_id) : null;
    return {
      id:         m.id,
      senderId:   m.sender_id,
      senderName: prof?.full_name ?? "مستخدم",
      senderRole: prof?.role ?? null,
      body:       m.body,
      isInternal: m.is_internal,
      createdAt:  m.created_at,
      isOwn:      m.sender_id === ctx.userId,
    };
  });

  return NextResponse.json({ success: true, ticket: { ...ticket, ownerName }, messages: data });
}

/* ── PATCH /api/tickets/[id] ───────────────────────────────────────────────── */
export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  let ctx;
  try { ctx = await requireActiveUser(req); }
  catch (err) {
    if (err instanceof Response) return err;
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }

  const isStaff = STAFF_ROLES.includes(ctx.role);
  if (!isStaff)
    return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });

  let body: Record<string, unknown>;
  try { body = await req.json(); }
  catch { return NextResponse.json({ success: false, error: "Invalid JSON" }, { status: 400 }); }

  const VALID_STATUSES = ["open","waiting_customer","waiting_staff","in_progress","resolved","closed"];
  const VALID_PRIORITIES = ["low","medium","high","urgent"];

  const patch: Record<string, unknown> = {};
  if (body.status    !== undefined && VALID_STATUSES.includes(body.status as string))   patch.status = body.status;
  if (body.priority  !== undefined && VALID_PRIORITIES.includes(body.priority as string)) patch.priority = body.priority;
  if (body.assigned_to !== undefined) patch.assigned_to = body.assigned_to ?? null;
  if (patch.status === "resolved") patch.resolved_at = new Date().toISOString();
  if (patch.status === "closed")   patch.resolved_at = new Date().toISOString();

  if (Object.keys(patch).length === 0)
    return NextResponse.json({ success: false, error: "Nothing to update" }, { status: 400 });

  const db = svc();
  const { data, error } = await db
    .from("support_tickets")
    .update(patch)
    .eq("id", id)
    .select()
    .maybeSingle();

  if (error)
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });

  return NextResponse.json({ success: true, ticket: data });
}
