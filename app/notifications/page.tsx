"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  Bell,
  BellOff,
  CheckCheck,
  CheckCircle,
  Headphones,
  LoaderCircle,
  MessageSquare,
  Package,
  Shield,
  ShoppingCart,
  Sparkles,
  Star,
  Truck,
  UserCog,
  XCircle,
} from "lucide-react";
import { useAuth } from "../../components/auth/AuthProvider";
import {
  useNotifications,
  type AppNotification,
} from "../../lib/notifications/useNotifications";
import { useLanguage } from "../../lib/i18n/LanguageProvider";
import NotificationSoundToggle from "../../components/notifications/NotificationSoundToggle";

/* ══════════════════════════════════════════════════════════════════
   TYPE META
══════════════════════════════════════════════════════════════════ */

const TYPE_META: Record<
  string,
  { icon: React.ElementType; color: string; dot: string; category: string }
> = {
  order_approved:    { icon: Package,       color: "text-emerald-400", dot: "bg-emerald-400", category: "orders"   },
  order_rejected:    { icon: Package,       color: "text-red-400",     dot: "bg-red-400",     category: "orders"   },
  new_order:         { icon: ShoppingCart,  color: "text-amber-400",   dot: "bg-amber-400",   category: "orders"   },
  payment_confirmed: { icon: CheckCircle,   color: "text-emerald-400", dot: "bg-emerald-400", category: "orders"   },
  payment_rejected:  { icon: XCircle,       color: "text-red-400",     dot: "bg-red-400",     category: "orders"   },
  order_delivered:   { icon: Truck,         color: "text-sky-400",     dot: "bg-sky-400",     category: "orders"   },
  new_message:       { icon: MessageSquare, color: "text-blue-400",    dot: "bg-blue-400",    category: "messages" },
  support_reply:     { icon: MessageSquare, color: "text-purple-400",  dot: "bg-purple-400",  category: "messages" },
  new_ticket:        { icon: Headphones,    color: "text-violet-400",  dot: "bg-violet-400",  category: "tickets"  },
  ticket_reply:      { icon: Headphones,    color: "text-violet-400",  dot: "bg-violet-400",  category: "tickets"  },
  review_reply:      { icon: Star,          color: "text-amber-400",   dot: "bg-amber-400",   category: "account"  },
  role_changed:      { icon: UserCog,       color: "text-purple-400",  dot: "bg-purple-400",  category: "account"  },
  status_changed:    { icon: Shield,        color: "text-fuchsia-400", dot: "bg-fuchsia-400", category: "account"  },
  account_verified:  { icon: Sparkles,      color: "text-teal-400",    dot: "bg-teal-400",    category: "account"  },
};
const DEFAULT_META = {
  icon: Bell,
  color: "text-white/40",
  dot: "bg-white/30",
  category: "other",
};

/* ══════════════════════════════════════════════════════════════════
   CATEGORY FILTER CONFIG
══════════════════════════════════════════════════════════════════ */

const CATEGORIES = [
  {
    key: "all",
    labelKey: "notifications.filterAll" as const,
    icon: Bell,
  },
  {
    key: "orders",
    labelKey: "notifications.filterOrders" as const,
    icon: ShoppingCart,
  },
  {
    key: "messages",
    labelKey: "notifications.filterMessages" as const,
    icon: MessageSquare,
  },
  {
    key: "tickets",
    labelKey: "notifications.filterTickets" as const,
    icon: Headphones,
  },
  {
    key: "account",
    labelKey: "notifications.filterAccount" as const,
    icon: UserCog,
  },
] as const;

/* ══════════════════════════════════════════════════════════════════
   HELPERS
══════════════════════════════════════════════════════════════════ */

