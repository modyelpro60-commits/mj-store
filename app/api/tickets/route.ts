import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requireActiveUser } from "../../lib/auth/requireAuthContext";
import { notifyAllStaff } from "../../../lib/notifications/notifyStaff";

const STAFF_ROLES = ["owner", "admin", "moderator", "helper"];

function svc() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );
}

/* ── GET /api/tickets ──────────────────────────────────────────────────────── */
export async function GET(req: Request) {
  let ctx;
  try { ctx = await requireActiveUser(req); }
  catch (err) {
    if (err instanceof Response) return err;
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }

  const db = svc();
  const isStaff = STAFF_ROLES.includes(ctx.role);
  const url = new URL(req.url);
  const statusFilter = url.searchParams.get("status") ?? "";
  const categoryFilter = url.searchParams.get("category") ?? "";

  let q = db
    .from("support_tickets")
    .select("id,ticket_ref,category,priority,status,subject,created_at,updated_at,resolved_at,user_id,assigned_to")
    .order("updated_at", { ascending: false })
    .limit(100);

  if (!isStaff) q = q.eq("user_id", ctx.userId);
  if (statusFilter)   q = q.eq("status",   statusFilter);
  if (categoryFilter) q = q.eq("category", categoryFilter);

  const { data: tickets, error } = await q;
  if (error) return NextResponse.json({ success: false, error: error.message }, { status: 500 });

  // Enrich with user names (staff view)
  const ticketList = tickets ?? [];
  if (isStaff && ticketList.length > 0) {
    const uids = Array.from(new Set(ticketList.map((t) => t.user_id)));
    const { data: profs } = await db.from("profiles").select("id,full_name").in("id", uids);
    const nameMap = new Map((profs ?? []).map((p: { id: string; full_name: string }) => [p.id, p.full_name]));
    return NextResponse.json({
      success: true,
      data: ticketList.map((t) => ({ ...t, userName: nameMap.get(t.user_id) ?? "مستخدم" })),
    });
  }

  return NextResponse.json({ success: true, data: ticketList });
}

/* ── POST /api/tickets ─────────────────────────────────────────────────────── */
export async function POST(req: Request) {
  let ctx;
  try { ctx = await requireActiveUser(req); }
  catch (err) {
    if (err instanceof Response) return err;
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }

  let body: { category?: string; subject?: string; message?: string };
  try { body = await req.json(); }
  catch { return NextResponse.json({ success: false, error: "Invalid JSON" }, { status: 400 }); }

  const category = body.category?.trim() ?? "";
  const subject  = body.subject?.trim() ?? "";
  const message  = body.message?.trim() ?? "";

  const VALID_CATS = ["technical","refund","payment","account","general"];
  if (!VALID_CATS.includes(category))
    return NextResponse.json({ success: false, error: "Invalid category" }, { status: 400 });
  if (subject.length < 3 || subject.length > 200)
    return NextResponse.json({ success: false, error: "Subject must be 3-200 characters" }, { status: 400 });
  if (message.length < 5)
    return NextResponse.json({ success: false, error: "Please describe your issue" }, { status: 400 });

  const db = svc();

  // Create ticket
  const { data: ticket, error: ticketErr } = await db
    .from("support_tickets")
    .insert({ user_id: ctx.userId, category, subject })
    .select("id,ticket_ref")
    .maybeSingle();

  if (ticketErr || !ticket)
    return NextResponse.json({ success: false, error: ticketErr?.message ?? "Failed to create ticket" }, { status: 500 });

  // Insert first message
  await db.from("ticket_messages").insert({
    ticket_id: ticket.id,
    sender_id: ctx.userId,
    body: message,
  });

  // Notify staff
  void notifyAllStaff({
    type:          "new_ticket",
    title:         "🎫 تذكرة دعم جديدة",
    message:       `${subject} — ${category}`,
    link:          `/admin/support?ticket=${ticket.id}`,
    excludeUserId: ctx.userId,
  });

  return NextResponse.json({ success: true, ticket });
}
