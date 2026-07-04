"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import Link from "next/link";
import { toast } from "sonner";
import {
  ArrowLeft,
  ArrowRight,
  AtSign,
  CheckCircle2,
  Clock3,
  Crown,
  DollarSign,
  Eye,
  EyeOff,
  Globe,
  Headphones,
  Layers,
  LayoutDashboard,
  LoaderCircle,
  Lock,
  Mail,
  Mars,
  Package,
  Pencil,
  Receipt,
  Settings as SettingsIcon,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Venus,
} from "lucide-react";
import { useAuth } from "../../components/auth/AuthProvider";
import { useMyOrders } from "../../components/members/useMyOrders";
import { useLanguage } from "../../lib/i18n/LanguageProvider";
import NotificationSoundToggle from "../../components/notifications/NotificationSoundToggle";
import UserAvatar, { VerifiedBadge } from "../../components/ui/UserAvatar";
import CustomerLevelBadge from "../../components/loyalty/CustomerLevelBadge";
import VipBadge from "../../components/loyalty/VipBadge";
import { computeCustomerLevel, getLevelDef, nextCustomerLevel, levelProgress } from "../../lib/loyalty/levels";

/* ═══════════════════════════ Helpers ═══════════════════════════ */
function parseMoney(v: number | string | undefined): number {
  if (typeof v === "number") return v;
  const n = Number(String(v ?? "").replace(/[^\d.]/g, ""));
  return Number.isFinite(n) ? n : 0;
}

function fmtDate(v: string | null | undefined, style: "short" | "long" = "short") {
  if (!v) return "—";
  const d = new Date(v);
  if (isNaN(d.getTime())) return "—";
  return style === "long"
    ? d.toLocaleDateString(undefined, { year: "numeric", month: "long" })
    : d.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "2-digit" });
}

function fmtTime(v: string | null | undefined) {
  if (!v) return "";
  const d = new Date(v);
  if (isNaN(d.getTime())) return "";
  return d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
}

const orderStatus = {
  "Awaiting Payment": { dot: "bg-orange-400", pill: "border-orange-500/25 bg-orange-500/10 text-orange-300" },
  Completed:  { dot: "bg-emerald-400", pill: "border-emerald-500/25 bg-emerald-500/10 text-emerald-300" },
  Processing: { dot: "bg-blue-400",    pill: "border-blue-500/25 bg-blue-500/10 text-blue-300" },
  Pending:    { dot: "bg-amber-400",   pill: "border-amber-500/25 bg-amber-500/10 text-amber-300" },
  Cancelled:  { dot: "bg-red-400",     pill: "border-red-500/25 bg-red-500/10 text-red-300" },
} as const;
type OrderStatusKey = keyof typeof orderStatus;

function statusConfig(s: string) {
  return orderStatus[s as OrderStatusKey] ??
    { dot: "bg-purple-400", pill: "border-purple-500/25 bg-purple-500/10 text-purple-300" };
}

const ORDER_STATUS_KEYS: Record<string, string> = {
  "Awaiting Payment": "order.status.awaitingPayment",
  Completed:  "order.status.completed",
  Processing: "order.status.processing",
  Pending:    "order.status.pending",
  Cancelled:  "order.status.cancelled",
};

/* ═══════════════════════════ Small parts ═══════════════════════════ */
function StatCard({
  icon: Icon, label, value, unit, tint,
}: {
  icon: React.ElementType; label: string; value: number | string; unit?: string;
  tint: { ring: string; glow: string };
}) {
  return (
    <div className="group relative overflow-hidden rounded-2xl border border-white/[0.07] bg-zinc-900/60 p-4 transition-colors hover:border-white/[0.12]">
      <div className="flex items-center justify-between">
        <div className={`grid h-9 w-9 place-items-center rounded-xl border ${tint.ring}`}>
          <Icon className="h-4 w-4" />
        </div>
      </div>
      <p className="mt-3 text-[10px] font-bold uppercase tracking-widest text-zinc-600">{label}</p>
      <p className="mt-1 text-2xl font-black leading-none tabular-nums text-white">
        {value}{unit && <span className="ml-1 text-xs font-bold text-zinc-500">{unit}</span>}
      </p>
      <div className={`pointer-events-none absolute -bottom-6 -right-6 h-20 w-20 rounded-full ${tint.glow} blur-2xl`} />
    </div>
  );
}

function ProfileStat({ label, value, accent }: { label: string; value: string; accent?: string }) {
  return (
    <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2.5">
      <p className="text-[10px] font-bold uppercase tracking-widest text-zinc-600">{label}</p>
      <p className="mt-0.5 truncate text-sm font-black tabular-nums" style={{ color: accent ?? "#e4e4e7" }}>{value}</p>
    </div>
  );
}