function timeAgo(iso: string, translate: (k: string) => string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const s = Math.floor(diff / 1000);
  if (s < 60) return translate("notifications.timeAgo.justNow");
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}${translate("notifications.timeAgo.minsAgo")}`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}${translate("notifications.timeAgo.hoursAgo")}`;
  const d = Math.floor(h / 24);
  return `${d}${translate("notifications.timeAgo.daysAgo")}`;
}

/* ══════════════════════════════════════════════════════════════════
   EMPTY STATE
══════════════════════════════════════════════════════════════════ */

function EmptyState({ filtered = false }: { filtered?: boolean }) {
  const { translate } = useLanguage();
  return (
    <div className="flex flex-col items-center justify-center py-20 px-8 text-center">
      <div className="relative mb-5">
        <motion.div
          animate={{ scale: [1, 1.18, 1], opacity: [0.35, 0.12, 0.35] }}
          transition={{ duration: 3.2, repeat: Infinity, ease: "easeInOut" }}
          className="absolute inset-0 rounded-full bg-purple-500/25 blur-2xl"
          style={{ transform: "scale(2.4)" }}
        />
        <motion.div
          animate={{ y: [0, -6, 0] }}
          transition={{ duration: 3.5, repeat: Infinity, ease: "easeInOut" }}
          className="relative grid h-20 w-20 place-items-center rounded-3xl border border-white/[0.06] bg-gradient-to-br from-purple-900/30 via-zinc-900/60 to-zinc-900/80 shadow-[0_0_40px_rgba(168,85,247,0.12)]"
        >
          <BellOff className="h-9 w-9 text-purple-400/30" />
        </motion.div>
        <motion.div
          animate={{ scale: [0, 1, 0], rotate: [0, 15, 0] }}
          transition={{ duration: 2.5, repeat: Infinity, ease: "easeInOut", delay: 1 }}
          className="absolute -top-1 -right-1 h-5 w-5 grid place-items-center rounded-full bg-purple-600/70"
        >
          <Sparkles className="h-2.5 w-2.5 text-white" />
        </motion.div>
      </div>

      <p className="text-[15px] font-black text-white/25">
        {filtered
          ? translate("notifications.noResults")
          : translate("notifications.allCaughtUp")}
      </p>
      <p className="mt-2 max-w-[220px] text-[12px] leading-relaxed text-white/12">
        {filtered
          ? translate("notifications.noResultsDesc")
          : translate("notifications.noNewDesc")}
      </p>
    </div>
  );
}

/* ══════════════════════════════════════════════════════════════════
   NOTIFICATION ROW
══════════════════════════════════════════════════════════════════ */

function NotifRow({
  n,
  onRead,
}: {
  n: AppNotification;
  onRead: (id: number, link: string | null) => void;
}) {
  const { translate } = useLanguage();
  const meta = TYPE_META[n.type] ?? DEFAULT_META;
  const Icon = meta.icon;

  return (
    <motion.button
      layout
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.97 }}
      transition={{ duration: 0.2 }}
      type="button"
      onClick={() => onRead(n.id, n.link)}
      className={`w-full flex items-start gap-4 rounded-2xl px-5 py-4 text-left transition-all duration-150 group
        ${
          n.is_read
            ? "hover:bg-white/[0.03] active:bg-white/[0.05]"
            : "bg-purple-500/[0.07] hover:bg-purple-500/[0.11] active:bg-purple-500/[0.14] border border-purple-500/[0.13]"
        }`}
    >
      {/* Icon */}
      <div
        className={`relative mt-0.5 shrink-0 grid h-11 w-11 place-items-center rounded-2xl border transition-all
          ${
            n.is_read
              ? "border-white/[0.06] bg-white/[0.03]"
              : "border-purple-500/20 bg-purple-500/10"
          }`}
      >
        <Icon className={`h-[18px] w-[18px] ${meta.color}`} />
        {!n.is_read && (
          <span
            className={`absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-[#09091A] ${meta.dot}`}
          />
        )}
      </div>

      {/* Text */}
      <div className="flex-1 min-w-0">
        <div className="flex items-baseline justify-between gap-3">
          <p
            className={`font-bold leading-snug text-[14px] truncate
              ${n.is_read ? "text-white/40" : "text-white/85"}`}
          >
            {n.title}
          </p>
          <p
            className={`shrink-0 text-[11px] font-semibold tabular-nums
              ${n.is_read ? "text-white/15" : "text-purple-400/55"}`}
          >
            {timeAgo(n.created_at, translate)}
          </p>
        </div>
        <p
          className={`mt-1 leading-relaxed text-[12.5px] line-clamp-2
            ${n.is_read ? "text-white/20" : "text-white/45"}`}
        >
          {n.message}
        </p>
      </div>
    </motion.button>
  );
}

