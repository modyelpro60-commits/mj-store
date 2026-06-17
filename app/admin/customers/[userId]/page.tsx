"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { toast } from "sonner";
import {
  ArrowLeft,
  Award,
  CheckCircle2,
  ChevronDown,
  Clock,
  ExternalLink,
  FileText,
  Frame,
  Headphones,
  Heart,
  LoaderCircle,
  MessageSquare,
  Package,
  Plus,
  Send,
  Shield,
  ShoppingCart,
  Sparkles,
  Star,
  Tag,
  Trash2,
  TrendingUp,
  User,
  X,
  Zap,
} from "lucide-react";
import { useAuth } from "../../../../components/auth/AuthProvider";
import UserAvatar, { RoleBadgeChip, VerifiedBadge } from "../../../../components/ui/UserAvatar";
import CustomerLevelBadge from "../../../../components/loyalty/CustomerLevelBadge";
import VipBadge from "../../../../components/loyalty/VipBadge";

/* ══════════════════════════════════════════════════════════════════
   TYPES
══════════════════════════════════════════════════════════════════ */

interface CrmProfile {
  id: string; email: string | null; full_name: string | null;
  username: string | null; role: string; status: string;
  vip_tier: string | null; verified: boolean; created_at: string;
}

interface CrmStats {
  orders_count: number; completed_count: number; total_spent: number;
  avg_order_value: number; last_order_at: string | null;
  level: string; level_label: string; level_emoji: string;
  health_score: number; open_tickets: number;
  reviews_count: number;
}

interface OrderRow {
  id: number; product_name: string | null; price: number | string;
  status: string; created_at: string; payment_method: string | null;
}

interface TicketRow {
  id: number; ticket_ref: string; category: string; priority: string;
  status: string; subject: string; created_at: string; updated_at: string;
  resolved_at: string | null;
}

interface ChatMsg {
  id: number; sender_id: string | null; body: string;
  created_at: string; is_system?: boolean;
}

interface ReviewRow {
  id: number; rating: number; comment: string; created_at: string;
  products: { id: number; name: string } | null;
}

interface NoteRow {
  id: number; body: string; created_at: string;
  staff_id: string; staffName: string;
}

interface TagRow {
  id: number; tag: string; color: string; created_at: string;
}

interface TimelineEvent {
  id: string; type: string; title: string; detail: string;
  timestamp: string; color: string;
}

interface DbBadge {
  id: number; name: string; slug: string;
  icon_url: string | null; description: string | null; color: string;
}

interface ActiveFrame {
  id: number; name: string; slug: string;
  image_url: string | null; preview_url: string | null;
  frame_type: "static" | "animated"; category: string; rarity: string;
}

interface FrameOption {
  id: number; name: string; slug: string; rarity: string; is_active: boolean;
}

interface BadgeOption {
  id: number; name: string; slug: string; color: string;
}

interface CrmData {
  profile: CrmProfile;
  stats: CrmStats;
  orders: OrderRow[];
  tickets: TicketRow[];
  chat: { room_id: string | null; messages_count: number; last_message_at: string | null; messages: ChatMsg[] };
  reviews: ReviewRow[];
  notes: NoteRow[];
  tags: TagRow[];
  timeline: TimelineEvent[];
  frame: ActiveFrame | null;
  badges: DbBadge[];
}

/* ══════════════════════════════════════════════════════════════════
   CONFIG
══════════════════════════════════════════════════════════════════ */

const TAG_COLORS: Record<string, { bg: string; text: string; border: string }> = {
  purple: { bg: "bg-purple-500/15", text: "text-purple-300", border: "border-purple-500/30" },
  blue:   { bg: "bg-blue-500/15",   text: "text-blue-300",   border: "border-blue-500/30" },
  green:  { bg: "bg-emerald-500/15",text: "text-emerald-300",border: "border-emerald-500/30" },
  amber:  { bg: "bg-amber-500/15",  text: "text-amber-300",  border: "border-amber-500/30" },
  red:    { bg: "bg-red-500/15",    text: "text-red-300",    border: "border-red-500/30" },
  pink:   { bg: "bg-pink-500/15",   text: "text-pink-300",   border: "border-pink-500/30" },
  cyan:   { bg: "bg-cyan-500/15",   text: "text-cyan-300",   border: "border-cyan-500/30" },
  orange: { bg: "bg-orange-500/15", text: "text-orange-300", border: "border-orange-500/30" },
};
const TAG_COLOR_KEYS = Object.keys(TAG_COLORS);

const STATUS_CLZ: Record<string, string> = {
  Active:    "border-emerald-500/25 bg-emerald-500/10 text-emerald-300",
  Suspended: "border-yellow-500/25 bg-yellow-500/10 text-yellow-300",
  Banned:    "border-red-500/25 bg-red-500/10 text-red-300",
};

const ORDER_STATUS_CLZ: Record<string, string> = {
  Completed:       "text-emerald-400",
  Pending:         "text-amber-400",
  Rejected:        "text-red-400",
  Cancelled:       "text-zinc-500",
  "Awaiting Payment": "text-sky-400",
};