function OrderCard({
  order, index,
}: {
  order: { productName: string; status: string; price: number | string; createdAt: string | null; orderRef?: string | null };
  index: number;
}) {
  const { translate } = useLanguage();
  const sc = statusConfig(order.status);
  const price = parseMoney(order.price);
  const statusLabel = ORDER_STATUS_KEYS[order.status] ? translate(ORDER_STATUS_KEYS[order.status]) : order.status;

  const inner = (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, delay: index * 0.04 }}
      className="group flex items-center gap-4 rounded-2xl border border-white/[0.06] bg-zinc-900/40 px-4 py-3.5 transition-all duration-200 hover:border-purple-500/25 hover:bg-purple-500/[0.05]"
    >
      <div className="relative grid h-11 w-11 flex-shrink-0 place-items-center rounded-xl bg-gradient-to-br from-purple-700/30 to-fuchsia-700/20 ring-1 ring-purple-500/15">
        <Package className="h-5 w-5 text-purple-300" />
        <span className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-zinc-900 ${sc.dot}`} />
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-bold text-white transition-colors group-hover:text-purple-100">{order.productName}</p>
        <div className="mt-0.5 flex items-center gap-2 text-[11px] text-zinc-600">
          <span>{fmtDate(order.createdAt)}</span>
          {fmtTime(order.createdAt) && (<><span>·</span><span>{fmtTime(order.createdAt)}</span></>)}
        </div>
        <span className={`mt-1 inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold sm:hidden ${sc.pill}`}>
          <span className={`h-1.5 w-1.5 rounded-full ${sc.dot}`} />{statusLabel}
        </span>
      </div>
      <div className="flex flex-shrink-0 items-center gap-3">
        <span className={`hidden items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold sm:inline-flex ${sc.pill}`}>
          <span className={`h-1.5 w-1.5 rounded-full ${sc.dot}`} />{statusLabel}
        </span>
        <span className="text-sm font-black tabular-nums text-white">
          {price.toLocaleString()}<span className="ml-0.5 text-[10px] font-bold text-zinc-600">EGP</span>
        </span>
        <ArrowRight className="h-4 w-4 text-zinc-700 transition-all group-hover:translate-x-0.5 group-hover:text-purple-300 rtl:rotate-180" />
      </div>
    </motion.div>
  );

  return order.orderRef ? (
    <Link href={`/account/orders/${encodeURIComponent(order.orderRef)}`} className="block">{inner}</Link>
  ) : inner;
}

function CardShell({
  icon, title, desc, action, children, bodyClass = "p-5",
}: { icon?: React.ReactNode; title: string; desc?: string; action?: React.ReactNode; children: React.ReactNode; bodyClass?: string }) {
  return (
    <div className="overflow-hidden rounded-3xl border border-white/[0.06] bg-zinc-900/40">
      <div className="flex items-center justify-between gap-3 border-b border-white/[0.05] px-5 py-4">
        <div className="flex items-center gap-3">
          {icon && <div className="grid h-8 w-8 place-items-center rounded-xl border border-purple-500/20 bg-purple-500/10 text-purple-300">{icon}</div>}
          <div>
            <p className="text-sm font-black text-white">{title}</p>
            {desc && <p className="mt-0.5 text-[11px] text-zinc-600">{desc}</p>}
          </div>
        </div>
        {action}
      </div>
      <div className={bodyClass}>{children}</div>
    </div>
  );
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return <p className="mb-2 text-[11px] font-black uppercase tracking-widest text-zinc-600">{children}</p>;
}

/* ═══════════════════════════ Types ═══════════════════════════ */
type AccountSettings = {
  full_name: string;
  gender: "male" | "female";
  name_changed_at: string | null;
  can_change_name: boolean;
  days_remaining: number;
  next_name_change_at: string | null;
  cooldown_days: number;
};
type TabKey = "overview" | "orders" | "settings";

/* ═══════════════════════════════════════════════════════════════
   ACCOUNT DASHBOARD
═══════════════════════════════════════════════════════════════ */
export default function AccountPage() {
  const router = useRouter();
  const { profile, accessToken, role, status, isLoading, reloadProfile } = useAuth();
  const { translate } = useLanguage();
  const tr = (key: string, vars?: Record<string, string | number>) => {
    let s = translate(key);
    if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v));
    return s;
  };

  useEffect(() => {
    if (!isLoading && !accessToken) router.replace("/login");
  }, [accessToken, isLoading, router]);

  const [tab, setTab] = useState<TabKey>("overview");
  const { data: ordersData, isLoading: ordersLoading } = useMyOrders(50);

  const isOwner  = role === "owner";
  const isAdmin  = role === "admin" || role === "owner";
  const fullName = profile?.full_name || profile?.email || translate("account.unknown");
  const email    = profile?.email ?? "—";
  const createdAt = profile?.created_at ?? null;

  const allOrders = ordersData?.recentOrders ?? [];
  const latestOrderRef = allOrders.find((o) => o.orderRef)?.orderRef ?? null;
  const ORDERS_PREVIEW = 5;

  const totalSpent = useMemo(
    () => (ordersData?.recentOrders ?? []).filter((o) => o.status === "Completed").reduce((a, o) => a + parseMoney(o.price), 0),
    [ordersData]
  );

  /* Server stats */
  const [accountStats, setAccountStats] = useState<
    { orders: number; completed: number; total_spent: number; first_order_at: string | null; last_order_at: string | null; level: string } | null
  >(null);
  useEffect(() => {
    if (!accessToken) return;
    let cancelled = false;
    (async () => {
      try {
        const r = await fetch("/api/account/stats", { headers: { Authorization: `Bearer ${accessToken}` } });
        const j = await r.json();
        if (!cancelled && j.success) setAccountStats(j.data);
      } catch { /* non-fatal */ }
    })();
    return () => { cancelled = true; };
  }, [accessToken]);

  const fallbackCompleted = useMemo(() => (ordersData?.recentOrders ?? []).filter((o) => o.status === "Completed").length, [ordersData]);
  const fallbackLevel = useMemo(() => computeCustomerLevel(fallbackCompleted), [fallbackCompleted]);
  const customerLevel = accountStats ? getLevelDef(accountStats.level) : fallbackLevel;

  const statTotalOrders = accountStats?.orders ?? ordersData?.totalOrders ?? allOrders.length;
  const statCompleted   = accountStats?.completed ?? ordersData?.completedOrders ?? 0;
  const statSpent       = accountStats?.total_spent ?? totalSpent;
  const statLastOrder   = accountStats?.last_order_at ?? null;
  const avgOrderValue   = statCompleted > 0 ? statSpent / statCompleted : 0;
  const completionRate  = statTotalOrders > 0 ? Math.round((statCompleted / statTotalOrders) * 100) : 0;
  const nextLevel       = nextCustomerLevel(customerLevel.key);
  const levelPct        = Math.round(levelProgress(statCompleted, undefined) * 100);

  /* Settings: name + gender */
  const [settings, setSettings] = useState<AccountSettings | null>(null);
  const [nameInput, setNameInput] = useState("");
  const [savingName, setSavingName] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);
  const [savingGender, setSavingGender] = useState(false);
  useEffect(() => {
    if (!accessToken) return;
    let cancelled = false;
    (async () => {
      try {
        const r = await fetch("/api/account/settings", { headers: { Authorization: `Bearer ${accessToken}` } });
        const j = await r.json();
        if (!cancelled && j.success) { setSettings(j.settings); setNameInput(j.settings.full_name ?? ""); }
      } catch { /* non-fatal */ }
    })();
    return () => { cancelled = true; };
  }, [accessToken]);

  async function saveName() {
    const val = nameInput.trim();
    if (!val || !accessToken || savingName || !settings || val === settings.full_name) return;
    setSavingName(true); setNameError(null);
    try {
      const r = await fetch("/api/account/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
        body: JSON.stringify({ full_name: val }),
      });
      const j = await r.json();
      if (j.success) { setSettings(j.settings); setNameInput(j.settings.full_name ?? ""); await reloadProfile(); toast.success(tr("account.settings.nameUpdated")); }
      else setNameError(j.error ?? "Failed to update name.");
    } catch { setNameError("Network error. Please try again."); }
    finally { setSavingName(false); }
  }

  async function saveGender(g: "male" | "female") {
    if (!accessToken || savingGender || !settings || settings.gender === g) return;
    setSavingGender(true);
    const prev = settings.gender;
    setSettings({ ...settings, gender: g });
    try {
      const r = await fetch("/api/account/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
        body: JSON.stringify({ gender: g }),
      });
      const j = await r.json();
      if (j.success) { setSettings(j.settings); toast.success(tr("account.settings.genderUpdated")); }
      else { setSettings((s) => (s ? { ...s, gender: prev } : s)); toast.error(j.error ?? "Failed."); }
    } catch { setSettings((s) => (s ? { ...s, gender: prev } : s)); toast.error("Network error."); }
    finally { setSavingGender(false); }
  }

  /* Username */
  const [usernameInput, setUsernameInput]   = useState("");
  const [usernameLoading, setUsernameLoading] = useState(false);
  const [usernameError, setUsernameError]   = useState<string | null>(null);
  const [usernameSaved, setUsernameSaved]   = useState(false);
  const [prevUsername, setPrevUsername] = useState<string | null>(profile?.username ?? null);
  if ((profile?.username ?? null) !== prevUsername) {
    setPrevUsername(profile?.username ?? null);
    if (profile?.username) setUsernameInput(profile.username);
  }
  async function handleSaveUsername() {
    const val = usernameInput.trim();
    if (!val || !accessToken) return;
    setUsernameLoading(true); setUsernameError(null); setUsernameSaved(false);
    try {
      const res = await fetch("/api/profile/username", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
        body: JSON.stringify({ username: val }),
      });
      const j = await res.json();
      if (j.success) { setUsernameInput(j.username); setUsernameSaved(true); await reloadProfile(); setTimeout(() => setUsernameSaved(false), 3500); }
      else setUsernameError(j.error ?? "Failed to save username.");
    } catch { setUsernameError("Network error. Please try again."); }
    finally { setUsernameLoading(false); }
  }

  /* Privacy */
  const [privacy, setPrivacy] = useState({ show_orders_count: true, show_total_spent: true, show_reviews: true, show_recent_purchases: true });
  const [privacySaving, setPrivacySaving] = useState<string | null>(null);
  useEffect(() => {
    if (!accessToken) return;
    fetch("/api/account/privacy", { headers: { Authorization: `Bearer ${accessToken}` } })
      .then((r) => r.json())
      .then((j: { success: boolean; privacy?: typeof privacy }) => { if (j.success && j.privacy) setPrivacy(j.privacy); })
      .catch(() => {});
  }, [accessToken]);
  async function togglePrivacy(key: keyof typeof privacy) {
    if (!accessToken || privacySaving) return;
    const next = !privacy[key];
    setPrivacy((p) => ({ ...p, [key]: next }));
    setPrivacySaving(key);
    try {
      const r = await fetch("/api/account/privacy", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
        body: JSON.stringify({ [key]: next }),
      });
      const j = await r.json() as { success: boolean; privacy?: typeof privacy };
      if (j.success && j.privacy) setPrivacy(j.privacy); else setPrivacy((p) => ({ ...p, [key]: !next }));
    } catch { setPrivacy((p) => ({ ...p, [key]: !next })); }
    finally { setPrivacySaving(null); }
  }

  /* Loading / blocked */
  if (isLoading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-zinc-950">
        <div className="flex flex-col items-center gap-3">
          <LoaderCircle className="h-6 w-6 animate-spin text-purple-400" />
          <p className="text-xs font-semibold text-zinc-600">{translate("account.loading")}</p>
        </div>
      </main>
    );
  }
  if (!accessToken) return null;
  if (status && status !== "Active") {
    return (
      <main className="flex min-h-screen items-center justify-center bg-zinc-950 px-4">
        <div className="w-full max-w-sm rounded-2xl border border-red-500/20 bg-zinc-900/60 p-8 text-center">
          <ShieldCheck className="mx-auto mb-4 h-10 w-10 text-red-400" />
          <h2 className="text-xl font-black text-white">{status === "Suspended" ? translate("account.accountSuspended") : translate("account.accountBanned")}</h2>
          <p className="mt-2 text-sm text-zinc-500">{translate("account.statusBlocked")}</p>
        </div>
      </main>
    );
  }

  const roleLabel = role === "owner" ? translate("admin.role.owner")
    : role === "admin" ? translate("admin.role.admin")
    : role === "moderator" ? translate("admin.role.moderator")
    : role === "helper" ? translate("admin.role.helper")
    : translate("account.roleUser");

  const NAV: { key: TabKey; label: string; icon: React.ElementType }[] = [
    { key: "overview", label: tr("account.tab.overview"), icon: LayoutDashboard },
    { key: "orders",   label: tr("account.tab.orders"),   icon: ShoppingBag },
    { key: "settings", label: tr("account.tab.settings"), icon: SettingsIcon },
  ];

  const kpiTints = {
    purple:  { ring: "border-purple-500/20 bg-purple-500/10 text-purple-300",   glow: "bg-purple-500/[0.08]" },
    emerald: { ring: "border-emerald-500/20 bg-emerald-500/10 text-emerald-300", glow: "bg-emerald-500/[0.08]" },
    amber:   { ring: "border-amber-500/20 bg-amber-500/10 text-amber-300",       glow: "bg-amber-500/[0.08]" },
    fuchsia: { ring: "border-fuchsia-500/20 bg-fuchsia-500/10 text-fuchsia-300", glow: "bg-fuchsia-500/[0.08]" },
  };

  /* ════════════ RENDER ════════════ */
  return (
    <main className="min-h-screen bg-zinc-950 text-white">
      <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
        <div className="absolute -left-40 -top-40 h-[600px] w-[600px] rounded-full bg-purple-700/[0.07] blur-[150px]" />
        <div className="absolute bottom-0 right-0 h-[420px] w-[420px] rounded-full bg-fuchsia-600/[0.05] blur-[120px]" />
      </div>

      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:py-8">

        {/* Top bar */}
        <div className="mb-6 flex items-center justify-between">
          <button onClick={() => router.push("/")}
            className="inline-flex items-center gap-2 rounded-xl border border-white/[0.08] bg-zinc-900/60 px-4 py-2 text-sm font-semibold text-zinc-400 transition hover:border-purple-500/25 hover:text-white">
            <ArrowLeft className="h-4 w-4 rtl:rotate-180" />{translate("account.backToStore")}
          </button>
          <div className="inline-flex items-center gap-2 rounded-xl border border-purple-500/20 bg-purple-500/[0.08] px-4 py-2 text-sm font-semibold text-purple-300">
            <Layers className="h-4 w-4" />{translate("account.myAccount")}
          </div>
        </div>

        <div className="lg:grid lg:grid-cols-[280px_1fr] lg:gap-6">

          {/* ══════════ SIDEBAR ══════════ */}
          <aside className="space-y-4 lg:sticky lg:top-6 lg:self-start">
            {/* Profile card */}
            <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35 }}
              className="overflow-hidden rounded-3xl border border-white/[0.07] bg-zinc-900/50">
              <div className="relative h-20 bg-gradient-to-r from-purple-900/70 via-purple-800/50 to-fuchsia-900/40">
                <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_30%_40%,rgba(168,85,247,0.3),transparent_60%)]" />
              </div>
              <div className="px-5 pb-5 text-center">
                <div className="-mt-11 mb-3 flex justify-center">
                  <UserAvatar role={role} verified={profile?.verified} vipTier={profile?.vip_tier} loyaltyLevel={customerLevel.key} size="2xl"
                    className="shadow-[0_0_25px_rgba(168,85,247,0.35)]" />
                </div>
                <div className="flex items-center justify-center gap-1.5">
                  <h1 className="truncate text-lg font-black text-white">{fullName}</h1>
                  {profile?.verified && <VerifiedBadge />}
                </div>
                <p className="mt-0.5 flex items-center justify-center gap-1.5 truncate text-xs text-zinc-500">
                  <Mail className="h-3 w-3 flex-shrink-0" />{email}
                </p>
                <div className="mt-3 flex flex-wrap items-center justify-center gap-1.5">
                  {isOwner && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-200">
                      <Crown className="h-2.5 w-2.5" />{translate("admin.role.owner")}
                    </span>
                  )}
                  {!isOwner && isAdmin && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-purple-400/30 bg-purple-500/15 px-2 py-0.5 text-[10px] font-bold text-purple-200">
                      <Crown className="h-2.5 w-2.5" />{translate("admin.role.admin")}
                    </span>
                  )}
                  <CustomerLevelBadge level={customerLevel.key} size="sm" />
                  <VipBadge tier={profile?.vip_tier} size="sm" />
                </div>
                <p className="mt-3 border-t border-white/[0.05] pt-3 text-[11px] text-zinc-700">
                  {translate("account.memberSince")} {fmtDate(createdAt, "long")}
                </p>
                {isAdmin && (
                  <Link href="/admin"
                    className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-purple-500/25 bg-purple-500/10 px-4 py-2.5 text-sm font-bold text-purple-200 transition hover:border-purple-400/40 hover:bg-purple-500/20">
                    <Layers className="h-4 w-4" />{translate("account.adminPanel")}<ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" />
                  </Link>
                )}
              </div>
            </motion.div>

            {/* Nav */}
            <nav className="flex gap-1.5 overflow-x-auto rounded-2xl border border-white/[0.06] bg-zinc-900/40 p-1.5 lg:flex-col lg:overflow-visible">
              {NAV.map((n) => {
                const active = tab === n.key;
                return (
                  <button key={n.key} onClick={() => setTab(n.key)}
                    className={`relative flex flex-1 items-center justify-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-bold transition-colors lg:flex-none lg:justify-start ${
                      active ? "text-white" : "text-zinc-500 hover:text-zinc-300"}`}>
                    {active && (
                      <motion.div layoutId="acct-nav" className="absolute inset-0 rounded-xl border border-purple-500/30 bg-purple-500/15"
                        transition={{ type: "spring", stiffness: 380, damping: 30 }} />
                    )}
                    <n.icon className="relative h-4 w-4 flex-shrink-0" />
                    <span className="relative whitespace-nowrap">{n.label}</span>
                  </button>
                );
              })}
            </nav>
          </aside>

          {/* ══════════ CONTENT ══════════ */}
          <section className="mt-5 min-w-0 lg:mt-0">
            <AnimatePresence mode="wait">

              {/* ─────── OVERVIEW ─────── */}
              {tab === "overview" && (
                <motion.div key="ov" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.22 }} className="space-y-5">
                  {/* Quick actions */}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <button onClick={() => setTab("orders")}
                      className="group flex items-center gap-3.5 rounded-2xl border border-white/[0.07] bg-zinc-900/50 p-4 text-left transition-all hover:border-purple-500/30 hover:bg-purple-500/[0.05]">
                      <div className="grid h-11 w-11 flex-shrink-0 place-items-center rounded-xl border border-purple-500/20 bg-purple-500/10 text-purple-300 transition-colors group-hover:bg-purple-500/20"><ShoppingBag className="h-5 w-5" /></div>
                      <div className="min-w-0 flex-1"><p className="text-sm font-black text-white">{tr("account.action.orders")}</p><p className="truncate text-[11px] text-zinc-600">{tr("account.action.ordersDesc")}</p></div>
                      <ArrowRight className="h-4 w-4 flex-shrink-0 text-zinc-700 transition-all group-hover:translate-x-0.5 group-hover:text-purple-300 rtl:rotate-180" />
                    </button>
                    {latestOrderRef ? (
                      <Link href={`/account/orders/${encodeURIComponent(latestOrderRef)}`}
                        className="group flex items-center gap-3.5 rounded-2xl border border-white/[0.07] bg-zinc-900/50 p-4 transition-all hover:border-fuchsia-500/30 hover:bg-fuchsia-500/[0.05]">
                        <div className="grid h-11 w-11 flex-shrink-0 place-items-center rounded-xl border border-fuchsia-500/20 bg-fuchsia-500/10 text-fuchsia-300 transition-colors group-hover:bg-fuchsia-500/20"><Package className="h-5 w-5" /></div>
                        <div className="min-w-0 flex-1"><p className="text-sm font-black text-white">{tr("account.action.orderChat")}</p><p className="truncate text-[11px] text-zinc-600">{tr("account.action.orderChatDesc")}</p></div>
                        <ArrowRight className="h-4 w-4 flex-shrink-0 text-zinc-700 transition-all group-hover:translate-x-0.5 group-hover:text-fuchsia-300 rtl:rotate-180" />
                      </Link>
                    ) : (
                      <div className="flex items-center gap-3.5 rounded-2xl border border-white/[0.05] bg-zinc-900/30 p-4 opacity-60">
                        <div className="grid h-11 w-11 flex-shrink-0 place-items-center rounded-xl border border-white/[0.06] bg-white/[0.03] text-zinc-600"><Package className="h-5 w-5" /></div>
                        <div className="min-w-0 flex-1"><p className="text-sm font-black text-zinc-400">{tr("account.action.orderChat")}</p><p className="truncate text-[11px] text-zinc-700">{translate("account.noOrders")}</p></div>
                      </div>
                    )}
                    <Link href="/chat"
                      className="group flex items-center gap-3.5 rounded-2xl border border-white/[0.07] bg-zinc-900/50 p-4 transition-all hover:border-emerald-500/30 hover:bg-emerald-500/[0.05]">
                      <div className="grid h-11 w-11 flex-shrink-0 place-items-center rounded-xl border border-emerald-500/20 bg-emerald-500/10 text-emerald-300 transition-colors group-hover:bg-emerald-500/20"><Headphones className="h-5 w-5" /></div>
                      <div className="min-w-0 flex-1"><p className="text-sm font-black text-white">{tr("account.action.supportChat")}</p><p className="truncate text-[11px] text-zinc-600">{tr("account.action.supportChatDesc")}</p></div>
                      <ArrowRight className="h-4 w-4 flex-shrink-0 text-zinc-700 transition-all group-hover:translate-x-0.5 group-hover:text-emerald-300 rtl:rotate-180" />
                    </Link>
                  </div>

                  {/* KPIs */}
                  <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
                    <StatCard icon={Sparkles} label={translate("account.totalOrders")} value={ordersLoading ? "—" : (ordersData?.totalOrders ?? 0)} tint={kpiTints.purple} />
                    <StatCard icon={CheckCircle2} label={translate("account.completedOrders")} value={ordersLoading ? "—" : (ordersData?.completedOrders ?? 0)} tint={kpiTints.emerald} />
                    <StatCard icon={Clock3} label={translate("account.pendingOrders")} value={ordersLoading ? "—" : (ordersData?.pendingOrders ?? 0)} tint={kpiTints.amber} />
                    <StatCard icon={DollarSign} label={translate("account.totalSpent")} value={ordersLoading ? "—" : totalSpent.toLocaleString()} unit="EGP" tint={kpiTints.fuchsia} />
                  </div>

                  {/* Loyalty */}
                  <CardShell title={translate("account.stats.title")} icon={<span className="text-sm" aria-hidden>{customerLevel.emoji}</span>}>
                    <div className="rounded-2xl border p-4" style={{ borderColor: `${customerLevel.color}33`, background: `${customerLevel.color}0d` }}>
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-2"><CustomerLevelBadge level={customerLevel.key} size="md" /><VipBadge tier={profile?.vip_tier} size="md" /></div>
                        {nextLevel ? (
                          <span className="text-[11px] font-bold text-zinc-500">{levelPct}% → <span style={{ color: nextLevel.color }}>{nextLevel.emoji} {nextLevel.label}</span></span>
                        ) : (<span className="text-[11px] font-bold text-amber-300">{translate("account.stats.maxLevel")}</span>)}
                      </div>
                      <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-white/[0.06]">
                        <motion.div className="h-full rounded-full" style={{ background: `linear-gradient(90deg, ${customerLevel.color}, ${nextLevel?.color ?? customerLevel.color})` }}
                          initial={{ width: 0 }} animate={{ width: `${nextLevel ? Math.max(levelPct, 3) : 100}%` }} transition={{ duration: 0.8, ease: "easeOut" }} />
                      </div>
                    </div>
                    <div className="mt-5 grid grid-cols-3 gap-3">
                      <ProfileStat label={translate("account.stats.avgOrder")} value={`${Math.round(avgOrderValue).toLocaleString()} EGP`} accent="#f59e0b" />
                      <ProfileStat label={translate("account.stats.completionRate")} value={`${completionRate}%`} accent="#22d3ee" />
                      <ProfileStat label={translate("account.stats.lastOrder")} value={statLastOrder ? fmtDate(statLastOrder, "long") : "—"} />
                    </div>
                  </CardShell>

                  {/* Recent orders */}
                  <CardShell
                    title={translate("account.orders")}
                    icon={<ShoppingBag className="h-4 w-4" />}
                    desc={!ordersLoading && allOrders.length > 0 ? `${allOrders.length} ${allOrders.length === 1 ? translate("account.orderCount.one") : translate("account.orderCount.other")}` : undefined}
                    action={allOrders.length > ORDERS_PREVIEW ? (
                      <button onClick={() => setTab("orders")} className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.08] bg-zinc-800/60 px-3 py-1.5 text-xs font-semibold text-zinc-400 transition hover:border-purple-500/25 hover:text-purple-300">
                        {tr("account.viewAllOrders")}<ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" />
                      </button>
                    ) : undefined}
                    bodyClass="p-4"
                  >
                    {ordersLoading ? (
                      <div className="space-y-2.5">{Array.from({ length: 3 }).map((_, i) => <div key={i} className="h-16 animate-pulse rounded-2xl border border-white/[0.04] bg-zinc-800/40" />)}</div>
                    ) : allOrders.length === 0 ? (
                      <div className="flex flex-col items-center justify-center gap-4 py-12">
                        <div className="grid h-14 w-14 place-items-center rounded-2xl border border-white/[0.06] bg-zinc-800/50 text-zinc-600"><Receipt className="h-6 w-6" /></div>
                        <div className="text-center"><p className="text-sm font-bold text-zinc-400">{translate("account.noOrders")}</p><p className="mt-0.5 text-xs text-zinc-600">{translate("account.ordersEmptyDesc")}</p></div>
                        <Link href="/#products" className="inline-flex items-center gap-2 rounded-xl border border-purple-500/20 bg-purple-500/10 px-4 py-2 text-sm font-semibold text-purple-300 transition hover:bg-purple-500/15"><ShoppingBag className="h-4 w-4" />{translate("account.browseProducts")}</Link>
                      </div>
                    ) : (
                      <div className="space-y-2">{allOrders.slice(0, ORDERS_PREVIEW).map((o, i) => <OrderCard key={`${o.productName}-${i}`} order={o} index={i} />)}</div>
                    )}
                  </CardShell>
                </motion.div>
              )}

              {/* ─────── ORDERS ─────── */}
              {tab === "orders" && (
                <motion.div key="or" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.22 }}>
                  <CardShell
                    title={translate("account.orders")}
                    icon={<ShoppingBag className="h-4 w-4" />}
                    desc={!ordersLoading && allOrders.length > 0 ? `${allOrders.length} ${allOrders.length === 1 ? translate("account.orderCount.one") : translate("account.orderCount.other")}` : undefined}
                    bodyClass="p-4"
                  >
                    {ordersLoading ? (
                      <div className="space-y-2.5">{Array.from({ length: 6 }).map((_, i) => <div key={i} className="h-16 animate-pulse rounded-2xl border border-white/[0.04] bg-zinc-800/40" />)}</div>
                    ) : allOrders.length === 0 ? (
                      <div className="flex flex-col items-center justify-center gap-4 py-16">
                        <div className="grid h-14 w-14 place-items-center rounded-2xl border border-white/[0.06] bg-zinc-800/50 text-zinc-600"><Receipt className="h-6 w-6" /></div>
                        <div className="text-center"><p className="text-sm font-bold text-zinc-400">{translate("account.noOrders")}</p><p className="mt-0.5 text-xs text-zinc-600">{translate("account.ordersEmptyDesc")}</p></div>
                        <Link href="/#products" className="inline-flex items-center gap-2 rounded-xl border border-purple-500/20 bg-purple-500/10 px-4 py-2 text-sm font-semibold text-purple-300 transition hover:bg-purple-500/15"><ShoppingBag className="h-4 w-4" />{translate("account.browseProducts")}</Link>
                      </div>
                    ) : (
                      <div className={allOrders.length > 8 ? "max-h-[70vh] space-y-2 overflow-y-auto pr-1" : "space-y-2"}
                        style={allOrders.length > 8 ? { scrollbarWidth: "thin", scrollbarColor: "rgba(255,255,255,0.08) transparent" } : undefined}>
                        {allOrders.map((o, i) => <OrderCard key={`${o.productName}-${i}`} order={o} index={Math.min(i, 8)} />)}
                      </div>
                    )}
                  </CardShell>
                </motion.div>
              )}

              {/* ─────── SETTINGS ─────── */}
              {tab === "settings" && (
                <motion.div key="se" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.22 }} className="space-y-5">

                  {/* Profile settings */}
                  <CardShell icon={<Pencil className="h-4 w-4" />} title={tr("account.settings.profileTitle")} desc={tr("account.settings.profileDesc")}>
                    <SectionLabel>{tr("account.settings.displayName")}</SectionLabel>
                    <div className="flex gap-2">
                      <input type="text" value={nameInput} onChange={(e) => { setNameInput(e.target.value); setNameError(null); }} maxLength={40}
                        disabled={!settings || !settings.can_change_name || savingName} placeholder={tr("account.settings.displayName")}
                        className="flex-1 rounded-xl border border-white/[0.08] bg-zinc-900/70 px-4 py-2.5 text-sm font-semibold text-white placeholder:text-zinc-700 transition focus:border-purple-500/40 focus:outline-none focus:ring-1 focus:ring-purple-500/20 disabled:cursor-not-allowed disabled:opacity-50" />
                      <button onClick={saveName}
                        disabled={!settings || !settings.can_change_name || savingName || !nameInput.trim() || nameInput.trim().length < 2 || nameInput.trim() === settings?.full_name}
                        className="flex shrink-0 items-center gap-2 rounded-xl border border-purple-500/30 bg-purple-500/15 px-4 py-2.5 text-sm font-bold text-purple-200 transition hover:border-purple-400/40 hover:bg-purple-500/25 disabled:cursor-not-allowed disabled:opacity-40">
                        {savingName ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}{tr("account.settings.save")}
                      </button>
                    </div>
                    {settings && !settings.can_change_name ? (
                      <p className="mt-2 flex items-center gap-1.5 text-[11px] font-semibold text-amber-300/80"><Lock className="h-3 w-3" />{tr("account.settings.nameLocked", { days: settings.days_remaining })}</p>
                    ) : (
                      <p className="mt-2 text-[11px] text-zinc-700">{tr("account.settings.displayNameHint", { days: settings?.cooldown_days ?? 20 })}</p>
                    )}
                    {nameError && <p className="mt-2 text-[12px] font-semibold text-red-400">⚠ {nameError}</p>}

                    <div className="mt-5 border-t border-white/[0.05] pt-5">
                      <SectionLabel>{tr("account.settings.gender")}</SectionLabel>
                      <p className="-mt-1 mb-2 text-[11px] text-zinc-700">{tr("account.settings.genderHint")}</p>
                      <div className="grid grid-cols-2 gap-2.5">
                        {([
                          { key: "male" as const, label: tr("account.settings.male"), icon: Mars, on: "border-blue-500/40 bg-blue-500/15 text-blue-200" },
                          { key: "female" as const, label: tr("account.settings.female"), icon: Venus, on: "border-pink-500/40 bg-pink-500/15 text-pink-200" },
                        ]).map(({ key, label, icon: Icon, on }) => {
                          const active = settings?.gender === key;
                          return (
                            <button key={key} onClick={() => saveGender(key)} disabled={savingGender || !settings}
                              className={`flex items-center justify-center gap-2 rounded-xl border px-4 py-3 text-sm font-bold transition-all disabled:opacity-60 ${active ? on : "border-white/[0.08] bg-zinc-900/50 text-zinc-400 hover:border-white/15 hover:text-white"}`}>
                              <Icon className="h-4 w-4" />{label}{active && <CheckCircle2 className="h-3.5 w-3.5" />}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </CardShell>

                  {/* Public profile */}
                  <CardShell icon={<Globe className="h-4 w-4" />} title="Public Profile" desc="Your shareable public page">
                    <p className="mb-4 text-[12px] leading-relaxed text-zinc-500">Claim a username to get a shareable public profile. It shows your loyalty level, badges, and latest reviews — no private data is exposed.</p>
                    {profile?.username && (
                      <Link href={`/profile/${profile.username}`} target="_blank" className="mb-4 flex items-center justify-between rounded-2xl border border-emerald-500/20 bg-emerald-500/[0.06] px-4 py-3 text-sm text-emerald-300 transition hover:border-emerald-400/30 hover:bg-emerald-500/10">
                        <div className="flex min-w-0 items-center gap-2"><AtSign className="h-4 w-4 shrink-0" /><span className="truncate font-bold">profile/{profile.username}</span></div>
                        <ArrowRight className="ml-2 h-4 w-4 shrink-0 rtl:rotate-180" />
                      </Link>
                    )}
                    <div className="flex gap-2">
                      <div className="relative flex-1">
                        <div className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center"><AtSign className="h-3.5 w-3.5 text-zinc-600" /></div>
                        <input type="text" value={usernameInput} onChange={(e) => { setUsernameInput(e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, "")); setUsernameError(null); setUsernameSaved(false); }}
                          placeholder="your_username" maxLength={30} disabled={usernameLoading}
                          className="w-full rounded-xl border border-white/[0.08] bg-zinc-900/70 py-2.5 pl-9 pr-4 text-sm font-semibold text-white placeholder:text-zinc-700 transition focus:border-purple-500/40 focus:outline-none focus:ring-1 focus:ring-purple-500/20 disabled:opacity-50" />
                      </div>
                      <button onClick={handleSaveUsername} disabled={usernameLoading || !usernameInput.trim() || usernameInput.trim().length < 3 || usernameInput.trim() === (profile?.username ?? "")}
                        className="flex shrink-0 items-center gap-2 rounded-xl border border-purple-500/30 bg-purple-500/15 px-4 py-2.5 text-sm font-bold text-purple-200 transition hover:border-purple-400/40 hover:bg-purple-500/25 disabled:cursor-not-allowed disabled:opacity-40">
                        {usernameLoading ? <LoaderCircle className="h-4 w-4 animate-spin" /> : usernameSaved ? <CheckCircle2 className="h-4 w-4 text-emerald-400" /> : <Globe className="h-4 w-4" />}
                        <span>{usernameLoading ? "Saving…" : usernameSaved ? "Saved!" : profile?.username ? "Update" : "Claim"}</span>
                      </button>
                    </div>
                    <p className="mt-2 text-[11px] text-zinc-700">3–30 characters · lowercase letters, numbers, _ and - only</p>
                    {usernameError && <p className="mt-2 text-[12px] font-semibold text-red-400">⚠ {usernameError}</p>}

                    <div className="mt-5 border-t border-white/[0.05] pt-5">
                      <div className="mb-3 flex items-center gap-2"><Lock className="h-3.5 w-3.5 text-zinc-600" /><p className="text-[11px] font-black uppercase tracking-widest text-zinc-600">Privacy Settings</p></div>
                      <div className="space-y-2">
                        {([
                          { key: "show_orders_count" as const, label: "Show Orders Count", desc: "Total & completed orders" },
                          { key: "show_total_spent" as const, label: "Show Total Spent", desc: "Amount spent on orders" },
                          { key: "show_reviews" as const, label: "Show Reviews", desc: "Review count & latest reviews" },
                          { key: "show_recent_purchases" as const, label: "Show Recent Purchases", desc: "Last 5 completed purchases" },
                        ]).map(({ key, label, desc }) => {
                          const enabled = privacy[key]; const saving = privacySaving === key;
                          return (
                            <div key={key} className="flex items-center justify-between gap-4 rounded-xl border border-white/[0.05] bg-zinc-900/40 px-3.5 py-2.5">
                              <div className="min-w-0"><p className="text-[12px] font-bold text-zinc-300">{label}</p><p className="text-[10px] text-zinc-700">{desc}</p></div>
                              <button type="button" onClick={() => togglePrivacy(key)} disabled={!!saving} aria-label={`${enabled ? "Hide" : "Show"} ${label}`}
                                className={["relative flex h-6 w-11 shrink-0 items-center rounded-full border transition-all duration-200",
                                  enabled ? "border-emerald-500/40 bg-emerald-500/25" : "border-white/[0.08] bg-white/[0.04]", saving ? "cursor-wait opacity-50" : "cursor-pointer"].join(" ")}>
                                <span className={["absolute left-0.5 flex h-5 w-5 items-center justify-center rounded-full border transition-all duration-200",
                                  enabled ? "translate-x-5 border-emerald-400/40 bg-emerald-400 text-zinc-900" : "translate-x-0 border-zinc-700 bg-zinc-700 text-zinc-400"].join(" ")}>
                                  {saving ? <LoaderCircle className="h-2.5 w-2.5 animate-spin" /> : enabled ? <Eye className="h-2.5 w-2.5" /> : <EyeOff className="h-2.5 w-2.5" />}
                                </span>
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </CardShell>

                  {/* Notifications */}
                  <NotificationSoundToggle variant="card" />

                  {/* Account info */}
                  <CardShell icon={<ShieldCheck className="h-4 w-4" />} title={translate("account.accountInfo")}>
                    <div className="space-y-2.5">
                      {[
                        { label: translate("account.email"), value: email },
                        { label: translate("account.joinDate"), value: fmtDate(createdAt, "long") },
                        { label: translate("account.roleLabel"), value: roleLabel },
                        { label: translate("account.status"), value: status ?? translate("account.active") },
                      ].map(({ label, value }) => (
                        <div key={label} className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.05] bg-zinc-900/50 px-3.5 py-2.5">
                          <span className="flex-shrink-0 text-[11px] font-bold uppercase tracking-wider text-zinc-600">{label}</span>
                          <span className="truncate text-right text-sm font-semibold text-zinc-200">{value}</span>
                        </div>
                      ))}
                      <div className="flex items-center justify-between rounded-xl border border-white/[0.05] bg-zinc-900/50 px-3.5 py-2.5">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-600">{translate("account.verified")}</span>
                        {profile?.verified ? <VerifiedBadge /> : <span className="text-xs font-semibold text-zinc-600">{translate("account.notYet")}</span>}
                      </div>
                    </div>
                  </CardShell>
                </motion.div>
              )}
            </AnimatePresence>
          </section>
        </div>
      </div>
    </main>
  );
}
