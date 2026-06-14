import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { requireActiveUser } from "../../../../lib/auth/requireAuthContext";
import { createNotification } from "../../../../../lib/notifications/createNotification";

const STAFF_ROLES = ["owner", "admin", "moderator", "helper"];

function svc() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );
}

/* ── POST /api/tickets/[id]/messages ───────────────────────────────────────── */
export async function POST(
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

  let body: { body?: string; is_internal?: boolean };
  try { body = await req.json(); }
  catch { return NextResponse.json({ success: false, error: "Invalid JSON" }, { status: 400 }); }

  const text = (body.body ?? "").trim();
  if (text.length < 1 || text.length > 5000)
    return NextResponse.json({ success: false, error: "Message must be 1-5000 characters" }, { status: 400 });

  const isInternal = isStaff && body.is_internal === true;

  const db = svc();

  // Verify access
  const { data: ticket } = await db
    .from("support_tickets")
    .select("id,user_id,subject,status")
    .eq("id", id)
    .maybeSingle();

  if (!ticket)
    return NextResponse.json({ success: false, error: "Ticket not found" }, { status: 404 });
  if (!isStaff && ticket.user_id !== ctx.userId)
    return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 });

  // Closed tickets: only staff can reply
  if (ticket.status === "closed" && !isStaff)
    return NextResponse.json({ success: false, error: "This ticket is closed" }, { status: 403 });

  // Insert message
  const { error: msgErr } = await db.from("ticket_messages").insert({
    ticket_id:   Number(id),
    sender_id:   ctx.userId,
    body:        text,
    is_internal: isInternal,
  });

  if (msgErr)
    return NextResponse.json({ success: false, error: msgErr.message }, { status: 500 });

  // Auto-update ticket status on reply
  if (!isInternal) {
    const newStatus = isStaff ? "waiting_customer" : "waiting_staff";
    await db.from("support_tickets")
      .update({ status: newStatus })
      .eq("id", id)
      .in("status", isStaff
        ? ["open","waiting_staff","in_progress"]
        : ["open","waiting_customer","in_progress"]
      );
  }

  // Notifications (fire-and-forget)
  if (!isInternal) {
    if (isStaff) {
      // Staff replied → notify customer
      void createNotification({
        userId:  ticket.user_id as string,
        type:    "ticket_reply",
        title:   "رد جديد على تذكرتك 🎫",
        message: `تم الرد على: ${ticket.subject as string}`,
        link:    `/support/${id}`,
      });
    } else {
      // Customer replied → notify all staff
      const { createClient: _c } = await import("@supabase/supabase-js");
      const staffDb = _c(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
      const { data: staffProfs } = await staffDb.from("profiles").select("id").in("role", ["owner","admin","moderator","helper"]);
      await Promise.all(
        (staffProfs ?? [])
          .filter((p: { id: string }) => (p.id as string) !== ctx.userId)
          .map((p: { id: string }) =>
            createNotification({
              userId:  p.id as string,
              type:    "ticket_reply",
              title:   "رد عميل على تذكرة 🎫",
              message: ticket.subject as string,
              link:    `/admin/support?ticket=${id}`,
            })
          )
      );
    }
  }

  return NextResponse.json({ success: true });
}