/* ══════════════════════════════════════════════════════════════════
   PAGE
══════════════════════════════════════════════════════════════════ */

export default function NotificationsPage() {
  const router = useRouter();
  const { accessToken, isLoading: authLoading } = useAuth();
  const { translate, language } = useLanguage();
  const {
    notifications,
    unreadCount,
    loading,
    loaded,
    markRead,
    markAllRead,
  } = useNotifications();

  const [tab, setTab] = useState<"all" | "unread">("all");
  const [typeFilter, setTypeFilter] = useState<string>("all");

  const isRtl = language === "ar";
  const BackIcon = isRtl ? ArrowRight : ArrowLeft;

  /* ── Redirect if unauthenticated ── */
  useEffect(() => {
    if (!authLoading && !accessToken) {
      router.replace("/login");
    }
  }, [authLoading, accessToken, router]);

  /* ── Filtered + sorted list ── */
  const filtered = useMemo(() => {
    return [...notifications]
      .filter((n) => {
        if (tab === "unread" && n.is_read) return false;
        if (typeFilter !== "all") {
          const meta = TYPE_META[n.type] ?? DEFAULT_META;
          if (meta.category !== typeFilter) return false;
        }
        return true;
      })
      .sort(
        (a, b) =>
          new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      );
  }, [notifications, tab, typeFilter]);

  const hasActiveFilters =
    tab !== "all" || typeFilter !== "all";

  async function handleRead(id: number, link: string | null) {
    await markRead(id);
    if (link) router.push(link);
  }

  /* ── Auth / initial loading guard ── */
  if (authLoading || (!loaded && loading)) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#050507]">
        <LoaderCircle className="h-6 w-6 animate-spin text-purple-400/40" />
      </div>
    );
  }

  /* ════════════════════════════════════════════════════════
     RENDER
  ════════════════════════════════════════════════════════ */
  return (
    <main
      dir={isRtl ? "rtl" : "ltr"}
      className="min-h-screen bg-[#050507] pb-12 text-white"
    >
      {/* ── Ambient background ── */}
      <div className="pointer-events-none fixed inset-0 -z-10">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_left,rgba(168,85,247,0.12),transparent_35%),radial-gradient(circle_at_bottom_right,rgba(124,58,237,0.09),transparent_30%)]" />
        <div className="absolute inset-0 opacity-[0.06] [background-image:linear-gradient(rgba(168,85,247,0.3)_1px,transparent_1px),linear-gradient(90deg,rgba(168,85,247,0.3)_1px,transparent_1px)] [background-size:72px_72px]" />
        <div className="absolute left-[-5%] top-[-10%] h-[28rem] w-[28rem] rounded-full bg-purple-700/10 blur-[140px]" />
        <div className="absolute right-[-8%] bottom-[-10%] h-[22rem] w-[22rem] rounded-full bg-fuchsia-600/6 blur-[120px]" />
      </div>

      <div className="mx-auto max-w-5xl px-4 pt-6 sm:px-6">

        {/* ── Page header ── */}
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          className="mb-6 flex items-center gap-4"
        >
          <Link
            href="/account"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/[0.08] bg-white/[0.04] text-white/50 transition hover:border-purple-500/25 hover:bg-purple-500/[0.07] hover:text-white"
            aria-label="Back"
          >
            <BackIcon className="h-4 w-4" />
          </Link>
          <div>
            <h1 className="text-xl font-black tracking-tight">
              {translate("notifications.center")}
            </h1>
            <p className="mt-0.5 text-[12px] text-white/30">
              {unreadCount > 0
                ? `${unreadCount} ${
                    unreadCount === 1
                      ? translate("notifications.countSingular")
                      : translate("notifications.countPlural")
                  } ${translate("notifications.new")}`
                : translate("notifications.allCaughtUp")}
            </p>
          </div>
        </motion.div>

        {/* ── Two-column layout ── */}
        <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:gap-6">

          {/* ════════════════════════════════════════════════════
              LEFT  ·  Notification list
          ════════════════════════════════════════════════════ */}
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.05 }}
            className="min-w-0 flex-1 overflow-hidden rounded-3xl border border-white/[0.07] bg-zinc-950/70 shadow-[0_0_0_1px_rgba(168,85,247,0.04)_inset] backdrop-blur-xl"
          >
            {/* Sticky filter bar */}
            <div className="border-b border-white/[0.05] bg-zinc-950/80 px-4 pb-3 pt-4 backdrop-blur-xl">

              {/* Tab row */}
              <div className="mb-3 flex items-center justify-between gap-3">
                {/* All / Unread tabs */}
                <div className="flex gap-0.5 rounded-xl border border-white/[0.07] bg-white/[0.03] p-0.5">
                  {(["all", "unread"] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setTab(t)}
                      className={`relative rounded-[10px] px-4 py-1.5 text-[12px] font-bold transition-all duration-200
                        ${
                          tab === t
                            ? "bg-purple-500/20 text-purple-200 shadow-[0_0_12px_rgba(168,85,247,0.15)]"
                            : "text-white/35 hover:text-white/60"
                        }`}
                    >
                      {t === "all"
                        ? translate("notifications.filterAll")
                        : translate("notifications.filterUnread")}
                      {t === "unread" && unreadCount > 0 && (
                        <span className="ms-1.5 rounded-full bg-purple-500/30 px-1.5 py-0.5 text-[10px] font-black text-purple-300">
                          {unreadCount > 9 ? "9+" : unreadCount}
                        </span>
                      )}
                    </button>
                  ))}
                </div>

                {/* Mark all read */}
                <AnimatePresence>
                  {unreadCount > 0 && (
                    <motion.button
                      initial={{ opacity: 0, scale: 0.9 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.9 }}
                      type="button"
                      onClick={() => void markAllRead()}
                      className="flex items-center gap-1.5 rounded-xl border border-white/[0.07] bg-white/[0.03] px-3 py-1.5 text-[11px] font-bold text-white/35 transition-all hover:border-purple-500/25 hover:bg-purple-500/[0.07] hover:text-purple-300 active:scale-95"
                    >
                      <CheckCheck className="h-3.5 w-3.5" />
                      {translate("notifications.markAllRead")}
                    </motion.button>
                  )}
                </AnimatePresence>
              </div>

              {/* Category filter chips */}
              <div className="flex flex-wrap gap-1.5">
                {CATEGORIES.map(({ key, labelKey, icon: Icon }) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setTypeFilter(key)}
                    className={`flex items-center gap-1.5 rounded-xl border px-3 py-1 text-[11px] font-bold transition-all duration-200
                      ${
                        typeFilter === key
                          ? "border-purple-500/35 bg-purple-500/15 text-purple-200 shadow-[0_0_10px_rgba(168,85,247,0.12)]"
                          : "border-white/[0.06] bg-white/[0.02] text-white/30 hover:border-white/[0.12] hover:text-white/55"
                      }`}
                  >
                    <Icon className="h-3 w-3" />
                    {translate(labelKey)}
                  </button>
                ))}
              </div>
            </div>

            {/* Notification list */}
            <div className="min-h-[320px]">
              {loading && !loaded ? (
                <div className="flex items-center justify-center gap-2 py-16 text-white/20">
                  <LoaderCircle className="h-4 w-4 animate-spin" />
                  <span className="text-xs">{translate("notifications.loading")}</span>
                </div>
              ) : filtered.length === 0 ? (
                <EmptyState
                  filtered={hasActiveFilters && notifications.length > 0}
                />
              ) : (
                <motion.div className="space-y-1 p-3" initial={false}>
                  <AnimatePresence initial={false}>
                    {filtered.map((n) => (
                      <NotifRow
                        key={n.id}
                        n={n}
                        onRead={(id, link) => void handleRead(id, link)}
                      />
                    ))}
                  </AnimatePresence>
                </motion.div>
              )}
            </div>

            {/* Footer count */}
            {filtered.length > 0 && (
              <div className="border-t border-white/[0.04] px-5 py-3">
                <p className="text-[11px] text-white/15 tabular-nums">
                  {filtered.length}{" "}
                  {filtered.length !== 1
                    ? translate("notifications.countPlural")
                    : translate("notifications.countSingular")}
                  {hasActiveFilters && notifications.length !== filtered.length && (
                    <span className="ms-1 text-white/10">
                      (of {notifications.length})
                    </span>
                  )}
                </p>
              </div>
            )}
          </motion.div>

          {/* ════════════════════════════════════════════════════
              RIGHT  ·  Preferences panel
          ════════════════════════════════════════════════════ */}
          <motion.aside
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1 }}
            className="lg:w-[300px] lg:shrink-0"
          >
            {/* Header */}
            <div className="mb-2 flex items-center gap-2 px-1">
              <p className="text-[10px] font-black uppercase tracking-widest text-zinc-600">
                {translate("notifications.preferences")}
              </p>
            </div>

            {/* Sound settings card */}
            <div className="overflow-hidden rounded-3xl border border-white/[0.07] bg-zinc-950/70 shadow-[0_0_0_1px_rgba(168,85,247,0.04)_inset] backdrop-blur-xl">
              <div className="border-b border-white/[0.05] px-5 py-3.5">
                <p className="text-[13px] font-bold text-white/70">
                  {translate("notifications.soundPrefs")}
                </p>
                <p className="mt-0.5 text-[11px] text-zinc-600">
                  Volume, style and test buttons
                </p>
              </div>
              <div className="p-4">
                {/* Strip outer card wrapper — embed the card variant inline */}
                <NotificationSoundToggle variant="card" />
              </div>
            </div>

            {/* Quick links */}
            <div className="mt-4 overflow-hidden rounded-3xl border border-white/[0.06] bg-zinc-950/60 backdrop-blur-xl">
              <div className="px-4 py-3.5 border-b border-white/[0.04]">
                <p className="text-[10px] font-black uppercase tracking-widest text-zinc-600">
                  Quick Links
                </p>
              </div>
              <nav className="p-2 space-y-0.5">
                {[
                  { href: "/chat",    label: translate("account.chatsAndSupport"),   dot: "bg-blue-400"   },
                  { href: "/support", label: translate("account.supportTickets"),    dot: "bg-violet-400" },
                  { href: "/account", label: translate("account.myAccount"),         dot: "bg-purple-400" },
                ].map(({ href, label, dot }) => (
                  <Link
                    key={href}
                    href={href}
                    className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-[12px] font-semibold text-white/35 transition-all hover:bg-white/[0.04] hover:text-white/65"
                  >
                    <span className={`h-1.5 w-1.5 rounded-full ${dot}`} />
                    {label}
                  </Link>
                ))}
              </nav>
            </div>
          </motion.aside>
        </div>
      </div>
    </main>
  );
}
