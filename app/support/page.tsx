"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { toast } from "sonner";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  ChevronRight,
  Clock,
  Headphones,
  Loader2,
  MessageSquare,
  Plus,
  Send,
  X,
} from "lucide-react";
import { useAuth } from "../../components/auth/AuthProvider";
import { useLanguage } from "../../lib/i18n/LanguageProvider";

/* ════════════════ Types ════════════════ */
type TicketStatus = "open"|"waiting_customer"|"waiting_staff"|"in_progress"|"resolved"|"closed";
type Category     = "technical"|"refund"|"payment"|"account"|"general";

interface Ticket {
  id:         number;
  ticket_ref: string;
  category:   Category;
  priority:   string;
  status:     TicketStatus;
  subject:    string;
  created_at: string;
  updated_at: string;
}

/* ════════════════ Config ════════════════ */
const STATUS_CFG: Record<TicketStatus, { label: string; dot: string; pill: string }> = {
  open:             { label: "Open",              dot: "bg-emerald-400",  pill: "border-emerald-500/30 bg-emerald-500/10 text-emerald-300" },
  waiting_customer: { label: "Awaiting Reply",    dot: "bg-amber-400",    pill: "border-amber-500/30 bg-amber-500/10 text-amber-300" },
  waiting_staff:    { label: "Staff Reviewing",   dot: "bg-blue-400 animate-pulse", pill: "border-blue-500/30 bg-blue-500/10 text-blue-300" },
  in_progress:      { label: "In Progress",       dot: "bg-purple-400",   pill: "border-purple-500/30 bg-purple-500/10 text-purple-300" },
  resolved:         { label: "Resolved ✓",        dot: "bg-teal-400",     pill: "border-teal-500/30 bg-teal-500/10 text-teal-300" },
  closed:           { label: "Closed",            dot: "bg-zinc-500",     pill: "border-zinc-700/40 bg-zinc-800/30 text-zinc-500" },
};

const CATEGORY_OPTIONS: { value: Category; label: string; desc: string; icon: string }[] = [
  { value: "technical", label: "Technical Issue",  desc: "App bugs, errors, or problems",       icon: "🔧" },
  { value: "refund",    label: "Refund Request",   desc: "Request a refund for an order",        icon: "💸" },
  { value: "payment",   label: "Payment Issue",    desc: "Problems with payments or transfers",  icon: "💳" },
  { value: "account",   label: "Account Issue",    desc: "Account access, profile, or login",    icon: "👤" },
  { value: "general",   label: "General Support",  desc: "Any other questions or inquiries",     icon: "💬" },
];

