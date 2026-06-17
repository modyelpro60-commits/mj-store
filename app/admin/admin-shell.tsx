"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ChevronLeft,
  ChevronRight,
  Command,
  Home,
  LogOut,
  Menu,
  Search,
  ShieldCheck,
  X,
} from "lucide-react";
import { useAuth } from "../../components/auth/AuthProvider";
import { useChatUnread } from "../../components/chat/useChatUnread";
import { useLanguage } from "../../lib/i18n/LanguageProvider";
import { MJMark } from "../../components/brand/MJLogo";
import UserAvatar from "../../components/ui/UserAvatar";
import { CommandPalette } from "../../components/admin/CommandPalette";
import {
  NAV_GROUPS,
  filterGroupsByRole,
  isItemActive,
  isGroupActive,
  type NavGroup,
  type NavItem,
} from "../../lib/admin/nav";

// ─── Constants ────────────────────────────────────────────────────────────────

const LS_SIDEBAR = "mj-admin-sidebar-v2";
const LS_GROUPS  = "mj-admin-groups-v2";

// ─── Color tokens per group ───────────────────────────────────────────────────

const GROUP_CLZ: Record<string, {
  label:        string;   // group header text
  dot:          string;   // left-accent bar
  activeBg:     string;   // active item background
  activeBorder: string;   // active item border
  activeIcon:   string;   // active item icon color
  groupHover:   string;   // group header hover text
}> = {
  purple:  {
    label: "text-purple-400/70", dot: "bg-purple-400",
    activeBg: "bg-purple-500/15", activeBorder: "border-purple-400/30",
    activeIcon: "text-purple-200", groupHover: "hover:text-purple-400/80",
  },
  fuchsia: {
    label: "text-fuchsia-400/70", dot: "bg-fuchsia-400",
    activeBg: "bg-fuchsia-500/15", activeBorder: "border-fuchsia-400/30",
    activeIcon: "text-fuchsia-200", groupHover: "hover:text-fuchsia-400/80",
  },
  blue: {
    label: "text-blue-400/70", dot: "bg-blue-400",
    activeBg: "bg-blue-500/15", activeBorder: "border-blue-400/30",
    activeIcon: "text-blue-200", groupHover: "hover:text-blue-400/80",
  },
  amber: {
    label: "text-amber-400/70", dot: "bg-amber-400",
    activeBg: "bg-amber-500/15", activeBorder: "border-amber-400/30",
    activeIcon: "text-amber-200", groupHover: "hover:text-amber-400/80",
  },
  violet: {
    label: "text-violet-400/70", dot: "bg-violet-400",
    activeBg: "bg-violet-500/15", activeBorder: "border-violet-400/30",
    activeIcon: "text-violet-200", groupHover: "hover:text-violet-400/80",
  },
  zinc: {
    label: "text-zinc-500", dot: "bg-zinc-500",
    activeBg: "bg-zinc-700/35", activeBorder: "border-zinc-500/35",
    activeIcon: "text-zinc-300", groupHover: "hover:text-zinc-400",
  },
};

// ─── Single nav item ──────────────────────────────────────────────────────────

