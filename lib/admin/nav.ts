/**
 * lib/admin/nav.ts
 *
 * Single source of truth for the admin navigation hierarchy.
 * Imported by admin-shell.tsx AND CommandPalette.tsx — keep this
 * file free of React / client-only code.
 *
 * GROUP RULE: Every nav item must belong to exactly one group.
 * No top-level items are allowed outside this structure.
 */

import type { LucideIcon } from "lucide-react";
import {
  Award,
  Boxes,
  Frame,
  Headphones,
  Home,
  LayoutDashboard,
  MessageCircle,
  Package,
  ScrollText,
  Settings,
  ShieldCheck,
  ShoppingCart,
  Sparkles,
  TrendingUp,
  UserSearch,
  Users,
  Wallet,
} from "lucide-react";

// ─── Types ────────────────────────────────────────────────────────────────────

export type NavItem = {
  href: string;
  labelKey: string;
  /** English fallback used by CommandPalette without i18n context */
  label: string;
  icon: LucideIcon;
  /** Match only exact pathname (e.g. /admin root) */
  exact?: boolean;
  /** Hidden from moderators — requires admin or owner */
  adminOnly?: boolean;
  /** Hidden from everyone except the Owner role */
  ownerOnly?: boolean;
  /** Show an unread-count badge driven by live data */
  badge?: "chat";
};

export type NavGroup = {
  id: string;
  labelKey: string;
  /** English fallback */
  label: string;
  /** Tailwind color stem — must match GROUP_CLZ keys in admin-shell */
  color: "purple" | "fuchsia" | "blue" | "amber" | "violet" | "zinc";
  icon: LucideIcon;
  adminOnly?: boolean;
  ownerOnly?: boolean;
  items: NavItem[];
};

// ─── Navigation hierarchy ────────────────────────────────────────────────────
//
//  RULE: When adding a new module, attach it to an existing group.
//  Create a new group only when explicitly approved.
//
// ─────────────────────────────────────────────────────────────────────────────

export const NAV_GROUPS: readonly NavGroup[] = [
  // ── Dashboard ─────────────────────────────────────────────────────────────
  // Store-wide monitoring and statistics.
  {
    id: "dashboard",
    labelKey: "admin.group.dashboard",
    label: "Dashboard",
    color: "purple",
    icon: LayoutDashboard,
    items: [
      {
        href: "/admin",
        labelKey: "admin.nav.overview",
        label: "Overview",
        icon: Home,
        exact: true,
      },
      {
        href: "/admin/analytics",
        labelKey: "admin.nav.analytics",
        label: "Analytics",
        icon: TrendingUp,
        adminOnly: true,
      },
      {
        href: "/admin/logs",
        labelKey: "admin.nav.logs",
        label: "Activity Log",
        icon: ScrollText,
        adminOnly: true,
      },
    ],
  },

  // ── Commerce ──────────────────────────────────────────────────────────────
  // Everything related to selling.
  // Future: Coupons, Inventory, Promotions
  {
    id: "commerce",
    labelKey: "admin.group.commerce",
    label: "Commerce",
    color: "fuchsia",
    icon: ShoppingCart,
    items: [
      {
        href: "/admin/products",
        labelKey: "admin.nav.products",
        label: "Products",
        icon: Boxes,
      },
      {
        href: "/admin/orders",
        labelKey: "admin.nav.orders",
        label: "Orders",
        icon: Package,
      },
      {
        href: "/admin/payment-methods",
        labelKey: "admin.nav.paymentMethods",
        label: "Payment Methods",
        icon: Wallet,
        adminOnly: true,
      },
    ],
  },

  // ── Customers ─────────────────────────────────────────────────────────────
  // Everything related to customers.
  // Future: Reviews, Reputation, Referrals, Top Customers
  {
    id: "customers",
    labelKey: "admin.group.customers",
    label: "Customers",
    color: "blue",
    icon: Users,
    items: [
      {
        href: "/admin/users",
        labelKey: "admin.nav.users",
        label: "Users",
        icon: UserSearch,
        adminOnly: true,
      },
      {
        href: "/admin/customers",
        labelKey: "admin.nav.customers",
        label: "Customer CRM",
        icon: Users,
      },
    ],
  },

  // ── Support ───────────────────────────────────────────────────────────────
  // Customer support and communication.
  // Future: Live Chat, Knowledge Base, Notification Center
  {
    id: "support",
    labelKey: "admin.group.support",
    label: "Support",
    color: "amber",
    icon: Headphones,
    items: [
      {
        href: "/admin/chat",
        labelKey: "admin.nav.chat",
        label: "Order Chat",
        icon: MessageCircle,
        badge: "chat",
      },
      {
        href: "/admin/support",
        labelKey: "admin.nav.support",
        label: "Support Tickets",
        icon: Headphones,
      },
    ],
  },

  // ── Community ─────────────────────────────────────────────────────────────
  // Community and profile systems.
  // Future: Achievements, Events, Seasonal Rewards, Loyalty, VIP
  {
    id: "community",
    labelKey: "admin.group.community",
    label: "Community",
    color: "violet",
    icon: Sparkles,
    adminOnly: true,
    items: [
      {
        href: "/admin/frames",
        labelKey: "admin.nav.frames",
        label: "Frames",
        icon: Frame,
        adminOnly: true,
      },
      {
        href: "/admin/badges",
        labelKey: "admin.nav.badges",
        label: "Badges",
        icon: Award,
        adminOnly: true,
      },
    ],
  },

  // ── System ────────────────────────────────────────────────────────────────
  // Administration and security.
  // Future: Audit Tools, Security Center, API Keys
  {
    id: "system",
    labelKey: "admin.group.system",
    label: "System",
    color: "zinc",
    icon: ShieldCheck,
    adminOnly: true,
    items: [
      {
        href: "/admin/roles",
        labelKey: "admin.nav.roles",
        label: "Roles & Permissions",
        icon: ShieldCheck,
        ownerOnly: true,
      },
      {
        href: "/admin/settings",
        labelKey: "admin.nav.storeSettings",
        label: "Settings",
        icon: Settings,
        adminOnly: true,
      },
    ],
  },
] as const;

// ─── Helpers ─────────────────────────────────────────────────────────────────

export function isItemActive(pathname: string, item: NavItem): boolean {
  if (item.exact) return pathname === item.href;
  return pathname === item.href || pathname.startsWith(item.href + "/");
}

export function isGroupActive(pathname: string, group: NavGroup): boolean {
  return group.items.some((item) => isItemActive(pathname, item));
}

/** Returns only items visible to the given role */
export function filterGroupsByRole(
  groups: readonly NavGroup[],
  role: string | null,
  isLoading: boolean
): NavGroup[] {
  const isOwner        = role === "owner";
  const isAdminOrOwner = role === "admin" || role === "owner";

  return groups
    .filter((g) => {
      if (isLoading) return true;
      if (g.ownerOnly && !isOwner) return false;
      if (g.adminOnly && !isAdminOrOwner) return false;
      return true;
    })
    .map((g) => ({
      ...g,
      items: g.items.filter((item) => {
        if (isLoading) return true;
        if (item.ownerOnly && !isOwner) return false;
        if (item.adminOnly && !isAdminOrOwner) return false;
        return true;
      }),
    }))
    .filter((g) => g.items.length > 0);
}
