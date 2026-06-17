/* ════════════════════════════════════════════════════════════════════════════
 *  Dynamic Payment Method types
 *  Shared between server (API routes) and client (checkout + admin UI).
 *  Dependency-free so it is safe to import anywhere.
 * ════════════════════════════════════════════════════════════════════════════ */

export type PaymentMethodType = "manual" | "gateway";

/* ── Rich instruction blocks (V2 — Phase 4) ── */
export type InstructionBlockType =
  | "text" | "warning" | "success" | "info" | "qr" | "image" | "video" | "link";

export const INSTRUCTION_BLOCK_TYPES: InstructionBlockType[] = [
  "text", "warning", "success", "info", "qr", "image", "video", "link",
];

export interface InstructionBlock {
  type: InstructionBlockType;
  content: string;       // text body, or URL for qr/image/video/link
  label?: string;        // optional caption (used by link/image)
}

const VALID_BLOCK_TYPES = new Set<string>(INSTRUCTION_BLOCK_TYPES);

/** Parse + sanitize a raw value into a typed InstructionBlock[] (defensive). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function normalizeInstructionBlocks(raw: any): InstructionBlock[] {
  let arr: unknown = raw;
  if (typeof raw === "string") {
    try { arr = JSON.parse(raw); } catch { return []; }
  }
  if (!Array.isArray(arr)) return [];
  const out: InstructionBlock[] = [];
  for (const b of arr) {
    if (!b || typeof b !== "object") continue;
    const type = (b as { type?: unknown }).type;
    const content = (b as { content?: unknown }).content;
    if (typeof type !== "string" || !VALID_BLOCK_TYPES.has(type)) continue;
    if (typeof content !== "string") continue;
    const label = (b as { label?: unknown }).label;
    out.push({
      type: type as InstructionBlockType,
      content,
      ...(typeof label === "string" && label ? { label } : {}),
    });
  }
  return out.slice(0, 40);
}

/* ── Multi-wallet rotation (V2 — Phase 2) ── */
export type RotationMode = "manual" | "round_robin" | "random" | "least_used";

export const ROTATION_MODES: RotationMode[] = ["manual", "round_robin", "random", "least_used"];

export interface PaymentMethodAccount {
  id: string;
  method_id: string;
  label: string;
  account_value: string;
  qr_image_url: string | null;
  is_active: boolean;
  sort_order: number;
  orders_count: number;
  total_received: number;
  last_used_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface PaymentMethodAccountInput {
  label?: string;
  account_value?: string;
  qr_image_url?: string | null;
  is_active?: boolean;
  sort_order?: number;
}

/* ── Category (V2 — Category → Method hierarchy) ── */
export interface PaymentCategory {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  icon: string;          // emoji | lucide icon name | image URL
  color: string;
  sort_order: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface PaymentCategoryInput {
  name?: string;
  slug?: string;
  description?: string | null;
  icon?: string;
  color?: string;
  sort_order?: number;
  is_active?: boolean;
}

export interface PaymentMethod {
  id: string;
  category_id: string | null;
  name: string;
  slug: string;
  description: string | null;
  type: PaymentMethodType;
  icon_url: string | null;
  qr_image_url: string | null;
  theme_color: string;
  account_label: string | null;
  account_value: string | null;
  instructions: string[];
  instruction_blocks: InstructionBlock[];
  requires_receipt: boolean;
  is_active: boolean;
  is_featured: boolean;
  sort_order: number;
  usage_count: number;
  last_success_at: string | null;
  rotation_mode: RotationMode;
  active_account_id: string | null;
  /**
   * USDT pricing — owned by the canonical method (Phase 2 canonicalization).
   * Only meaningful on the USDT method; null when unset (falls back to
   * store_settings during the transition).
   */
  usdt_rate_egp: number | null;
  usdt_fee_pct: number | null;
  created_at: string;
  updated_at: string;
}

/** Shape accepted when creating / updating a method (admin). */
export interface PaymentMethodInput {
  category_id?: string | null;
  name?: string;
  slug?: string;
  description?: string | null;
  type?: PaymentMethodType;
  icon_url?: string | null;
  qr_image_url?: string | null;
  theme_color?: string;
  account_label?: string | null;
  account_value?: string | null;
  instructions?: string[];
  instruction_blocks?: InstructionBlock[];
  requires_receipt?: boolean;
  is_active?: boolean;
  is_featured?: boolean;
  sort_order?: number;
  rotation_mode?: RotationMode;
  active_account_id?: string | null;
  usdt_rate_egp?: number | null;
  usdt_fee_pct?: number | null;
}

/** Build a URL-safe slug from a human name. */
export function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

/** Normalize a raw DB row into a typed PaymentMethod (defensive parsing). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function normalizePaymentMethod(row: any): PaymentMethod {
  let instructions: string[] = [];
  const raw = row?.instructions;
  if (Array.isArray(raw)) {
    instructions = raw.filter((s: unknown) => typeof s === "string");
  } else if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) instructions = parsed.filter((s: unknown) => typeof s === "string");
    } catch {
      /* ignore malformed */
    }
  }

  return {
    id: String(row.id),
    category_id: row.category_id ?? null,
    name: String(row.name ?? ""),
    slug: String(row.slug ?? ""),
    description: row.description ?? null,
    type: row.type === "gateway" ? "gateway" : "manual",
    icon_url: row.icon_url ?? null,
    qr_image_url: row.qr_image_url ?? null,
    theme_color: row.theme_color ?? "#a855f7",
    account_label: row.account_label ?? null,
    account_value: row.account_value ?? null,
    instructions,
    instruction_blocks: normalizeInstructionBlocks(row.instruction_blocks),
    requires_receipt: row.requires_receipt !== false,
    is_active: row.is_active !== false,
    is_featured: row.is_featured === true,
    sort_order: Number(row.sort_order ?? 0),
    usage_count: Number(row.usage_count ?? 0),
    last_success_at: row.last_success_at ?? null,
    rotation_mode: (ROTATION_MODES as string[]).includes(row.rotation_mode) ? (row.rotation_mode as RotationMode) : "manual",
    active_account_id: row.active_account_id ?? null,
    usdt_rate_egp: row.usdt_rate_egp != null && row.usdt_rate_egp !== "" ? Number(row.usdt_rate_egp) : null,
    usdt_fee_pct:  row.usdt_fee_pct  != null && row.usdt_fee_pct  !== "" ? Number(row.usdt_fee_pct)  : null,
    created_at: row.created_at ?? "",
    updated_at: row.updated_at ?? "",
  };
}

