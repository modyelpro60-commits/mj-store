"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { toast } from "sonner";
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Headphones,
  Loader2,
  Lock,
  Send,
} from "lucide-react";
import { useAuth } from "../../../components/auth/AuthProvider";

/* ════════════════ Types ════════════════ */
type TicketStatus = "open"|"waiting_customer"|"waiting_staff"|"in_progress"|"resolved"|"closed";

interface Ticket {
  id:          number;
  ticket_ref:  string;
  category:    string;
  priority:    string;
  status:      TicketStatus;
  subject:     string;
  created_at:  string;
  updated_at:  string;
  resolved_at: string | null;
}

interface Message {
  id:         number;
  senderId:   string | null;
  senderName: string;
  senderRole: string | null;
  body:       string;
  isInternal: boolean;
  createdAt:  string;
  isOwn:      boolean;
}

/* ════════════════ Config ════════════════ */
const STATUS_CFG: Record<TicketStatus, { label: string; dot: string; pill: string }> = {
  open:             { label: "Open",            dot: "bg-emerald-400", pill: "border-emerald-500/30 bg-emerald-500/10 text-emerald-300" },
  waiting_customer: { label: "Awaiting Reply",  dot: "bg-amber-400",   pill: "border-amber-500/30 bg-amber-500/10 text-amber-300" },
  waiting_staff:    { label: "Being Reviewed",  dot: "bg-blue-400 animate-pulse", pill: "border-blue-500/30 bg-blue-500/10 text-blue-300" },
  in_progress:      { label: "In Progress",     dot: "bg-purple-400",  pill: "border-purple-500/30 bg-purple-500/10 text-purple-300" },
  resolved:         { label: "Resolved ✓",      dot: "bg-teal-400",    pill: "border-teal-500/30 bg-teal-500/10 text-teal-300" },
  closed:           { label: "Closed",          dot: "bg-zinc-500",    pill: "border-zinc-700/40 bg-zinc-800/30 text-zinc-500" },
};

const CATEGORY_LABELS: Record<string, string> = {
  technical: "Technical Issue",
  refund:    "Refund Request",
  payment:   "Payment Issue",
  account:   "Account Issue",
  general:   "General Support",
};

const STAFF_ROLES = new Set(["owner","admin","moderator","helper"]);

function fmtTime(iso: string) {
  return new Date(iso).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" });
}
function fmtDate(iso: string) {
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

/* ════════════════ Message bubble ════════════════ */
function MsgBubble({ msg }: { msg: Message }) {
  const isStaffSender = msg.senderRole ? STAFF_ROLES.has(msg.senderRole) : false;

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className={`flex gap-3 ${msg.isOwn ? "flex-row-reverse" : "flex-row"}`}
    >
      {/* Avatar */}
      <div className={`mt-0.5 h-8 w-8 flex-shrink-0 rounded-full grid place-items-center text-[11px] font-black border
        ${msg.isOwn
          ? "bg-purple-600/50 text-purple-200 border-purple-500/30"
          : isStaffSender
          ? "bg-amber-500/20 text-amber-300 border-amber-500/25"
          : "bg-zinc-700/60 text-zinc-300 border-white/[0.07]"}`}>
        {msg.senderName.charAt(0).toUpperCase()}
      </div>

      <div className={`flex max-w-[78%] flex-col gap-1 ${msg.isOwn ? "items-end" : "items-start"}`}>
        {/* Name + role */}
        <div className="flex items-center gap-2">
          <span className="text-[10px] font-bold text-zinc-500">
            {msg.isOwn ? "You" : msg.senderName}
          </span>
          {isStaffSender && !msg.isOwn && (
            <span className="text-[9px] font-black text-amber-400 border border-amber-500/25 bg-amber-500/10 px-1.5 py-0.5 rounded-full">
              Support Team
            </span>
          )}
        </div>

        {/* Bubble */}
        <div
          className={`rounded-2xl px-4 py-3 text-sm leading-relaxed break-words
            ${msg.isOwn
              ? "text-white rounded-tr-sm"
              : "border border-white/[0.06] bg-white/[0.04] text-white/80 rounded-tl-sm"}`}
          style={msg.isOwn ? {
            background: "linear-gradient(135deg,#6d28d9,#9333ea)",
            boxShadow:  "0 4px 18px rgba(147,51,234,0.3)",
          } : {}}
        >
          {msg.body}
        </div>

        <span className="text-[9px] text-white/15">{fmtTime(msg.createdAt)}</span>
      </div>
    </motion.div>
  );
}