function timeAgo(iso: string) {
  const d = Date.now() - new Date(iso).getTime();
  const m = Math.floor(d / 60000);
  if (m < 1)  return "just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

/* ════════════════ New Ticket Form ════════════════ */
function NewTicketForm({ onSuccess, onCancel, accessToken }: {
  onSuccess: (t: Ticket) => void;
  onCancel: () => void;
  accessToken: string;
}) {
  const [category, setCategory] = useState<Category | "">("");
  const [subject,  setSubject]  = useState("");
  const [message,  setMessage]  = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function submit() {
    if (!category) { toast.error("Please select a category"); return; }
    if (subject.trim().length < 3) { toast.error("Subject too short"); return; }
    if (message.trim().length < 5) { toast.error("Please describe your issue"); return; }
    setSubmitting(true);
    try {
      const res  = await fetch("/api/tickets", {
        method: "POST",
        headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({ category, subject: subject.trim(), message: message.trim() }),
      });
      const json = await res.json() as { success: boolean; ticket?: { id: number; ticket_ref: string }; error?: string };
      if (json.success && json.ticket) {
        toast.success("Support ticket created!");
        onSuccess({ ...json.ticket, category: category as Category, priority: "medium", status: "open", subject: subject.trim(), created_at: new Date().toISOString(), updated_at: new Date().toISOString() });
      } else {
        toast.error(json.error ?? "Failed to create ticket");
      }
    } catch { toast.error("Failed to create ticket"); }
    setSubmitting(false);
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      transition={{ duration: 0.3 }}
      className="rounded-3xl border border-purple-500/20 bg-purple-500/[0.04] p-5 space-y-5"
    >
      <div className="flex items-center justify-between">
        <h2 className="text-base font-black text-white">New Support Ticket</h2>
        <button
          type="button"
          onClick={onCancel}
          className="h-8 w-8 grid place-items-center rounded-xl text-zinc-500 hover:text-white hover:bg-white/[0.06] transition-all"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Category selector */}
      <div className="space-y-2">
        <label className="text-[10px] font-black uppercase tracking-widest text-zinc-500">Category *</label>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {CATEGORY_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => setCategory(opt.value)}
              className={`flex items-center gap-3 rounded-2xl border p-3 text-left transition-all
                ${category === opt.value
                  ? "border-purple-500/40 bg-purple-500/10 shadow-[0_0_16px_rgba(168,85,247,0.1)]"
                  : "border-white/[0.06] bg-zinc-900/40 hover:border-white/[0.12]"}`}
            >
              <span className="text-xl flex-shrink-0">{opt.icon}</span>
              <div className="min-w-0">
                <p className={`text-sm font-bold ${category === opt.value ? "text-purple-200" : "text-zinc-200"}`}>{opt.label}</p>
                <p className="text-[10px] text-zinc-600 truncate">{opt.desc}</p>
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Subject */}
      <div className="space-y-1.5">
        <label className="text-[10px] font-black uppercase tracking-widest text-zinc-500">Subject *</label>
        <input
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          placeholder="Brief description of your issue"
          maxLength={200}
          className="w-full rounded-xl border border-white/[0.08] bg-zinc-900/70 px-3.5 py-2.5 text-sm text-white outline-none placeholder:text-zinc-600 transition focus:border-purple-500/50 focus:ring-1 focus:ring-purple-500/20"
        />
        <p className="text-[10px] text-zinc-700 text-right">{subject.length}/200</p>
      </div>

      {/* Message */}
      <div className="space-y-1.5">
        <label className="text-[10px] font-black uppercase tracking-widest text-zinc-500">Description *</label>
        <textarea
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="Describe your issue in detail. Include any relevant order numbers, error messages, or screenshots…"
          rows={5}
          maxLength={5000}
          className="w-full rounded-xl border border-white/[0.08] bg-zinc-900/70 px-3.5 py-2.5 text-sm text-white outline-none placeholder:text-zinc-600 transition focus:border-purple-500/50 focus:ring-1 focus:ring-purple-500/20 resize-none leading-relaxed"
        />
        <p className="text-[10px] text-zinc-700 text-right">{message.length}/5000</p>
      </div>

      {/* Submit */}
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={submit}
          disabled={submitting || !category || subject.trim().length < 3}
          className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-purple-600 to-fuchsia-600 px-5 py-2.5 text-sm font-black text-white shadow-[0_0_20px_rgba(168,85,247,0.25)] transition hover:shadow-[0_0_36px_rgba(168,85,247,0.4)] hover:scale-[1.02] active:scale-[0.98] disabled:opacity-40 disabled:cursor-not-allowed"
        >
          {submitting
            ? <Loader2 className="h-4 w-4 animate-spin" />
            : <Send className="h-4 w-4" />}
          {submitting ? "Submitting…" : "Submit Ticket"}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="px-4 py-2.5 text-sm font-semibold text-zinc-500 hover:text-zinc-200 transition-colors"
        >
          Cancel
        </button>
      </div>
    </motion.div>
  );
}

