"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { toast } from "sonner";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  EyeOff,
  Filter,
  Headphones,
  Loader2,
  Lock,
  MessageSquare,
  RefreshCw,
  Send,
  Tag,
  User,
  X,
  Zap,
} from "lucide-react";
import { useAuth } from "../../../components/auth/AuthProvider";

/* ════════════════ Types ════════════════ */
type TicketStatus = "open"|"waiting_customer"|"waiting_staff"|"in_progress"|"resolved"|"closed";
type Priority     = "low"|"medium"|"high"|"urgent";
type Category     = "technical"|"refund"|"payment"|"account"|"general";

interface Ticket {
  id:          number;
  ticket_ref:  string;
  user_id:     string;
  userName?:   string;
  category:    Category;
  priority:    Priority;
  status:      TicketStatus;
  subject:     string;
  created_at:  string;
  updated_at:  string;
  resolved_at: string | null;
  ownerName?:  string;
}

interface Message {
  id:         number;
  senderId:   string;
  senderName: string;
  senderRole: string | null;
  body:       string;
  isInternal: boolean;
  createdAt:  string;
  isOwn:      boolean;
}

/* ════════════════ Config ════════════════ */
const STATUS_CFG: Record<TicketStatus, { label: string; dot: string; pill: string }> = {
  open:             { label: "Open",                dot: "bg-emerald-400",  pill: "border-emerald-500/30 bg-emerald-500/10 text-emerald-300" },
  waiting_customer: { label: "Waiting Customer",    dot: "bg-amber-400",    pill: "border-amber-500/30 bg-amber-500/10 text-amber-300" },
  waiting_staff:    { label: "Waiting Staff",       dot: "bg-blue-400 animate-pulse", pill: "border-blue-500/30 bg-blue-500/10 text-blue-300" },
  in_progress:      { label: "In Progress",         dot: "bg-purple-400 animate-pulse", pill: "border-purple-500/30 bg-purple-500/10 text-purple-300" },
  resolved:         { label: "Resolved",            dot: "bg-teal-400",     pill: "border-teal-500/30 bg-teal-500/10 text-teal-300" },
  closed:           { label: "Closed",              dot: "bg-zinc-500",     pill: "border-zinc-700/40 bg-zinc-800/30 text-zinc-500" },
};

const PRIORITY_CFG: Record<Priority, { label: string; cls: string }> = {
  low:    { label: "Low",    cls: "border-zinc-700/40 bg-zinc-800/30 text-zinc-500" },
  medium: { label: "Medium", cls: "border-blue-500/25 bg-blue-500/10 text-blue-400" },
  high:   { label: "High",   cls: "border-amber-500/25 bg-amber-500/10 text-amber-400" },
  urgent: { label: "Urgent", cls: "border-red-500/30 bg-red-500/12 text-red-400" },
};

const CATEGORY_LABELS: Record<Category, string> = {
  technical: "Technical",
  refund:    "Refund",
  payment:   "Payment",
  account:   "Account",
  general:   "General",
};

function fmtTime(iso: string) {
  return new Date(iso).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" });
}
function fmtDate(iso: string) {
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}
function timeAgo(iso: string) {
  const diff = Date.now() - new Date(iso).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1)  return "just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