/** Normalize a raw DB row into a typed PaymentMethodAccount. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function normalizePaymentMethodAccount(row: any): PaymentMethodAccount {
  return {
    id: String(row.id),
    method_id: String(row.method_id),
    label: String(row.label ?? "Account"),
    account_value: String(row.account_value ?? ""),
    qr_image_url: row.qr_image_url ?? null,
    is_active: row.is_active !== false,
    sort_order: Number(row.sort_order ?? 0),
    orders_count: Number(row.orders_count ?? 0),
    total_received: Number(row.total_received ?? 0),
    last_used_at: row.last_used_at ?? null,
    created_at: row.created_at ?? "",
    updated_at: row.updated_at ?? "",
  };
}

/**
 * Pick one account for an order according to the method's rotation mode.
 * Returns null when there are no active accounts (caller falls back to the
 * method's own account_value for backward compatibility).
 */
export function pickRotationAccount(
  accounts: PaymentMethodAccount[],
  mode: RotationMode,
  activeAccountId: string | null
): PaymentMethodAccount | null {
  const active = accounts.filter((a) => a.is_active);
  if (active.length === 0) return null;
  if (active.length === 1) return active[0];

  switch (mode) {
    case "random":
      return active[Math.floor(Math.random() * active.length)];
    case "round_robin": {
      // Oldest last_used_at first (never-used = oldest).
      return [...active].sort((a, b) => {
        const at = a.last_used_at ? Date.parse(a.last_used_at) : 0;
        const bt = b.last_used_at ? Date.parse(b.last_used_at) : 0;
        if (at !== bt) return at - bt;
        return a.sort_order - b.sort_order;
      })[0];
    }
    case "least_used": {
      return [...active].sort((a, b) => {
        if (a.orders_count !== b.orders_count) return a.orders_count - b.orders_count;
        return a.sort_order - b.sort_order;
      })[0];
    }
    case "manual":
    default: {
      const chosen = activeAccountId ? active.find((a) => a.id === activeAccountId) : null;
      if (chosen) return chosen;
      return [...active].sort((a, b) => a.sort_order - b.sort_order)[0];
    }
  }
}

/** Normalize a raw DB row into a typed PaymentCategory. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function normalizePaymentCategory(row: any): PaymentCategory {
  return {
    id: String(row.id),
    name: String(row.name ?? ""),
    slug: String(row.slug ?? ""),
    description: row.description ?? null,
    icon: row.icon ?? "💳",
    color: row.color ?? "#a855f7",
    sort_order: Number(row.sort_order ?? 0),
    is_active: row.is_active !== false,
    created_at: row.created_at ?? "",
    updated_at: row.updated_at ?? "",
  };
}

/**
 * Smart sort (V2):
 *   1. Featured
 *   2. Most used (usage_count)
 *   3. Recently successful (last_success_at)
 *   4. Manual sort_order
 *   5. Name
 */
export function comparePaymentMethods(a: PaymentMethod, b: PaymentMethod): number {
  if (a.is_featured !== b.is_featured) return a.is_featured ? -1 : 1;
  if (a.usage_count !== b.usage_count) return b.usage_count - a.usage_count;
  const at = a.last_success_at ? Date.parse(a.last_success_at) : 0;
  const bt = b.last_success_at ? Date.parse(b.last_success_at) : 0;
  if (at !== bt) return bt - at;
  if (a.sort_order !== b.sort_order) return a.sort_order - b.sort_order;
  return a.name.localeCompare(b.name);
}

/** Sort categories by active, then sort_order, then name. */
export function comparePaymentCategories(a: PaymentCategory, b: PaymentCategory): number {
  if (a.sort_order !== b.sort_order) return a.sort_order - b.sort_order;
  return a.name.localeCompare(b.name);
}

/** Build a loyalty type alias kept here to avoid an extra import in callers. */
export type CustomerLevel = "bronze" | "silver" | "gold" | "platinum" | "diamond";