function NavItemRow({
  item,
  group,
  pathname,
  translate,
  chatUnread,
  collapsed,
  onNavigate,
}: {
  item: NavItem;
  group: NavGroup;
  pathname: string;
  translate: (k: string) => string;
  chatUnread: number;
  collapsed: boolean;
  onNavigate?: () => void;
}) {
  const active = isItemActive(pathname, item);
  const Icon   = item.icon;
  const clz    = GROUP_CLZ[group.color] ?? GROUP_CLZ.purple;

  return (
    <Link
      href={item.href}
      onClick={onNavigate}
      title={collapsed ? translate(item.labelKey) : undefined}
      className={[
        "group relative flex items-center rounded-xl border text-sm font-semibold transition-all duration-200",
        collapsed ? "justify-center p-2" : "gap-2.5 px-2.5 py-2",
        active
          ? `${clz.activeBg} ${clz.activeBorder} text-white`
          : "border-transparent text-zinc-500 hover:border-white/[0.07] hover:bg-white/[0.04] hover:text-zinc-200",
      ].join(" ")}
    >
      {/* Left accent bar (expanded only) */}
      {active && !collapsed && (
        <span className={`absolute left-0 top-1/2 h-4 w-0.5 -translate-y-1/2 rounded-r-full ${clz.dot}`} />
      )}

      {/* Icon */}
      <span className={[
        "relative flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-colors duration-200",
        active ? `${clz.activeBg} ${clz.activeIcon}` : "text-zinc-600 group-hover:text-zinc-300",
      ].join(" ")}>
        <Icon className="h-3.5 w-3.5" />

        {/* Chat unread dot (collapsed mode) */}
        {item.badge === "chat" && chatUnread > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-3 min-w-[12px] items-center justify-center rounded-full border border-zinc-950 bg-red-500 px-0.5 text-[7px] font-black text-white">
            {chatUnread > 9 ? "9+" : chatUnread}
          </span>
        )}
      </span>

      {/* Label + chat count (expanded only) */}
      {!collapsed && (
        <>
          <span className="flex-1 truncate">{translate(item.labelKey)}</span>
          {item.badge === "chat" && chatUnread > 0 && (
            <span className="shrink-0 rounded-full bg-red-500/15 px-1.5 py-0.5 text-[9px] font-black text-red-400">
              {chatUnread}
            </span>
          )}
        </>
      )}
    </Link>
  );
}

// ─── Group block ──────────────────────────────────────────────────────────────