const TICKET_STATUS_CLZ: Record<string, string> = {
  open:             "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
  waiting_customer: "border-amber-500/30 bg-amber-500/10 text-amber-300",
  waiting_staff:    "border-blue-500/30 bg-blue-500/10 text-blue-300",
  in_progress:      "border-purple-500/30 bg-purple-500/10 text-purple-300",
  resolved:         "border-teal-500/30 bg-teal-500/10 text-teal-300",
  closed:           "border-zinc-600/30 bg-zinc-800/30 text-zinc-500",
};

const TICKET_STATUS_LABEL: Record<string, string> = {
  open: "Open", waiting_customer: "Awaiting Reply",
  waiting_staff: "In Review", in_progress: "In Progress",
  resolved: "Resolved", closed: "Closed",
};

const PRIORITY_CLZ: Record<string, string> = {
  low:    "text-zinc-400",
  medium: "text-blue-400",
  high:   "text-orange-400",
  urgent: "text-red-400",
};

const TIMELINE_COLORS: Record<string, string> = {
  emerald: "bg-emerald-500/20 text-emerald-400",
  red:     "bg-red-500/20 text-red-400",
  amber:   "bg-amber-500/20 text-amber-400",
  violet:  "bg-violet-500/20 text-violet-400",
  teal:    "bg-teal-500/20 text-teal-400",
  blue:    "bg-blue-500/20 text-blue-400",
};

/* ══════════════════════════════════════════════════════════════════
   HELPERS
══════════════════════════════════════════════════════════════════ */

function fmtDate(iso: string | null | undefined) {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

function fmtMoney(v: number | string) {
  return `$${Number(v || 0).toFixed(2)}`;
}

function timeAgo(iso: string) {
  const diff = Date.now() - new Date(iso).getTime();
  const m = Math.floor(diff / 60_000);
  if (m < 1)  return "just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

/* ── Health score ring ── */
function HealthRing({ score }: { score: number }) {
  const r = 36, circ = 2 * Math.PI * r;
  const dash = circ * (score / 100);
  const color =
    score >= 75 ? "#10b981" :
    score >= 50 ? "#f59e0b" :
    score >= 25 ? "#f97316" : "#ef4444";

  return (
    <div className="relative flex h-24 w-24 items-center justify-center">
      <svg width="96" height="96" className="-rotate-90">
        <circle cx="48" cy="48" r={r} fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="7" />
        <motion.circle
          cx="48" cy="48" r={r} fill="none"
          stroke={color} strokeWidth="7"
          strokeLinecap="round"
          strokeDasharray={circ}
          initial={{ strokeDashoffset: circ }}
          animate={{ strokeDashoffset: circ - dash }}
          transition={{ duration: 1.2, ease: "easeOut" }}
        />
      </svg>
      <div className="absolute flex flex-col items-center">
        <span className="text-lg font-black text-white leading-none">{score}</span>
        <span className="text-[9px] font-bold uppercase tracking-widest text-white/30">Health</span>
      </div>
    </div>
  );
}

/* ── Section card ── */
function Card({ title, children, action }: { title?: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-white/[0.07] bg-zinc-950/60 overflow-hidden">
      {title && (
        <div className="flex items-center justify-between border-b border-white/[0.05] px-4 py-3">
          <p className="text-[10px] font-black uppercase tracking-widest text-zinc-600">{title}</p>
          {action}
        </div>
      )}
      {children}
    </div>
  );
}

/* ── Tab button ── */
function Tab({ label, active, onClick, badge }: { label: string; active: boolean; onClick: () => void; badge?: number }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`relative flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-[12px] font-bold transition-all duration-200
        ${active
          ? "bg-purple-500/20 text-purple-200 shadow-[0_0_12px_rgba(168,85,247,0.18)]"
          : "text-white/35 hover:text-white/60 hover:bg-white/[0.04]"
        }`}
    >
      {label}
      {typeof badge === "number" && badge > 0 && (
        <span className="rounded-full bg-purple-500/25 px-1.5 py-0.5 text-[9px] font-black text-purple-300">
          {badge}
        </span>
      )}
    </button>
  );
}

/* ══════════════════════════════════════════════════════════════════
   MAIN PAGE
══════════════════════════════════════════════════════════════════ */