/* ════════════════ Ticket card ════════════════ */
function TicketCard({ t }: { t: Ticket }) {
  const router = useRouter();
  const s = STATUS_CFG[t.status];
  const cat = CATEGORY_OPTIONS.find(c => c.value === t.category);

  return (
    <motion.button
      layout
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      type="button"
      onClick={() => router.push(`/support/${t.id}`)}
      className="w-full flex items-center gap-4 rounded-2xl border border-white/[0.06] bg-zinc-900/40 px-4 py-3.5 text-left transition-all hover:border-purple-500/20 hover:bg-purple-500/[0.04] group"
    >
      <div className="h-10 w-10 flex-shrink-0 rounded-xl grid place-items-center border border-purple-500/15 bg-purple-500/[0.07] text-lg">
        {cat?.icon ?? "🎫"}
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 mb-0.5">
          <span className="text-[10px] font-black font-mono text-zinc-600">{t.ticket_ref}</span>
          <span className="text-[10px] font-bold text-zinc-600 uppercase border border-white/[0.05] px-1.5 py-0.5 rounded-md">
            {cat?.label ?? t.category}
          </span>
        </div>
        <p className="text-sm font-bold text-white truncate group-hover:text-purple-100 transition-colors">{t.subject}</p>
        <p className="text-[10px] text-zinc-600 mt-0.5">{timeAgo(t.updated_at)}</p>
      </div>
      <div className="flex flex-col items-end gap-1.5 flex-shrink-0">
        <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-black ${s.pill}`}>
          <span className={`h-1.5 w-1.5 rounded-full ${s.dot}`} />
          {s.label}
        </span>
        <ChevronRight className="h-3.5 w-3.5 text-zinc-600 group-hover:text-purple-400 transition-colors" />
      </div>
    </motion.button>
  );
}

/* ════════════════ MAIN PAGE ════════════════ */
export default function SupportPage() {
  const { accessToken, isLoading } = useAuth();
  const { translate } = useLanguage();
  const router = useRouter();

  const [tickets,     setTickets]     = useState<Ticket[]>([]);
  const [loading,     setLoading]     = useState(true);
  const [showNewForm, setShowNewForm] = useState(false);

  useEffect(() => {
    if (!isLoading && !accessToken) router.replace("/login");
  }, [accessToken, isLoading, router]);

  const loadTickets = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    try {
      const res  = await fetch("/api/tickets", {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      const json = await res.json() as { success: boolean; data: Ticket[] };
      if (json.success) setTickets(json.data ?? []);
    } catch {}
    setLoading(false);
  }, [accessToken]);

  useEffect(() => { void loadTickets(); }, [loadTickets]);

  if (isLoading || !accessToken) return null;

  const activeTickets   = tickets.filter(t => !["resolved","closed"].includes(t.status));
  const resolvedTickets = tickets.filter(t =>  ["resolved","closed"].includes(t.status));

  return (
    <main className="min-h-screen bg-zinc-950 text-white">
      {/* Ambient */}
      <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
        <div className="absolute -top-40 -left-40 h-[500px] w-[500px] rounded-full bg-purple-700/[0.06] blur-[140px]" />
        <div className="absolute bottom-0 right-0 h-[350px] w-[350px] rounded-full bg-fuchsia-600/[0.04] blur-[120px]" />
      </div>

      <div className="mx-auto max-w-2xl px-4 py-8 sm:px-6 space-y-5">

        {/* Top nav */}
        <div className="flex items-center justify-between">
          <button
            onClick={() => router.back()}
            className="inline-flex items-center gap-2 rounded-xl border border-white/[0.08] bg-zinc-900/60 px-4 py-2 text-sm font-semibold text-zinc-400 transition hover:border-purple-500/25 hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" />
            Back
          </button>
          <div className="inline-flex items-center gap-2 rounded-xl border border-purple-500/20 bg-purple-500/[0.08] px-4 py-2 text-sm font-semibold text-purple-300">
            <Headphones className="h-4 w-4" />
            Support Tickets
          </div>
        </div>

        {/* Hero */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35 }}
          className="rounded-3xl border border-white/[0.07] bg-zinc-900/50 p-6"
        >
          <div className="flex items-center gap-4">
            <div className="grid h-14 w-14 flex-shrink-0 place-items-center rounded-2xl border border-purple-500/20 bg-purple-500/10">
              <Headphones className="h-7 w-7 text-purple-400" />
            </div>
            <div className="flex-1 min-w-0">
              <h1 className="text-xl font-black text-white">Support Center</h1>
              <p className="text-sm text-zinc-500 mt-0.5">
                Submit a ticket for technical issues, refunds, payment problems, or account help.
              </p>
            </div>
            {!showNewForm && (
              <button
                type="button"
                onClick={() => setShowNewForm(true)}
                className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-purple-600 to-fuchsia-600 px-4 py-2.5 text-sm font-black text-white shadow-[0_0_20px_rgba(168,85,247,0.2)] transition hover:shadow-[0_0_32px_rgba(168,85,247,0.35)] hover:scale-[1.02] active:scale-[0.98] flex-shrink-0"
              >
                <Plus className="h-4 w-4" />
                New Ticket
              </button>
            )}
          </div>

          {/* Quick links */}
          <div className="mt-5 grid grid-cols-3 gap-2">
            {[
              { href: "/chat",    icon: MessageSquare, label: "Order Chat",  desc: "Payment & delivery" },
              { href: "/account", icon: CheckCircle2,  label: "My Account",  desc: "Profile & stats"    },
              { href: "/#",       icon: AlertCircle,   label: "Help Center", desc: "FAQ & guides"       },
            ].map(({ href, icon: Icon, label, desc }) => (
              <Link
                key={label}
                href={href}
                className="flex flex-col items-center gap-1.5 rounded-2xl border border-white/[0.05] bg-zinc-900/50 p-3 text-center transition hover:border-purple-500/20 hover:bg-purple-500/[0.04]"
              >
                <Icon className="h-4 w-4 text-zinc-500" />
                <p className="text-[11px] font-bold text-zinc-300">{label}</p>
                <p className="text-[10px] text-zinc-600">{desc}</p>
              </Link>
            ))}
          </div>
        </motion.div>

        {/* New ticket form */}
        <AnimatePresence>
          {showNewForm && (
            <NewTicketForm
              accessToken={accessToken}
              onCancel={() => setShowNewForm(false)}
              onSuccess={(t) => {
                setTickets(prev => [t, ...prev]);
                setShowNewForm(false);
                router.push(`/support/${t.id}`);
              }}
            />
          )}
        </AnimatePresence>

        {/* Ticket list */}
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-12 text-white/20">
            <Loader2 className="h-5 w-5 animate-spin" />
            <span className="text-sm">Loading tickets…</span>
          </div>
        ) : tickets.length === 0 && !showNewForm ? (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="flex flex-col items-center justify-center py-16 gap-4 text-center"
          >
            <div className="grid h-16 w-16 place-items-center rounded-2xl border border-white/[0.05] bg-zinc-800/50 text-zinc-600">
              <Headphones className="h-7 w-7" />
            </div>
            <div>
              <p className="text-sm font-bold text-zinc-400">No support tickets yet</p>
              <p className="text-xs text-zinc-600 mt-0.5">Submit a ticket and our team will help you.</p>
            </div>
            <button
              type="button"
              onClick={() => setShowNewForm(true)}
              className="inline-flex items-center gap-2 rounded-2xl border border-purple-500/20 bg-purple-500/10 px-5 py-2.5 text-sm font-bold text-purple-300 transition hover:bg-purple-500/20"
            >
              <Plus className="h-4 w-4" />
              Create your first ticket
            </button>
          </motion.div>
        ) : (
          <div className="space-y-5">
            {activeTickets.length > 0 && (
              <section className="space-y-3">
                <p className="text-[10px] font-black uppercase tracking-widest text-zinc-600">
                  Active Tickets ({activeTickets.length})
                </p>
                <div className="space-y-2">
                  {activeTickets.map(t => <TicketCard key={t.id} t={t} />)}
                </div>
              </section>
            )}
            {resolvedTickets.length > 0 && (
              <section className="space-y-3">
                <p className="text-[10px] font-black uppercase tracking-widest text-zinc-600">
                  Resolved / Closed ({resolvedTickets.length})
                </p>
                <div className="space-y-2 opacity-60">
                  {resolvedTickets.map(t => <TicketCard key={t.id} t={t} />)}
                </div>
              </section>
            )}
          </div>
        )}

      </div>
    </main>
  );
}