/* ════════════════ MAIN PAGE ════════════════ */
export default function TicketPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { accessToken, isLoading } = useAuth();

  const [ticket,   setTicket]   = useState<Ticket | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading,  setLoading]  = useState(true);
  const [input,    setInput]    = useState("");
  const [sending,  setSending]  = useState(false);

  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isLoading && !accessToken) router.replace("/login");
  }, [accessToken, isLoading, router]);

  const load = useCallback(async () => {
    if (!accessToken || !id) return;
    try {
      const res  = await fetch(`/api/tickets/${id}`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      const json = await res.json() as { success: boolean; ticket: Ticket; messages: Message[] };
      if (json.success) {
        setTicket(json.ticket);
        setMessages(json.messages ?? []);
      } else {
        toast.error("Ticket not found");
        router.replace("/support");
      }
    } catch { toast.error("Failed to load ticket"); }
    setLoading(false);
  }, [accessToken, id, router]);

  useEffect(() => { void load(); }, [load]);

  /* ── Polling ── */
  useEffect(() => {
    const interval = setInterval(() => void load(), 15_000);
    return () => clearInterval(interval);
  }, [load]);

  /* ── Auto-scroll ── */
  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  async function sendReply() {
    const text = input.trim();
    if (!text || !id || sending) return;
    setSending(true);
    try {
      const res  = await fetch(`/api/tickets/${id}/messages`, {
        method: "POST",
        headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({ body: text }),
      });
      const json = await res.json() as { success: boolean; error?: string };
      if (json.success) {
        setInput("");
        await load();
      } else {
        toast.error(json.error ?? "Failed to send");
      }
    } catch { toast.error("Failed to send"); }
    setSending(false);
  }

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-zinc-950">
        <Loader2 className="h-6 w-6 animate-spin text-purple-400" />
      </main>
    );
  }

  if (!ticket) return null;

  const s = STATUS_CFG[ticket.status];
  const isClosed = ticket.status === "closed" || ticket.status === "resolved";

  return (
    <main className="min-h-screen bg-zinc-950 text-white flex flex-col">
      {/* Ambient */}
      <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
        <div className="absolute -top-40 -left-40 h-[500px] w-[500px] rounded-full bg-purple-700/[0.06] blur-[140px]" />
      </div>

      {/* ── Header ── */}
      <div
        className="shrink-0 border-b border-white/[0.07]"
        style={{ background: "linear-gradient(135deg, rgba(76,29,149,0.35) 0%, rgba(9,9,26,0.97) 60%)" }}
      >
        <div className="mx-auto max-w-2xl px-4 py-4 space-y-3">
          <div className="flex items-center gap-3">
            <button
              onClick={() => router.push("/support")}
              className="h-8 w-8 grid place-items-center rounded-xl border border-white/[0.07] bg-white/[0.03] text-white/40 hover:text-white/80 transition-all"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[10px] font-black font-mono text-zinc-600">{ticket.ticket_ref}</span>
                <span className="text-[10px] font-bold text-zinc-600 uppercase border border-white/[0.05] px-1.5 py-0.5 rounded-md">
                  {CATEGORY_LABELS[ticket.category] ?? ticket.category}
                </span>
                <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-black ${s.pill}`}>
                  <span className={`h-1.5 w-1.5 rounded-full ${s.dot}`} />
                  {s.label}
                </span>
              </div>
              <p className="text-sm font-black text-white mt-0.5 truncate">{ticket.subject}</p>
            </div>
          </div>

          {/* Resolved banner */}
          {isClosed && (
            <div className="flex items-center gap-2 rounded-xl border border-teal-500/20 bg-teal-500/[0.06] px-3 py-2">
              {ticket.status === "resolved" ? <CheckCircle2 className="h-3.5 w-3.5 text-teal-400 flex-shrink-0" /> : <Lock className="h-3.5 w-3.5 text-zinc-500 flex-shrink-0" />}
              <span className="text-xs font-semibold text-teal-300">
                {ticket.status === "resolved" ? "This ticket has been resolved" : "This ticket is closed"}
                {ticket.resolved_at && ` · ${fmtDate(ticket.resolved_at)}`}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* ── Messages ── */}
      <div className="flex-1 overflow-y-auto">
        <div className="mx-auto max-w-2xl px-4 py-5 space-y-4">
          {messages.length === 0 ? (
            <div className="flex items-center justify-center py-12 text-white/15 text-sm">
              <Loader2 className="h-4 w-4 animate-spin mr-2" /> Loading…
            </div>
          ) : (
            <>
              {messages.map((m) => <MsgBubble key={m.id} msg={m} />)}
              <div ref={endRef} />
            </>
          )}
        </div>
      </div>

      {/* ── Input ── */}
      {!isClosed ? (
        <div className="shrink-0 border-t border-white/[0.05] bg-zinc-950/80 backdrop-blur-sm">
          <div className="mx-auto max-w-2xl px-4 py-3">
            <div className="flex items-end gap-2 rounded-2xl border border-white/[0.07] bg-white/[0.03] px-3 py-2 focus-within:border-purple-500/30 transition-colors">
              <textarea
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void sendReply(); } }}
                placeholder="Reply to support team…"
                rows={1}
                className="flex-1 bg-transparent text-sm text-white/80 placeholder:text-white/15 outline-none resize-none leading-relaxed"
                style={{ maxHeight: 100, overflow: "auto" }}
              />
              <motion.button
                whileTap={{ scale: 0.9 }}
                type="button"
                onClick={sendReply}
                disabled={!input.trim() || sending}
                className="h-8 w-8 flex-shrink-0 rounded-xl grid place-items-center transition-all disabled:opacity-20"
                style={{ background: "linear-gradient(135deg,#7c3aed,#a855f7)" }}
              >
                {sending
                  ? <Loader2 className="h-3.5 w-3.5 text-white animate-spin" />
                  : <Send className="h-3.5 w-3.5 text-white" />}
              </motion.button>
            </div>
            <p className="mt-1.5 text-[9px] text-zinc-700 text-center">Enter to send · Shift+Enter for new line</p>
          </div>
        </div>
      ) : (
        <div className="shrink-0 border-t border-white/[0.05] px-4 py-3 text-center bg-zinc-950/80">
          <p className="text-[11px] text-zinc-600">
            <Lock className="inline h-2.5 w-2.5 mr-1 mb-0.5" />
            {ticket.status === "resolved" ? "Ticket resolved. Contact support to reopen." : "This ticket is closed."}
          </p>
        </div>
      )}
    </main>
  );
}