export default function CustomerCrmPage() {
  const { userId } = useParams<{ userId: string }>();
  const router = useRouter();
  const { accessToken, role, isLoading: authLoading } = useAuth();

  const [data,    setData]    = useState<CrmData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error,   setError]   = useState<string | null>(null);

  // Tab state
  const [tab, setTab] = useState<"overview" | "orders" | "tickets" | "chat" | "reviews" | "notes">("overview");

  // Tags
  const [tagInput,     setTagInput]     = useState("");
  const [tagColor,     setTagColor]     = useState("purple");
  const [addingTag,    setAddingTag]    = useState(false);

  // Notes
  const [noteInput,    setNoteInput]    = useState("");
  const [addingNote,   setAddingNote]   = useState(false);

  // Frame / badge management
  const [frameOptions, setFrameOptions] = useState<FrameOption[]>([]);
  const [badgeOptions, setBadgeOptions] = useState<BadgeOption[]>([]);
  const [frameOptionsLoaded, setFrameOptionsLoaded] = useState(false);
  const [badgeOptionsLoaded, setBadgeOptionsLoaded] = useState(false);
  const [settingFrame,  setSettingFrame]  = useState(false);
  const [removingFrame, setRemovingFrame] = useState(false);
  const [assigningBadge, setAssigningBadge] = useState(false);
  const [removingBadgeId, setRemovingBadgeId] = useState<number | null>(null);
  const [selectedFrameId, setSelectedFrameId] = useState<number | "">("");

  // ── Auth guard ──────────────────────────────────────────────────
  useEffect(() => {
    if (authLoading) return;
    if (!accessToken) { router.replace("/login"); return; }
    if (!["owner","admin","moderator","helper"].includes(role ?? "")) {
      router.replace("/admin");
    }
  }, [authLoading, accessToken, role, router]);

  // ── Fetch CRM data ──────────────────────────────────────────────
  const load = useCallback(async () => {
    if (!accessToken || !userId) return;
    setLoading(true);
    setError(null);
    try {
      const res  = await fetch(`/api/admin/customers/${userId}`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      const json = await res.json() as { success: boolean; data?: CrmData; error?: string };
      if (!json.success || !json.data) throw new Error(json.error ?? "Failed to load");
      setData(json.data);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unknown error");
    } finally {
      setLoading(false);
    }
  }, [accessToken, userId]);

  useEffect(() => { void load(); }, [load]);

  // ── Add tag ─────────────────────────────────────────────────────
  async function addTag() {
    const t = tagInput.trim().toLowerCase();
    if (!t || !accessToken) return;
    setAddingTag(true);
    try {
      const res  = await fetch(`/api/admin/customers/${userId}/tags`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
        body: JSON.stringify({ tag: t, color: tagColor }),
      });
      const json = await res.json() as { success: boolean; data?: TagRow; error?: string };
      if (!json.success) throw new Error(json.error ?? "Failed");
      setData((d) => d ? { ...d, tags: [...d.tags, json.data!] } : d);
      setTagInput("");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to add tag");
    } finally {
      setAddingTag(false);
    }
  }

  // ── Remove tag ──────────────────────────────────────────────────
  async function removeTag(tagId: number) {
    if (!accessToken) return;
    const prev = data?.tags ?? [];
    setData((d) => d ? { ...d, tags: d.tags.filter((t) => t.id !== tagId) } : d);
    try {
      await fetch(`/api/admin/customers/${userId}/tags/${tagId}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${accessToken}` },
      });
    } catch {
      setData((d) => d ? { ...d, tags: prev } : d);
      toast.error("Failed to remove tag");
    }
  }

  // ── Add note ─────────────────────────────────────────────────────
  async function addNote() {
    const body = noteInput.trim();
    if (!body || !accessToken) return;
    setAddingNote(true);
    try {
      const res  = await fetch(`/api/admin/customers/${userId}/notes`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
        body: JSON.stringify({ body }),
      });
      const json = await res.json() as { success: boolean; data?: NoteRow; error?: string };
      if (!json.success) throw new Error(json.error ?? "Failed");
      setData((d) => d ? { ...d, notes: [json.data!, ...d.notes] } : d);
      setNoteInput("");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to add note");
    } finally {
      setAddingNote(false);
    }
  }

  // ── Delete note ──────────────────────────────────────────────────
  async function deleteNote(noteId: number) {
    if (!accessToken) return;
    const prev = data?.notes ?? [];
    setData((d) => d ? { ...d, notes: d.notes.filter((n) => n.id !== noteId) } : d);
    try {
      await fetch(`/api/admin/customers/${userId}/notes/${noteId}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${accessToken}` },
      });
    } catch {
      setData((d) => d ? { ...d, notes: prev } : d);
      toast.error("Failed to delete note");
    }
  }

  // ── Load frame/badge options lazily ───────────────────────────────
  async function loadFrameOptions() {
    if (frameOptionsLoaded || !accessToken) return;
    const res = await fetch("/api/admin/frames", { headers: { Authorization: `Bearer ${accessToken}` } });
    const j = await res.json() as { success: boolean; data?: FrameOption[] };
    if (j.success) { setFrameOptions(j.data ?? []); setFrameOptionsLoaded(true); }
  }

  async function loadBadgeOptions() {
    if (badgeOptionsLoaded || !accessToken) return;
    const res = await fetch("/api/admin/badges", { headers: { Authorization: `Bearer ${accessToken}` } });
    const j = await res.json() as { success: boolean; data?: BadgeOption[] };
    if (j.success) { setBadgeOptions(j.data ?? []); setBadgeOptionsLoaded(true); }
  }

  // ── Set frame override ───────────────────────────────────────────
  async function handleSetFrame() {
    if (!selectedFrameId || !accessToken) return;
    setSettingFrame(true);
    try {
      const res = await fetch(`/api/admin/frames/user/${userId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
        body: JSON.stringify({ frame_id: selectedFrameId }),
      });
      const j = await res.json() as { success: boolean; error?: string };
      if (!j.success) throw new Error(j.error ?? "Failed");
      await load();
      setSelectedFrameId("");
      toast.success("Frame updated");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to set frame");
    } finally {
      setSettingFrame(false);
    }
  }

  // ── Remove frame override ────────────────────────────────────────
  async function handleRemoveFrame() {
    if (!accessToken) return;
    setRemovingFrame(true);
    try {
      await fetch(`/api/admin/frames/user/${userId}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      setData((d) => d ? { ...d, frame: null } : d);
      toast.success("Frame removed");
    } catch {
      toast.error("Failed to remove frame");
    } finally {
      setRemovingFrame(false);
    }
  }

  // ── Assign badge ─────────────────────────────────────────────────
  async function handleAssignBadge(badgeId: number) {
    if (!accessToken) return;
    setAssigningBadge(true);
    try {
      const res = await fetch(`/api/admin/badges/user/${userId}/${badgeId}`, {
        method: "POST",
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      const j = await res.json() as { success: boolean; error?: string };
      if (!j.success) throw new Error(j.error ?? "Failed");
      await load();
      toast.success("Badge assigned");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to assign badge");
    } finally {
      setAssigningBadge(false);
    }
  }

  // ── Remove badge ─────────────────────────────────────────────────
  async function handleRemoveBadge(badgeId: number) {
    if (!accessToken) return;
    setRemovingBadgeId(badgeId);
    try {
      await fetch(`/api/admin/badges/user/${userId}/${badgeId}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      setData((d) => d ? { ...d, badges: d.badges.filter((b) => b.id !== badgeId) } : d);
      toast.success("Badge removed");
    } catch {
      toast.error("Failed to remove badge");
    } finally {
      setRemovingBadgeId(null);
    }
  }

  /* ── Loading / error states ── */
  if (authLoading || (loading && !data)) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <LoaderCircle className="h-6 w-6 animate-spin text-purple-400/40" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4">
        <p className="text-red-400">{error ?? "Customer not found"}</p>
        <button
          type="button"
          onClick={() => router.back()}
          className="text-sm text-white/40 hover:text-white/70"
        >
          ← Go back
        </button>
      </div>
    );
  }

  const { profile, stats, orders, tickets, chat, reviews, notes, tags, timeline, frame, badges } = data;

  /* ════════════════════════════════════════════════════════
     RENDER
  ════════════════════════════════════════════════════════ */
  return (
    <div className="space-y-5">

      {/* ── Back button ── */}
      <div className="flex items-center gap-3">
        <Link
          href="/admin/customers"
          className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/[0.08] bg-white/[0.03] text-white/40 transition hover:border-purple-500/25 hover:text-white/70"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
        </Link>
        <p className="text-xs text-white/30">
          Customer CRM / <span className="text-white/55">{profile.full_name ?? profile.email ?? userId}</span>
        </p>
      </div>

      {/* ══════════════════════════════════════════
          HEADER
      ══════════════════════════════════════════ */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        className="rounded-3xl border border-white/[0.07] bg-zinc-950/70 p-5 shadow-[0_0_0_1px_rgba(168,85,247,0.04)_inset]"
      >
        <div className="flex flex-col gap-5 sm:flex-row sm:items-start">

          {/* Avatar + health ring */}
          <div className="flex flex-col items-center gap-2">
            <div className="relative">
              <UserAvatar role={profile.role} verified={profile.verified} vipTier={profile.vip_tier} loyaltyLevel={stats.level} size="2xl" />
            </div>
            <HealthRing score={stats.health_score} />
          </div>

          {/* Info */}
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2 mb-1">
              <h1 className="text-xl font-black text-white truncate">
                {profile.full_name ?? "—"}
              </h1>
              {profile.verified && <VerifiedBadge />}
              <RoleBadgeChip role={profile.role} showUser />
              {profile.vip_tier && <VipBadge tier={profile.vip_tier} />}
              <CustomerLevelBadge level={stats.level} />
            </div>

            <p className="text-sm text-zinc-500 mb-1">{profile.email ?? "—"}</p>
            {profile.username && (
              <p className="text-xs text-zinc-600 mb-3">@{profile.username}</p>
            )}

            <div className="flex flex-wrap gap-2 mb-4">
              <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${STATUS_CLZ[profile.status] ?? "border-white/10 bg-white/5 text-zinc-400"}`}>
                {profile.status}
              </span>
              <span className="text-[11px] text-zinc-600">
                Joined {fmtDate(profile.created_at)}
              </span>
            </div>

            {/* Quick stats row */}
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {[
                { label: "Orders",    value: stats.orders_count.toString(),    icon: ShoppingCart, color: "text-amber-400" },
                { label: "Completed", value: stats.completed_count.toString(), icon: CheckCircle2, color: "text-emerald-400" },
                { label: "Revenue",   value: fmtMoney(stats.total_spent),      icon: TrendingUp,   color: "text-purple-400" },
                { label: "Avg Order", value: fmtMoney(stats.avg_order_value),  icon: Zap,          color: "text-sky-400" },
              ].map(({ label, value, icon: Icon, color }) => (
                <div key={label} className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2.5">
                  <div className="flex items-center gap-1.5 mb-1">
                    <Icon className={`h-3.5 w-3.5 ${color}`} />
                    <span className="text-[10px] text-zinc-600">{label}</span>
                  </div>
                  <p className="text-sm font-black text-white">{value}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Quick actions */}
          <div className="flex flex-col gap-2 sm:w-40 sm:shrink-0">
            <p className="text-[9px] font-black uppercase tracking-widest text-zinc-700 mb-1">Quick Actions</p>
            <Link
              href={chat.room_id ? `/admin/chat?room=${chat.room_id}` : "/admin/chat"}
              className="flex items-center gap-2 rounded-xl border border-white/[0.07] bg-white/[0.03] px-3 py-2 text-[11px] font-semibold text-white/45 transition hover:border-blue-500/25 hover:text-blue-300"
            >
              <MessageSquare className="h-3.5 w-3.5" />
              View Chat
            </Link>
            <Link
              href={`/admin/support?userId=${profile.id}`}
              className="flex items-center gap-2 rounded-xl border border-white/[0.07] bg-white/[0.03] px-3 py-2 text-[11px] font-semibold text-white/45 transition hover:border-violet-500/25 hover:text-violet-300"
            >
              <Headphones className="h-3.5 w-3.5" />
              Tickets ({stats.open_tickets})
            </Link>
            {profile.username && (
              <Link
                href={`/profile/${profile.username}`}
                target="_blank"
                className="flex items-center gap-2 rounded-xl border border-white/[0.07] bg-white/[0.03] px-3 py-2 text-[11px] font-semibold text-white/45 transition hover:border-purple-500/25 hover:text-purple-300"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Public Profile
              </Link>
            )}
          </div>
        </div>

        {/* Tags row */}
        <div className="mt-4 border-t border-white/[0.04] pt-4">
          <div className="flex flex-wrap items-center gap-2">
            <Tag className="h-3.5 w-3.5 shrink-0 text-zinc-700" />
            {tags.map((t) => {
              const clz = TAG_COLORS[t.color] ?? TAG_COLORS.purple;
              return (
                <span
                  key={t.id}
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${clz.bg} ${clz.text} ${clz.border}`}
                >
                  {t.tag}
                  <button
                    type="button"
                    onClick={() => void removeTag(t.id)}
                    className="ml-0.5 opacity-50 hover:opacity-100 transition-opacity"
                  >
                    <X className="h-2.5 w-2.5" />
                  </button>
                </span>
              );
            })}

            {/* Add tag input */}
            <div className="flex items-center gap-1.5">
              <input
                value={tagInput}
                onChange={(e) => setTagInput(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") void addTag(); }}
                placeholder="Add tag…"
                className="h-6 w-24 rounded-full border border-white/[0.08] bg-white/[0.04] px-2.5 text-[11px] text-white/55 placeholder-white/20 outline-none focus:border-purple-500/35 focus:bg-purple-500/[0.06]"
              />
              {/* Color picker */}
              <div className="flex gap-0.5">
                {TAG_COLOR_KEYS.map((c) => {
                  const clz = TAG_COLORS[c];
                  return (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setTagColor(c)}
                      title={c}
                      className={`h-4 w-4 rounded-full border-2 transition-transform ${tagColor === c ? "scale-110" : "scale-90 opacity-50"} ${clz.bg} ${clz.border}`}
                    />
                  );
                })}
              </div>
              <button
                type="button"
                onClick={() => void addTag()}
                disabled={addingTag || !tagInput.trim()}
                className="flex h-6 w-6 items-center justify-center rounded-full border border-white/[0.08] bg-white/[0.04] text-white/35 transition hover:border-purple-500/30 hover:text-purple-300 disabled:opacity-30"
              >
                {addingTag ? <LoaderCircle className="h-2.5 w-2.5 animate-spin" /> : <Plus className="h-2.5 w-2.5" />}
              </button>
            </div>
          </div>
        </div>
      </motion.div>

      {/* ══════════════════════════════════════════
          TABS
      ══════════════════════════════════════════ */}
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.07 }}
        className="flex flex-wrap gap-1 rounded-2xl border border-white/[0.06] bg-zinc-950/60 p-1.5"
      >
        <Tab label="Overview"  active={tab === "overview"}  onClick={() => setTab("overview")} />
        <Tab label="Orders"    active={tab === "orders"}    onClick={() => setTab("orders")}    badge={orders.length} />
        <Tab label="Tickets"   active={tab === "tickets"}   onClick={() => setTab("tickets")}   badge={tickets.length} />
        <Tab label="Chat"      active={tab === "chat"}      onClick={() => setTab("chat")}      badge={chat.messages_count > 0 ? chat.messages_count : undefined} />
        <Tab label="Reviews"   active={tab === "reviews"}   onClick={() => setTab("reviews")}   badge={stats.reviews_count} />
        <Tab label="Notes"     active={tab === "notes"}     onClick={() => setTab("notes")}     badge={notes.length} />
      </motion.div>

      {/* ══════════════════════════════════════════
          TAB CONTENT
      ══════════════════════════════════════════ */}
      <AnimatePresence mode="wait">
        <motion.div
          key={tab}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.18 }}
        >

          {/* ── OVERVIEW ── */}
          {tab === "overview" && (
            <div className="grid gap-4 lg:grid-cols-[1fr_320px]">

              {/* Activity Timeline */}
              <Card title="Activity Timeline">
                {timeline.length === 0 ? (
                  <p className="px-4 py-8 text-center text-sm text-white/20">No activity yet.</p>
                ) : (
                  <div className="divide-y divide-white/[0.03]">
                    {timeline.map((ev) => {
                      const dotCls = TIMELINE_COLORS[ev.color] ?? TIMELINE_COLORS.amber;
                      return (
                        <div key={ev.id} className="flex items-start gap-3 px-4 py-3">
                          <span className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[11px] ${dotCls}`}>
                            {ev.type === "order"  ? <Package className="h-3.5 w-3.5" />  :
                             ev.type === "ticket" ? <Headphones className="h-3.5 w-3.5" /> :
                             ev.type === "review" ? <Star className="h-3.5 w-3.5" />      :
                             <Zap className="h-3.5 w-3.5" />}
                          </span>
                          <div className="flex-1 min-w-0">
                            <p className="text-[12.5px] font-semibold text-white/70 truncate">{ev.title}</p>
                            <p className="text-[11px] text-white/30 truncate">{ev.detail}</p>
                          </div>
                          <span className="shrink-0 text-[10px] text-white/20">{timeAgo(ev.timestamp)}</span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </Card>

              {/* Right panel: last order + level progress */}
              <div className="space-y-4">
                <Card title="Customer Level">
                  <div className="px-4 py-4">
                    <div className="flex items-center gap-3 mb-3">
                      <span className="text-2xl">{stats.level_emoji}</span>
                      <div>
                        <p className="text-sm font-black text-white">{stats.level_label}</p>
                        <p className="text-[11px] text-zinc-600">{stats.completed_count} completed orders</p>
                      </div>
                    </div>
                    <CustomerLevelBadge level={stats.level} size="md" />
                  </div>
                </Card>

                <Card title="Last Activity">
                  <div className="divide-y divide-white/[0.03]">
                    <div className="flex items-center justify-between px-4 py-2.5">
                      <span className="text-[11px] text-zinc-600">Last Order</span>
                      <span className="text-[11px] font-semibold text-white/55">{fmtDate(stats.last_order_at)}</span>
                    </div>
                    <div className="flex items-center justify-between px-4 py-2.5">
                      <span className="text-[11px] text-zinc-600">Last Chat</span>
                      <span className="text-[11px] font-semibold text-white/55">{fmtDate(chat.last_message_at)}</span>
                    </div>
                    <div className="flex items-center justify-between px-4 py-2.5">
                      <span className="text-[11px] text-zinc-600">Open Tickets</span>
                      <span className={`text-[11px] font-black ${stats.open_tickets > 0 ? "text-amber-400" : "text-emerald-400"}`}>
                        {stats.open_tickets}
                      </span>
                    </div>
                  </div>
                </Card>

                {/* ── Frame & Badge Management ── */}
                <Card title="Frame & Badges">
                  <div className="space-y-4 px-4 py-3">

                    {/* Current frame */}
                    <div>
                      <p className="mb-2 text-[10px] font-bold uppercase tracking-wider text-zinc-600 flex items-center gap-1.5">
                        <Frame className="h-3 w-3" /> Active Frame
                      </p>
                      {frame ? (
                        <div className="flex items-center gap-2.5 rounded-xl border border-white/[0.06] bg-white/[0.02] p-2.5">
                          {frame.image_url ? (
                            <img src={frame.image_url} alt={frame.name} className="h-10 w-10 rounded-full object-cover" />
                          ) : (
                            <div className="flex h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-white/5">
                              <Frame className="h-4 w-4 text-zinc-600" />
                            </div>
                          )}
                          <div className="flex-1 min-w-0">
                            <p className="text-xs font-bold text-white truncate">{frame.name}</p>
                            <p className="text-[10px] text-zinc-600 capitalize">{frame.rarity} · {frame.frame_type}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => { void handleRemoveFrame(); }}
                            disabled={removingFrame}
                            className="rounded-lg border border-red-500/20 bg-red-500/5 p-1.5 text-red-400 hover:bg-red-500/15 disabled:opacity-50 transition-all"
                            title="Remove frame override"
                          >
                            {removingFrame ? <LoaderCircle className="h-3 w-3 animate-spin" /> : <X className="h-3 w-3" />}
                          </button>
                        </div>
                      ) : (
                        <p className="text-[11px] text-zinc-600 italic">No manual override (rule-based)</p>
                      )}

                      {/* Set frame select */}
                      <div className="mt-2 flex gap-2">
                        <select
                          value={selectedFrameId}
                          onChange={(e) => setSelectedFrameId(Number(e.target.value))}
                          onFocus={() => { void loadFrameOptions(); }}
                          className="flex-1 rounded-xl border border-white/10 bg-zinc-950 px-2.5 py-1.5 text-[11px] focus:outline-none min-w-0"
                        >
                          <option value="">Set frame override…</option>
                          {frameOptions.filter((f) => f.is_active).map((f) => (
                            <option key={f.id} value={f.id}>{f.name} ({f.rarity})</option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => { void handleSetFrame(); }}
                          disabled={!selectedFrameId || settingFrame}
                          className="rounded-xl border border-purple-500/25 bg-purple-500/10 px-2.5 py-1.5 text-[11px] font-bold text-purple-200 hover:bg-purple-500/20 disabled:opacity-40 transition-all shrink-0"
                        >
                          {settingFrame ? <LoaderCircle className="h-3 w-3 animate-spin" /> : "Set"}
                        </button>
                      </div>
                    </div>

                    {/* Badges */}
                    <div>
                      <p className="mb-2 text-[10px] font-bold uppercase tracking-wider text-zinc-600 flex items-center gap-1.5">
                        <Award className="h-3 w-3" /> Badges ({badges.length})
                      </p>

                      {badges.length > 0 && (
                        <div className="mb-2 flex flex-wrap gap-1.5">
                          {badges.map((b) => (
                            <span
                              key={b.id}
                              className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold"
                              style={{ borderColor: `${b.color}40`, background: `${b.color}14`, color: b.color }}
                            >
                              {b.icon_url ? (
                                <img src={b.icon_url} alt={b.name} className="h-3 w-3 object-contain" />
                              ) : "🏅"}
                              {b.name}
                              <button
                                type="button"
                                onClick={() => { void handleRemoveBadge(b.id); }}
                                disabled={removingBadgeId === b.id}
                                className="opacity-60 hover:opacity-100 transition-opacity"
                              >
                                {removingBadgeId === b.id
                                  ? <LoaderCircle className="h-2.5 w-2.5 animate-spin" />
                                  : <X className="h-2.5 w-2.5" />}
                              </button>
                            </span>
                          ))}
                        </div>
                      )}

                      {/* Assign badge select */}
                      <div className="flex gap-2">
                        <select
                          defaultValue=""
                          onFocus={() => { void loadBadgeOptions(); }}
                          onChange={async (e) => {
                            const id = Number(e.target.value);
                            if (!id) return;
                            e.target.value = "";
                            await handleAssignBadge(id);
                          }}
                          className="flex-1 rounded-xl border border-white/10 bg-zinc-950 px-2.5 py-1.5 text-[11px] focus:outline-none min-w-0"
                          disabled={assigningBadge}
                        >
                          <option value="">
                            {assigningBadge ? "Assigning…" : "Add badge…"}
                          </option>
                          {badgeOptions
                            .filter((b) => !badges.some((ub) => ub.id === b.id))
                            .map((b) => (
                              <option key={b.id} value={b.id}>{b.name}</option>
                            ))}
                        </select>
                      </div>
                    </div>

                  </div>
                </Card>

              </div>
            </div>
          )}

          {/* ── ORDERS ── */}
          {tab === "orders" && (
            <Card title={`Order History (${orders.length})`}>
              {orders.length === 0 ? (
                <p className="px-4 py-10 text-center text-sm text-white/20">No orders found.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left">
                    <thead>
                      <tr className="border-b border-white/[0.05]">
                        {["Order #","Product","Price","Status","Method","Date"].map((h) => (
                          <th key={h} className="px-4 py-2.5 text-[10px] font-black uppercase tracking-widest text-zinc-600">{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.03]">
                      {orders.map((o) => (
                        <tr key={o.id} className="hover:bg-white/[0.02] transition-colors">
                          <td className="px-4 py-3 text-[12px] font-bold text-purple-400">#{o.id}</td>
                          <td className="px-4 py-3 text-[12px] text-white/70 max-w-[200px] truncate">{o.product_name ?? "—"}</td>
                          <td className="px-4 py-3 text-[12px] font-semibold text-white/55 tabular-nums">{fmtMoney(o.price)}</td>
                          <td className="px-4 py-3">
                            <span className={`text-[11px] font-bold ${ORDER_STATUS_CLZ[o.status] ?? "text-zinc-500"}`}>{o.status}</span>
                          </td>
                          <td className="px-4 py-3 text-[11px] text-zinc-600">{o.payment_method ?? "—"}</td>
                          <td className="px-4 py-3 text-[11px] text-zinc-600 whitespace-nowrap">{fmtDate(o.created_at)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          )}

          {/* ── TICKETS ── */}
          {tab === "tickets" && (
            <Card title={`Support Tickets (${tickets.length})`}>
              {tickets.length === 0 ? (
                <p className="px-4 py-10 text-center text-sm text-white/20">No tickets yet.</p>
              ) : (
                <div className="divide-y divide-white/[0.03]">
                  {tickets.map((t) => (
                    <Link
                      key={t.id}
                      href={`/admin/support?ticket=${t.id}`}
                      className="flex items-start gap-4 px-4 py-3 hover:bg-white/[0.02] transition-colors"
                    >
                      <div className="flex-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2 mb-1">
                          <span className="text-[10px] font-bold text-purple-400">{t.ticket_ref}</span>
                          <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${TICKET_STATUS_CLZ[t.status] ?? "border-white/10 text-zinc-500"}`}>
                            {TICKET_STATUS_LABEL[t.status] ?? t.status}
                          </span>
                          <span className={`text-[10px] font-bold uppercase ${PRIORITY_CLZ[t.priority] ?? "text-zinc-500"}`}>
                            {t.priority}
                          </span>
                        </div>
                        <p className="text-[12.5px] font-semibold text-white/70 truncate">{t.subject}</p>
                        <p className="text-[11px] text-zinc-600">{t.category} · {fmtDate(t.created_at)}</p>
                      </div>
                      <ChevronDown className="h-3.5 w-3.5 shrink-0 -rotate-90 text-zinc-700 mt-1" />
                    </Link>
                  ))}
                </div>
              )}
            </Card>
          )}

          {/* ── CHAT ── */}
          {tab === "chat" && (
            <Card title={`Chat History (${chat.messages_count} messages)`}>
              {chat.messages.length === 0 ? (
                <p className="px-4 py-10 text-center text-sm text-white/20">No messages yet.</p>
              ) : (
                <>
                  <div className="space-y-2 p-4 max-h-[500px] overflow-y-auto">
                    {chat.messages.map((m) => {
                      const isCustomer = m.sender_id === profile.id;
                      return (
                        <div key={m.id} className={`flex gap-2 ${isCustomer ? "" : "justify-end"}`}>
                          <div className={`max-w-[75%] rounded-2xl px-3.5 py-2.5 text-[12.5px]
                            ${isCustomer
                              ? "bg-white/[0.06] text-white/75"
                              : "bg-purple-500/20 text-purple-100"}`}>
                            <p>{m.body}</p>
                            <p className="mt-0.5 text-[10px] opacity-40">{timeAgo(m.created_at)}</p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  {chat.room_id && (
                    <div className="border-t border-white/[0.04] px-4 py-3">
                      <Link
                        href={`/admin/chat?room=${chat.room_id}`}
                        className="flex items-center gap-2 text-[11px] font-semibold text-purple-400 hover:text-purple-300 transition-colors"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        Open full chat
                      </Link>
                    </div>
                  )}
                </>
              )}
            </Card>
          )}

          {/* ── REVIEWS ── */}
          {tab === "reviews" && (
            <Card
              title="Reviews"
              action={
                <span className="text-[10px] font-bold text-zinc-500">
                  {stats.reviews_count} total written
                </span>
              }
            >
              {reviews.length === 0 ? (
                <p className="px-4 py-10 text-center text-sm text-white/20">No reviews yet.</p>
              ) : (
                <>
                  <div className="divide-y divide-white/[0.03]">
                    {reviews.map((r) => (
                      <div key={r.id} className="px-4 py-3">
                        <div className="flex items-center gap-2 mb-1">
                          <div className="flex">
                            {Array.from({ length: 5 }).map((_, i) => (
                              <Star
                                key={i}
                                className={`h-3.5 w-3.5 ${i < r.rating ? "text-amber-400 fill-amber-400" : "text-zinc-700"}`}
                              />
                            ))}
                          </div>
                          <span className="text-[11px] text-zinc-600">
                            {(r.products as { name?: string } | null)?.name ?? "Product"} · {fmtDate(r.created_at)}
                          </span>
                        </div>
                        <p className="text-[12.5px] text-white/65 leading-relaxed">{r.comment}</p>
                      </div>
                    ))}
                  </div>
                  {stats.reviews_count > reviews.length && (
                    <p className="border-t border-white/[0.04] px-4 py-2.5 text-center text-[10px] text-zinc-600">
                      Showing latest {reviews.length} of {stats.reviews_count} reviews
                    </p>
                  )}
                </>
              )}
            </Card>
          )}

          {/* ── NOTES ── */}
          {tab === "notes" && (
            <div className="space-y-4">
              {/* Add note */}
              <Card title="Add Internal Note">
                <div className="p-4 space-y-3">
                  <textarea
                    value={noteInput}
                    onChange={(e) => setNoteInput(e.target.value)}
                    placeholder="Write an internal note visible only to staff…"
                    rows={3}
                    className="w-full resize-none rounded-xl border border-white/[0.08] bg-white/[0.03] px-4 py-3 text-sm text-white/75 placeholder-white/20 outline-none transition focus:border-amber-500/35 focus:bg-amber-500/[0.04] focus:ring-0"
                  />
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] text-zinc-700">{noteInput.length} / 2000</span>
                    <button
                      type="button"
                      onClick={() => void addNote()}
                      disabled={addingNote || !noteInput.trim()}
                      className="flex items-center gap-1.5 rounded-xl border border-amber-500/25 bg-amber-500/10 px-4 py-1.5 text-[11px] font-bold text-amber-300 transition hover:bg-amber-500/20 disabled:opacity-40 active:scale-95"
                    >
                      {addingNote ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                      Save Note
                    </button>
                  </div>
                </div>
              </Card>

              {/* Notes list */}
              <Card title={`Notes (${notes.length})`}>
                {notes.length === 0 ? (
                  <p className="px-4 py-8 text-center text-sm text-white/20">No notes yet.</p>
                ) : (
                  <div className="divide-y divide-white/[0.03]">
                    {notes.map((n) => (
                      <div key={n.id} className="group flex items-start gap-3 px-4 py-3">
                        <FileText className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500/60" />
                        <div className="flex-1 min-w-0">
                          <p className="text-[12.5px] text-white/70 leading-relaxed whitespace-pre-wrap">{n.body}</p>
                          <p className="mt-1 text-[10px] text-zinc-700">
                            {n.staffName} · {fmtDate(n.created_at)}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void deleteNote(n.id)}
                          className="shrink-0 rounded-lg p-1 text-zinc-700 opacity-0 transition-all hover:bg-red-500/10 hover:text-red-400 group-hover:opacity-100"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            </div>
          )}

        </motion.div>
      </AnimatePresence>
    </div>
  );
}