function NavGroupBlock({
  group,
  pathname,
  translate,
  chatUnread,
  collapsed,
  expanded,
  onToggle,
  onNavigate,
}: {
  group: NavGroup;
  pathname: string;
  translate: (k: string) => string;
  chatUnread: number;
  collapsed: boolean;
  expanded: boolean;
  onToggle: () => void;
  onNavigate?: () => void;
}) {
  const clz       = GROUP_CLZ[group.color] ?? GROUP_CLZ.purple;
  const GroupIcon = group.icon;
  const groupHasActive = isGroupActive(pathname, group);

  /* ── Collapsed: just the item icons, grouped by a thin divider ── */
  if (collapsed) {
    return (
      <div className="space-y-0.5">
        {group.items.map((item) => (
          <NavItemRow
            key={item.href}
            item={item} group={group}
            pathname={pathname} translate={translate}
            chatUnread={chatUnread} collapsed
            onNavigate={onNavigate}
          />
        ))}
      </div>
    );
  }

  /* ── Expanded: group header + collapsible items ── */
  return (
    <div>
      {/* Group header */}
      <button
        type="button"
        onClick={onToggle}
        className={[
          "flex w-full items-center gap-2 rounded-xl px-2.5 py-1.5 transition-colors duration-150",
          groupHasActive ? clz.label : `text-zinc-700 ${clz.groupHover}`,
        ].join(" ")}
      >
        <GroupIcon className="h-3 w-3 shrink-0" />
        <span className="flex-1 text-left text-[9.5px] font-black uppercase tracking-[0.2em]">
          {translate(group.labelKey)}
        </span>
        <ChevronRight className={[
          "h-3 w-3 shrink-0 transition-transform duration-200",
          expanded ? "rotate-90" : "",
        ].join(" ")} />
      </button>

      {/* Items */}
      <AnimatePresence initial={false}>
        {expanded && (
          <motion.div
            key="items"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.18, ease: "easeInOut" }}
            className="overflow-hidden"
          >
            <div className="mt-0.5 space-y-0.5 pl-1.5">
              {group.items.map((item) => (
                <NavItemRow
                  key={item.href}
                  item={item} group={group}
                  pathname={pathname} translate={translate}
                  chatUnread={chatUnread} collapsed={false}
                  onNavigate={onNavigate}
                />
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// ─── Sidebar inner content (shared between desktop + mobile drawer) ───────────

interface SidebarContentProps {
  visibleGroups: NavGroup[];
  pathname: string;
  translate: (k: string) => string;
  chatUnread: number;
  collapsed: boolean;
  openGroups: Record<string, boolean>;
  onToggleGroup: (id: string) => void;
  onNavigate?: () => void;
  role: string | null;
  profile: { full_name?: string | null; email?: string | null; verified?: boolean | null } | null;
  onSignOut: () => void;
  isOwner: boolean;
}

function SidebarContent({
  visibleGroups, pathname, translate, chatUnread,
  collapsed, openGroups, onToggleGroup, onNavigate,
  role, profile, onSignOut, isOwner,
}: SidebarContentProps) {
  return (
    <>
      {/* ── Nav groups ── */}
      <nav className="flex-1 space-y-3 overflow-y-auto overflow-x-hidden py-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {visibleGroups.map((group, gi) => (
          <div key={group.id}>
            {/* Thin separator between groups in collapsed mode */}
            {collapsed && gi > 0 && (
              <div className="mx-auto mb-3 mt-0.5 h-px w-8 rounded-full bg-white/[0.06]" />
            )}
            <NavGroupBlock
              group={group}
              pathname={pathname}
              translate={translate}
              chatUnread={chatUnread}
              collapsed={collapsed}
              expanded={openGroups[group.id] ?? true}
              onToggle={() => onToggleGroup(group.id)}
              onNavigate={onNavigate}
            />
          </div>
        ))}
      </nav>

      {/* ── User card (expanded) ── */}
      {!collapsed && profile && (
        <div className="mt-3 shrink-0 rounded-[1.25rem] border border-white/[0.07] bg-white/[0.025] p-3">
          <div className="flex items-center gap-2.5">
            <UserAvatar role={role} verified={profile.verified ?? false} size="md" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-bold text-white">
                {profile.full_name ?? profile.email ?? "Admin"}
              </p>
              <p className="truncate text-[10px] text-zinc-700">{profile.email ?? ""}</p>
            </div>
          </div>

          <div className="mt-2.5 flex items-center justify-between gap-2">
            {isOwner ? (
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-gradient-to-r from-amber-500/20 to-amber-400/25 px-2.5 py-0.5 text-[9px] font-black uppercase tracking-wide text-amber-200">
                <ShieldCheck className="h-2.5 w-2.5" />
                Owner
              </span>
            ) : (
              <span className={`rounded-full border px-2.5 py-0.5 text-[9px] font-bold uppercase tracking-wide ${
                role === "admin"     ? "border-purple-400/25 bg-purple-500/15 text-purple-200" :
                role === "moderator" ? "border-blue-400/25 bg-blue-500/10 text-blue-200" :
                                      "border-emerald-400/25 bg-emerald-500/10 text-emerald-200"
              }`}>
                {role ?? "—"}
              </span>
            )}
            <button
              type="button"
              onClick={onSignOut}
              className="flex items-center gap-1.5 rounded-xl border border-transparent px-2 py-1 text-[10px] font-semibold text-zinc-600 transition-all hover:border-red-500/20 hover:bg-red-500/10 hover:text-red-300"
            >
              <LogOut className="h-3 w-3" />
              Logout
            </button>
          </div>
        </div>
      )}

      {/* ── User avatar only (collapsed) ── */}
      {collapsed && (
        <div className="mt-3 flex shrink-0 justify-center">
          <UserAvatar role={role} verified={profile?.verified ?? false} size="sm" />
        </div>
      )}
    </>
  );
}

// ─── Main shell ───────────────────────────────────────────────────────────────

export default function AdminShell({ children }: { children: ReactNode }) {
  const pathname  = usePathname();
  const { role, profile, isLoading, signOut, accessToken } = useAuth();
  const { translate } = useLanguage();
  const chatUnread    = useChatUnread(accessToken, !!accessToken);

  const isOwner        = role === "owner";
  const isAdminOrOwner = role === "admin" || role === "owner";

  // ── Sidebar collapse ────────────────────────────────────────────────────
  const [collapsed,  setCollapsed]  = useState(false);

  // ── Per-group expand / collapse ─────────────────────────────────────────
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() => {
    const defaults: Record<string, boolean> = {};
    NAV_GROUPS.forEach((g) => { defaults[g.id] = true; });
    return defaults;
  });

  // ── Mobile drawer ───────────────────────────────────────────────────────
  const [mobileOpen, setMobileOpen] = useState(false);

  // ── Command palette ─────────────────────────────────────────────────────
  const [cmdOpen, setCmdOpen] = useState(false);

  // ── Rehydrate from localStorage ─────────────────────────────────────────
  useEffect(() => {
    try {
      const c = localStorage.getItem(LS_SIDEBAR);
      if (c !== null) setCollapsed(c === "true");

      const g = localStorage.getItem(LS_GROUPS);
      if (g) setOpenGroups(JSON.parse(g) as Record<string, boolean>);
    } catch { /* ignore SSR / private-mode */ }
  }, []);

  // ── Auto-expand active group when navigating ─────────────────────────────
  useEffect(() => {
    const active = NAV_GROUPS.find((g) => isGroupActive(pathname, g));
    if (!active) return;
    setOpenGroups((prev) => {
      if (prev[active.id]) return prev;
      const next = { ...prev, [active.id]: true };
      try { localStorage.setItem(LS_GROUPS, JSON.stringify(next)); } catch { }
      return next;
    });
  }, [pathname]);

  // ── Close mobile drawer on route change ─────────────────────────────────
  useEffect(() => { setMobileOpen(false); }, [pathname]);

  // ── CTRL+K / CMD+K ──────────────────────────────────────────────────────
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key === "k") {
        e.preventDefault();
        setCmdOpen((v) => !v);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // ── Handlers ────────────────────────────────────────────────────────────
  function toggleSidebar() {
    setCollapsed((v) => {
      const next = !v;
      try { localStorage.setItem(LS_SIDEBAR, String(next)); } catch { }
      return next;
    });
  }

  function toggleGroup(id: string) {
    setOpenGroups((prev) => {
      const next = { ...prev, [id]: !prev[id] };
      try { localStorage.setItem(LS_GROUPS, JSON.stringify(next)); } catch { }
      return next;
    });
  }

  // ── Role-filtered groups ─────────────────────────────────────────────────
  const visibleGroups = filterGroupsByRole(NAV_GROUPS, role ?? null, isLoading);

  // ── Breadcrumb ───────────────────────────────────────────────────────────
  const breadcrumb = (() => {
    for (const group of visibleGroups) {
      for (const item of group.items) {
        if (isItemActive(pathname, item)) {
          const isSub =
            !item.exact &&
            pathname !== item.href &&
            pathname.startsWith(item.href + "/");
          return {
            group: translate(group.labelKey),
            page:  translate(item.labelKey),
            sub:   isSub ? "Detail" : null,
          };
        }
      }
    }
    return { group: translate("admin.group.dashboard"), page: translate("admin.nav.overview"), sub: null };
  })();

  // ── Common props for sidebar content ─────────────────────────────────────
  const contentProps: SidebarContentProps = {
    visibleGroups,
    pathname,
    translate,
    chatUnread,
    openGroups,
    onToggleGroup: toggleGroup,
    role: role ?? null,
    profile: profile ?? null,
    onSignOut: () => { void signOut(); },
    isOwner,
    collapsed: false,
  };

  // ─────────────────────────────────────────────────────────────────────────

  return (
    <div className="relative min-h-screen bg-[#050507] text-white">

      {/* ── Ambient background ── */}
      <div className="pointer-events-none fixed inset-0 -z-10">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_left,rgba(168,85,247,0.14),transparent_35%),radial-gradient(circle_at_bottom_right,rgba(124,58,237,0.10),transparent_30%)]" />
        <div className="absolute inset-0 opacity-[0.07] [background-image:linear-gradient(rgba(168,85,247,0.25)_1px,transparent_1px),linear-gradient(90deg,rgba(168,85,247,0.25)_1px,transparent_1px)] [background-size:72px_72px]" />
        <div className="absolute left-[-10%] top-[-15%] h-[32rem] w-[32rem] rounded-full bg-purple-700/12 blur-[160px]" />
        <div className="absolute right-[-12%] top-[18%] h-[26rem] w-[26rem] rounded-full bg-fuchsia-500/7 blur-[140px]" />
        <div className="absolute bottom-[-18%] left-[20%] h-[28rem] w-[28rem] rounded-full bg-violet-500/7 blur-[160px]" />
      </div>

      {/* ════════════════════════════════════════════════════════════════════
          MOBILE: fixed top bar
      ════════════════════════════════════════════════════════════════════ */}
      <header className="fixed left-0 right-0 top-0 z-40 flex h-13 items-center gap-3 border-b border-white/[0.06] bg-[#050507]/92 px-4 backdrop-blur-xl lg:hidden">
        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          aria-label="Open navigation"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-white/[0.08] bg-white/[0.04] text-zinc-400 transition hover:border-purple-500/25 hover:text-zinc-200"
        >
          <Menu className="h-4 w-4" />
        </button>

        {/* Mobile breadcrumb */}
        <p className="min-w-0 flex-1 truncate text-xs font-bold text-white">
          <span className="text-zinc-600">{breadcrumb.group}</span>
          <span className="mx-1.5 text-zinc-800">/</span>
          <span className="text-zinc-300">{breadcrumb.page}</span>
          {breadcrumb.sub && (
            <>
              <span className="mx-1.5 text-zinc-800">/</span>
              <span className="text-zinc-500">{breadcrumb.sub}</span>
            </>
          )}
        </p>

        <Link
          href="/"
          aria-label="Back to home"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-white/[0.08] bg-white/[0.04] text-zinc-400 transition hover:border-purple-500/25 hover:text-zinc-200"
        >
          <Home className="h-3.5 w-3.5" />
        </Link>

        <button
          type="button"
          onClick={() => setCmdOpen(true)}
          aria-label="Command palette"
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-white/[0.08] bg-white/[0.04] text-zinc-500 transition hover:border-purple-500/25 hover:text-zinc-300"
        >
          <Search className="h-3.5 w-3.5" />
        </button>
      </header>

      {/* ════════════════════════════════════════════════════════════════════
          MOBILE: slide-in drawer
      ════════════════════════════════════════════════════════════════════ */}
      <AnimatePresence>
        {mobileOpen && (
          <>
            {/* Backdrop */}
            <motion.div
              key="backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm lg:hidden"
              onClick={() => setMobileOpen(false)}
            />

            {/* Drawer */}
            <motion.aside
              key="drawer"
              initial={{ x: "-100%" }}
              animate={{ x: 0 }}
              exit={{ x: "-100%" }}
              transition={{ type: "spring", damping: 26, stiffness: 280 }}
              className="fixed left-0 top-0 z-50 flex h-full w-[268px] flex-col border-r border-white/[0.08] bg-zinc-950/98 px-3 py-4 lg:hidden"
            >
              {/* Drawer header */}
              <div className="mb-4 flex shrink-0 items-center justify-between px-1">
                <div className="flex items-center gap-3">
                  <MJMark size={36} glow />
                  <div>
                    <p className="text-[9px] uppercase tracking-[0.3em] text-purple-300/50">MJ Store</p>
                    <p className="text-sm font-black">{translate("admin.title")}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileOpen(false)}
                  className="flex h-7 w-7 items-center justify-center rounded-xl border border-white/[0.08] bg-white/[0.04] text-zinc-500"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              <SidebarContent
                {...contentProps}
                collapsed={false}
                onNavigate={() => setMobileOpen(false)}
              />
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      {/* ════════════════════════════════════════════════════════════════════
          DESKTOP: full layout
      ════════════════════════════════════════════════════════════════════ */}
      <div className="mx-auto flex min-h-screen w-full max-w-[1760px] gap-4 px-3 py-3 lg:px-5 lg:py-4">

        {/* ── Desktop sidebar ── */}
        <aside
          className={[
            "hidden lg:flex lg:flex-col lg:shrink-0 rounded-[1.75rem] border border-white/[0.08]",
            "bg-zinc-950/85 shadow-[0_0_0_1px_rgba(168,85,247,0.04)_inset,0_28px_64px_rgba(0,0,0,0.55)]",
            "backdrop-blur-xl transition-[width] duration-300 ease-in-out",
            "lg:sticky lg:top-4 lg:h-[calc(100vh-2rem)]",
            "px-2.5 py-3",
            collapsed ? "lg:w-[72px]" : "lg:w-[256px]",
          ].join(" ")}
        >
          {/* Logo + collapse toggle */}
          <div className={[
            "mb-4 flex shrink-0 items-center",
            collapsed ? "justify-center" : "justify-between gap-2 px-1",
          ].join(" ")}>
            {collapsed ? (
              <MJMark size={32} glow />
            ) : (
              <div className="flex items-center gap-2.5 px-1">
                <MJMark size={34} glow />
                <div>
                  <p className="text-[9px] uppercase tracking-[0.3em] text-purple-300/50">MJ Store</p>
                  <p className="text-sm font-black leading-tight">{translate("admin.title")}</p>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={toggleSidebar}
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl border border-white/[0.08] bg-white/[0.03] text-zinc-600 transition-all hover:border-purple-500/20 hover:text-zinc-300"
            >
              {collapsed
                ? <ChevronRight className="h-3.5 w-3.5" />
                : <ChevronLeft  className="h-3.5 w-3.5" />
              }
            </button>
          </div>

          <SidebarContent {...contentProps} collapsed={collapsed} />
        </aside>

        {/* ── Content column ── */}
        <div className="flex min-w-0 flex-1 flex-col gap-3 pt-14 lg:pt-0">

          {/* ── Desktop header (breadcrumb + CTRL+K) ── */}
          <header className="hidden lg:flex items-center justify-between gap-4 rounded-[1.5rem] border border-white/[0.07] bg-zinc-950/80 px-5 py-3 backdrop-blur-xl">

            {/* Breadcrumb */}
            <nav aria-label="breadcrumb" className="flex min-w-0 items-center gap-2 text-sm">
              <span className="shrink-0 font-semibold text-zinc-700">MJ Store</span>
              <ChevronRight className="h-3.5 w-3.5 shrink-0 text-zinc-800" />
              <span className="shrink-0 font-semibold text-zinc-500">{breadcrumb.group}</span>
              <ChevronRight className="h-3.5 w-3.5 shrink-0 text-zinc-800" />
              <span className="truncate font-bold text-white">{breadcrumb.page}</span>
              {breadcrumb.sub && (
                <>
                  <ChevronRight className="h-3.5 w-3.5 shrink-0 text-zinc-800" />
                  <span className="truncate font-semibold text-zinc-400">{breadcrumb.sub}</span>
                </>
              )}
            </nav>

            {/* Right: back to home + CTRL+K */}
            <div className="flex shrink-0 items-center gap-2">
              <Link
                href="/"
                className="flex items-center gap-2 rounded-xl border border-white/[0.08] bg-white/[0.03] px-3.5 py-2 text-xs font-semibold text-zinc-400 transition-all hover:border-purple-500/25 hover:bg-purple-500/[0.06] hover:text-zinc-200"
              >
                <Home className="h-3.5 w-3.5" />
                <span className="hidden sm:block">Home</span>
              </Link>

              {/* CTRL+K trigger */}
              <button
                type="button"
                onClick={() => setCmdOpen(true)}
                className="flex items-center gap-2.5 rounded-xl border border-white/[0.08] bg-white/[0.03] px-3.5 py-2 text-xs text-zinc-500 transition-all hover:border-purple-500/20 hover:bg-purple-500/[0.04] hover:text-zinc-300"
              >
                <Search className="h-3.5 w-3.5" />
                <span className="hidden sm:block text-zinc-600">Search pages…</span>
                <div className="flex items-center gap-0.5">
                  <kbd className="rounded border border-white/10 bg-white/[0.05] px-1.5 py-0.5 text-[10px] font-bold leading-none text-zinc-700">
                    <Command className="inline h-2.5 w-2.5" />
                  </kbd>
                  <kbd className="rounded border border-white/10 bg-white/[0.05] px-1.5 py-0.5 text-[10px] font-bold leading-none text-zinc-700">
                    K
                  </kbd>
                </div>
              </button>
            </div>
          </header>

          {/* ── Page content ── */}
          <AnimatePresence mode="wait">
            <motion.main
              key={pathname}
              initial={{ opacity: 0, y: 14, filter: "blur(6px)" }}
              animate={{ opacity: 1, y: 0,  filter: "blur(0px)"  }}
              exit={{    opacity: 0, y: -10, filter: "blur(4px)"  }}
              transition={{ duration: 0.22, ease: "easeOut" }}
              className="min-w-0 flex-1"
            >
              {children}
            </motion.main>
          </AnimatePresence>

        </div>
      </div>

      {/* ════════════════════════════════════════════════════════════════════
          Command Palette
      ════════════════════════════════════════════════════════════════════ */}
      <CommandPalette open={cmdOpen} onClose={() => setCmdOpen(false)} />
    </div>
  );
}