/* ════════════════ StatusPill ════════════════ */
function StatusPill({ status }: { status: TicketStatus }) {
  const c = STATUS_CFG[status];
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-black tracking-wide ${c.pill}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${c.dot}`} />
      {c.label}
    </span>
  );
}

function PriorityBadge({ priority }: { priority: Priority }) {
  const c = PRIORITY_CFG[priority];
  return (
    <span className={`inline-flex items-center rounded-md border px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wide ${c.cls}`}>
      {c.label}
    </span>
  );
}

/* ════════════════ Message bubble ════════════════ */
function MsgBubble({ msg }: { msg: Message }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className={`flex gap-3 ${msg.isOwn ? "flex-row-reverse" : "flex-row"} ${msg.isInternal ? "opacity-75" : ""}`}
    >
      <div className={`mt-0.5 h-7 w-7 flex-shrink-0 rounded-full grid place-items-center text-[10px] font-black
        ${msg.isOwn
          ? "bg-purple-600/50 text-purple-200 border border-purple-500/30"
          : "bg-zinc-700/60 text-zinc-300 border border-white/[0.07]"}`}>
        {msg.senderName.charAt(0).toUpperCase()}
      </div>
      <div className={`flex max-w-[75%] flex-col gap-1 ${msg.isOwn ? "items-end" : "items-start"}`}>
        <div className="flex items-center gap-2">
          <span className="text-[10px] font-bold text-zinc-500">{msg.isOwn ? "You" : msg.senderName}</span>
          {msg.isInternal && (
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/25 bg-amber-500/10 px-1.5 py-0.5 text-[9px] font-black text-amber-400">
              <EyeOff className="h-2 w-2" /> Internal
            </span>
          )}
        </div>
        <div
          className={`rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed break-words
            ${msg.isInternal
              ? "border border-amber-500/20 bg-amber-500/[0.06] text-amber-100/80"
              : msg.isOwn
              ? "text-white"
              : "border border-white/[0.06] bg-white/[0.04] text-white/80"}`}
          style={msg.isOwn && !msg.isInternal ? {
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

/* ════════════════ Ticket row ════════════════ */
function TicketRow({ t, active, onClick }: { t: Ticket; active: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className={`w-full flex items-start gap-3 px-3.5 py-3 text-left transition-all border-b border-white/[0.025]
        ${active ? "bg-purple-500/[0.12] shadow-[inset_2px_0_0_0_rgb(168,85,247)]" : "hover:bg-white/[0.03]"}`}
    >
      <div className="mt-0.5 flex-shrink-0">
        <div className="h-8 w-8 rounded-xl grid place-items-center border border-purple-500/20 bg-purple-500/10 text-purple-400">
          <Headphones className="h-3.5 w-3.5" />
        </div>
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5 mb-0.5">
          <span className="text-[9px] font-black font-mono text-zinc-600">{t.ticket_ref}</span>
          <PriorityBadge priority={t.priority} />
        </div>
        <p className={`text-xs font-bold truncate ${active ? "text-white" : "text-zinc-300"}`}>{t.subject}</p>
        <div className="flex items-center gap-2 mt-1">
          <StatusPill status={t.status} />
          <span className="text-[10px] text-zinc-600">{timeAgo(t.updated_at)}</span>
        </div>
        {t.userName && (
          <p className="text-[10px] text-zinc-600 mt-0.5 truncate flex items-center gap-1">
            <User className="h-2.5 w-2.5" />{t.userName}
          </p>
        )}
      </div>
    </button>
  );
}

/* ════════════════ STATUS DROPDOWN ════════════════ */
function StatusDropdown({ current, onChange }: { current: TicketStatus; onChange: (s: TicketStatus) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, []);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen(v => !v)}
        className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.08] bg-zinc-800/60 px-3 py-1.5 text-[11px] font-bold text-zinc-300 hover:border-purple-500/30 hover:text-white transition-all"
      >
        <StatusPill status={current} />
        <ChevronDown className={`h-3 w-3 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -6, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.96 }}
            transition={{ duration: 0.14 }}
            className="absolute right-0 top-[calc(100%+6px)] z-30 w-52 rounded-2xl border border-white/[0.08] bg-[#0f0e1f]/98 shadow-[0_16px_48px_rgba(0,0,0,0.6)] backdrop-blur-xl p-1.5"
          >
            {(Object.keys(STATUS_CFG) as TicketStatus[]).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => { onChange(s); setOpen(false); }}
                className={`w-full flex items-center gap-2 rounded-xl px-3 py-2 text-left transition-all
                  ${s === current ? "bg-purple-500/10" : "hover:bg-white/[0.04]"}`}
              >
                <StatusPill status={s} />
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/* ════════════════ PRIORITY DROPDOWN ════════════════ */
function PriorityDropdown({ current, onChange }: { current: Priority; onChange: (p: Priority) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, []);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen(v => !v)}
        className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.08] bg-zinc-800/60 px-3 py-1.5 text-[11px] font-bold text-zinc-300 hover:border-purple-500/30 hover:text-white transition-all"
      >
        <PriorityBadge priority={current} />
        <ChevronDown className={`h-3 w-3 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -6, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.96 }}
            transition={{ duration: 0.14 }}
            className="absolute right-0 top-[calc(100%+6px)] z-30 w-36 rounded-2xl border border-white/[0.08] bg-[#0f0e1f]/98 shadow-[0_16px_48px_rgba(0,0,0,0.6)] backdrop-blur-xl p-1.5"
          >
            {(["low","medium","high","urgent"] as Priority[]).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => { onChange(p); setOpen(false); }}
                className={`w-full flex items-center gap-2 rounded-xl px-3 py-2 text-left transition-all
                  ${p === current ? "bg-purple-500/10" : "hover:bg-white/[0.04]"}`}
              >
                <PriorityBadge priority={p} />
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/* ════════════════ MAIN PAGE ════════════════ */
export default function AdminSupportPage() {
  const { accessToken } = useAuth();
  const searchParams = useSearchParams();

  const [tickets,      setTickets]      = useState<Ticket[]>([]);
  const [activeId,     setActiveId]     = useState<number | null>(null);
  const [messages,     setMessages]     = useState<Message[]>([]);
  const [activeTicket, setActiveTicket] = useState<Ticket | null>(null);
  const [ticketsLoading, setTicketsLoading] = useState(false);
  const [msgsLoading,    setMsgsLoading]    = useState(false);
  const [input,        setInput]        = useState("");
  const [isInternal,   setIsInternal]   = useState(false);
  const [sending,      setSending]      = useState(false);
  const [updatingStatus,   setUpdatingStatus]   = useState(false);
  const [updatingPriority, setUpdatingPriority] = useState(false);

  // Filters
  const [filterStatus,   setFilterStatus]   = useState("");
  const [filterCategory, setFilterCategory] = useState("");
  const [showFilters,    setShowFilters]    = useState(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const activeIdRef    = useRef<number | null>(null);
  activeIdRef.current  = activeId;

  const hdrs = useCallback(() => ({
    Authorization: `Bearer ${accessToken}`,
    "Content-Type": "application/json",
  }), [accessToken]);

  /* ── Load tickets list ── */
  const loadTickets = useCallback(async (silent = false) => {
    if (!accessToken) return;
    if (!silent) setTicketsLoading(true);
    try {
      const params = new URLSearchParams();
      if (filterStatus)   params.set("status",   filterStatus);
      if (filterCategory) params.set("category", filterCategory);
      const res  = await fetch(`/api/tickets?${params}`, { headers: hdrs() });
      const json = await res.json() as { success: boolean; data: Ticket[] };
      if (json.success) setTickets(json.data ?? []);
    } catch {}
    if (!silent) setTicketsLoading(false);
  }, [accessToken, hdrs, filterStatus, filterCategory]);

  /* ── Load ticket detail + messages ── */
  const loadTicket = useCallback(async (id: number) => {
    if (!accessToken) return;
    setMsgsLoading(true);
    try {
      const res  = await fetch(`/api/tickets/${id}`, { headers: hdrs() });
      const json = await res.json() as { success: boolean; ticket: Ticket; messages: Message[] };
      if (json.success) {
        setActiveTicket(json.ticket);
        setMessages(json.messages ?? []);
      }
    } catch {}
    setMsgsLoading(false);
  }, [accessToken, hdrs]);

  /* ── Initial load + URL param ── */
  useEffect(() => {
    void loadTickets();
  }, [loadTickets]);

  useEffect(() => {
    const fromUrl = searchParams.get("ticket");
    if (fromUrl) {
      const tid = Number(fromUrl);
      if (!isNaN(tid)) { setActiveId(tid); void loadTicket(tid); }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ── Polling ── */
  useEffect(() => {
    const interval = setInterval(() => {
      void loadTickets(true);
      if (activeIdRef.current) void loadTicket(activeIdRef.current);
    }, 15_000);
    return () => clearInterval(interval);
  }, [loadTickets, loadTicket]);

  /* ── Auto-scroll ── */
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  /* ── Select ticket ── */
  function selectTicket(t: Ticket) {
    setActiveId(t.id);
    setActiveTicket(t);
    setMessages([]);
    setInput("");
    setIsInternal(false);
    void loadTicket(t.id);
  }

  /* ── Send reply ── */
  async function sendReply() {
    const text = input.trim();
    if (!text || !activeId || sending) return;
    setSending(true);
    try {
      const res  = await fetch(`/api/tickets/${activeId}/messages`, {
        method: "POST",
        headers: hdrs(),
        body: JSON.stringify({ body: text, is_internal: isInternal }),
      });
      const json = await res.json() as { success: boolean; error?: string };
      if (json.success) {
        setInput("");
        await loadTicket(activeId);
        await loadTickets(true);
      } else {
        toast.error(json.error ?? "Failed to send");
      }
    } catch { toast.error("Failed to send"); }
    setSending(false);
  }

  /* ── Update status ── */
  async function updateStatus(status: TicketStatus) {
    if (!activeId) return;
    setUpdatingStatus(true);
    try {
      const res  = await fetch(`/api/tickets/${activeId}`, {
        method: "PATCH", headers: hdrs(), body: JSON.stringify({ status }),
      });
      const json = await res.json() as { success: boolean; ticket?: Ticket; error?: string };
      if (json.success && json.ticket) {
        setActiveTicket(json.ticket);
        setTickets((prev) => prev.map((t) => t.id === activeId ? { ...t, ...json.ticket } : t));
        toast.success("Status updated");
      } else { toast.error(json.error ?? "Failed"); }
    } catch { toast.error("Failed"); }
    setUpdatingStatus(false);
  }

  /* ── Update priority ── */
  async function updatePriority(priority: Priority) {
    if (!activeId) return;
    setUpdatingPriority(true);
    try {
      const res  = await fetch(`/api/tickets/${activeId}`, {
        method: "PATCH", headers: hdrs(), body: JSON.stringify({ priority }),
      });
      const json = await res.json() as { success: boolean; ticket?: Ticket; error?: string };
      if (json.success && json.ticket) {
        setActiveTicket(json.ticket);
        setTickets((prev) => prev.map((t) => t.id === activeId ? { ...t, ...json.ticket } : t));
        toast.success("Priority updated");
      } else { toast.error(json.error ?? "Failed"); }
    } catch { toast.error("Failed"); }
    setUpdatingPriority(false);
  }

  /* ── Stats ── */
  const openCount    = tickets.filter(t => t.status === "open").length;
  const urgentCount  = tickets.filter(t => t.priority === "urgent").length;
  const waitingCount = tickets.filter(t => t.status === "waiting_staff").length;

  /* ════════════════ RENDER ════════════════ */
  return (
    <div className="flex h-[calc(100vh-120px)] overflow-hidden rounded-[1.75rem] border border-white/[0.06] bg-[#07071A]">

      {/* ══ SIDEBAR ══ */}
      <div className="flex w-[300px] shrink-0 flex-col border-r border-white/[0.04]" style={{ background: "rgba(5,5,18,0.95)" }}>

        {/* Header */}
        <div className="shrink-0 border-b border-white/[0.04] px-4 py-3.5">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <div className="grid h-7 w-7 place-items-center rounded-xl border border-purple-500/20 bg-purple-500/10">
                <Headphones className="h-3.5 w-3.5 text-purple-400" />
              </div>
              <span className="text-[11px] font-black uppercase tracking-widest text-white/25">Support</span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => setShowFilters(v => !v)}
                className={`h-7 w-7 grid place-items-center rounded-lg transition-all ${showFilters ? "bg-purple-500/15 text-purple-300 border border-purple-500/25" : "text-zinc-600 hover:text-zinc-300"}`}
              >
                <Filter className="h-3 w-3" />
              </button>
              <button
                onClick={() => void loadTickets()}
                className="h-7 w-7 grid place-items-center rounded-lg text-zinc-600 hover:text-zinc-300 transition-all"
              >
                <RefreshCw className="h-3 w-3" />
              </button>
            </div>
          </div>

          {/* Stats row */}
          <div className="grid grid-cols-3 gap-1.5">
            {[
              { label: "Open",    value: openCount,    accent: "text-emerald-400" },
              { label: "Urgent",  value: urgentCount,  accent: "text-red-400" },
              { label: "Waiting", value: waitingCount, accent: "text-blue-400" },
            ].map(({ label, value, accent }) => (
              <div key={label} className="rounded-xl border border-white/[0.04] bg-white/[0.02] px-2 py-1.5 text-center">
                <p className={`text-base font-black tabular-nums ${accent}`}>{value}</p>
                <p className="text-[9px] font-bold text-zinc-600 uppercase tracking-wider">{label}</p>
              </div>
            ))}
          </div>

          {/* Filters */}
          <AnimatePresence>
            {showFilters && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: "auto", opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                className="overflow-hidden mt-3 space-y-2"
              >
                <select
                  value={filterStatus}
                  onChange={(e) => setFilterStatus(e.target.value)}
                  className="w-full rounded-xl border border-white/[0.07] bg-zinc-900/70 px-3 py-2 text-xs text-white outline-none"
                >
                  <option value="">All Statuses</option>
                  {(Object.keys(STATUS_CFG) as TicketStatus[]).map(s => (
                    <option key={s} value={s}>{STATUS_CFG[s].label}</option>
                  ))}
                </select>
                <select
                  value={filterCategory}
                  onChange={(e) => setFilterCategory(e.target.value)}
                  className="w-full rounded-xl border border-white/[0.07] bg-zinc-900/70 px-3 py-2 text-xs text-white outline-none"
                >
                  <option value="">All Categories</option>
                  {(Object.keys(CATEGORY_LABELS) as Category[]).map(c => (
                    <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>
                  ))}
                </select>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Ticket list */}
        <div className="flex-1 overflow-y-auto">
          {ticketsLoading ? (
            <div className="flex items-center justify-center h-24 gap-2 text-white/20">
              <Loader2 className="h-4 w-4 animate-spin" />
              <span className="text-xs">Loading…</span>
            </div>
          ) : tickets.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-32 gap-2 text-white/15">
              <Headphones className="h-8 w-8 opacity-30" />
              <span className="text-xs">No tickets</span>
            </div>
          ) : (
            tickets.map((t) => (
              <TicketRow key={t.id} t={t} active={activeId === t.id} onClick={() => selectTicket(t)} />
            ))
          )}
        </div>
      </div>

      {/* ══ MAIN AREA ══ */}
      <div className="flex flex-1 flex-col overflow-hidden min-w-0">
        {!activeId ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-5 text-center p-8">
            <div className="h-20 w-20 rounded-3xl border border-white/[0.04] bg-white/[0.02] grid place-items-center">
              <Headphones className="h-9 w-9 text-white/[0.06]" />
            </div>
            <div>
              <p className="text-white/20 text-sm font-bold">Select a ticket</p>
              <p className="text-white/10 text-xs mt-1">Choose a support ticket from the list</p>
            </div>
          </div>
        ) : (
          <>
            {/* ── Ticket header ── */}
            <div
              className="shrink-0 border-b border-white/[0.06] px-5 py-3.5"
              style={{ background: "linear-gradient(135deg, rgba(76,29,149,0.35) 0%, rgba(10,7,28,0.97) 60%)" }}
            >
              {activeTicket ? (
                <div className="space-y-2.5">
                  <div className="flex items-start gap-3">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-[10px] font-black font-mono text-zinc-600">{activeTicket.ticket_ref}</span>
                        <span className="text-[10px] font-bold text-zinc-600 uppercase tracking-wider border border-white/[0.06] px-1.5 py-0.5 rounded-md">
                          {CATEGORY_LABELS[activeTicket.category]}
                        </span>
                      </div>
                      <p className="text-base font-black text-white mt-0.5 leading-tight">{activeTicket.subject}</p>
                      <div className="flex items-center gap-2 mt-1 flex-wrap">
                        {activeTicket.ownerName && (
                          <span className="flex items-center gap-1 text-[10px] text-zinc-500">
                            <User className="h-2.5 w-2.5" />{activeTicket.ownerName}
                          </span>
                        )}
                        <span className="text-[10px] text-zinc-600">
                          {fmtDate(activeTicket.created_at)}
                        </span>
                      </div>
                    </div>

                    {/* Controls */}
                    <div className="flex items-center gap-2 flex-shrink-0 flex-wrap justify-end">
                      {updatingStatus ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-zinc-500" />
                      ) : (
                        <StatusDropdown current={activeTicket.status} onChange={updateStatus} />
                      )}
                      {updatingPriority ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-zinc-500" />
                      ) : (
                        <PriorityDropdown current={activeTicket.priority} onChange={updatePriority} />
                      )}
                    </div>
                  </div>

                  {/* Resolved */}
                  {(activeTicket.status === "resolved" || activeTicket.status === "closed") && (
                    <div className="flex items-center gap-2 rounded-xl border border-teal-500/20 bg-teal-500/[0.06] px-3 py-2">
                      <CheckCircle2 className="h-3.5 w-3.5 text-teal-400 flex-shrink-0" />
                      <span className="text-xs font-semibold text-teal-300">
                        {activeTicket.status === "resolved" ? "Resolved" : "Closed"}
                        {activeTicket.resolved_at && ` · ${fmtDate(activeTicket.resolved_at)}`}
                      </span>
                    </div>
                  )}
                </div>
              ) : (
                <div className="h-12 animate-pulse rounded-xl bg-white/[0.04]" />
              )}
            </div>

            {/* ── Messages ── */}
            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4" style={{ scrollbarWidth: "thin", scrollbarColor: "rgba(255,255,255,0.06) transparent" }}>
              {msgsLoading ? (
                <div className="flex items-center justify-center h-full gap-2 text-white/15">
                  <Loader2 className="h-5 w-5 animate-spin" />
                </div>
              ) : messages.length === 0 ? (
                <div className="flex items-center justify-center h-full text-white/15 text-sm">
                  No messages yet
                </div>
              ) : (
                <>
                  {messages.map((m) => <MsgBubble key={m.id} msg={m} />)}
                  <div ref={messagesEndRef} />
                </>
              )}
            </div>

            {/* ── Input ── */}
            <div className="shrink-0 px-4 py-3 border-t border-white/[0.05]" style={{ background: "rgba(5,5,18,0.8)" }}>

              {/* Internal note toggle */}
              <div className="flex items-center gap-2 mb-2">
                <button
                  type="button"
                  onClick={() => setIsInternal(v => !v)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[10px] font-bold transition-all
                    ${isInternal
                      ? "border-amber-500/30 bg-amber-500/10 text-amber-300"
                      : "border-white/[0.06] bg-zinc-800/50 text-zinc-500 hover:text-zinc-300"}`}
                >
                  <EyeOff className="h-2.5 w-2.5" />
                  {isInternal ? "Internal note (staff only)" : "Public reply"}
                </button>
              </div>

              <div className={`flex items-end gap-2 rounded-2xl border px-3 py-2 transition-colors
                ${isInternal
                  ? "border-amber-500/25 bg-amber-500/[0.04] focus-within:border-amber-500/40"
                  : "border-white/[0.07] bg-white/[0.03] focus-within:border-purple-500/30"}`}
              >
                <textarea
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void sendReply(); } }}
                  placeholder={isInternal ? "Internal note (not visible to customer)…" : "Type a reply…"}
                  rows={1}
                  className="flex-1 bg-transparent text-sm text-white/80 placeholder:text-white/15 outline-none resize-none leading-relaxed"
                  style={{ maxHeight: 96, overflow: "auto" }}
                />
                <motion.button
                  whileTap={{ scale: 0.9 }}
                  type="button"
                  onClick={sendReply}
                  disabled={!input.trim() || sending}
                  className={`h-8 w-8 flex-shrink-0 rounded-xl grid place-items-center transition-all disabled:opacity-25
                    ${isInternal
                      ? "bg-amber-600/80 hover:bg-amber-500"
                      : "hover:opacity-90"}`}
                  style={!isInternal ? { background: "linear-gradient(135deg,#7c3aed,#a855f7)" } : {}}
                >
                  {sending
                    ? <Loader2 className="h-3.5 w-3.5 text-white animate-spin" />
                    : <Send className="h-3.5 w-3.5 text-white" />}
                </motion.button>
              </div>
              <p className="mt-1.5 text-[9px] text-zinc-700">Enter to send · Shift+Enter for new line</p>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
