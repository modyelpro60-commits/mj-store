"use client";

/* ═══════════════════════════════════════════════════════════════════════════
   OrderDetailPanel — the shared, order-first presentation used BOTH by the
   customer order page (app/account/orders/[orderRef]) and the admin chat
   (ChatWorkspace). Rendering it in both guarantees the customer and the admin
   see the EXACT same order view: product card, status + timeline, payment,
   payment proof, delivery, and notes.

   variant:
     · "page"     → customer order page (proof opens in a new tab)
     · "embedded" → inside the admin conversation (proof opens via onViewImage)
═══════════════════════════════════════════════════════════════════════════ */

import { type ReactNode } from "react";
import { motion } from "framer-motion";
import {
  CreditCard, Calendar, DollarSign, Package, PackageCheck, Camera, Check,
  Settings, ShieldCheck, Truck, StickyNote, Phone, Receipt, ListChecks, ZoomIn,
} from "lucide-react";
import { useLanguage } from "../../lib/i18n/LanguageProvider";

/* ── Shared order shape (both customer + admin map into this) ── */
export type OrderView = {
  orderRef: string | null;
  productName: string | null;
  productImage: string | null;
  status: string;
  price: number | string | null;
  paymentMethod: string | null;
  paidTo: string | null;
  usdtAmount: number | null;
  paymentProofUrl: string | null;
  handledByName: string | null;
  handledAt: string | null;
  customerName: string | null;
  customerPhone: string | null;
  createdAt: string | null;
};

/* ── Status badge config ── */
const STATUS: Record<string, { dot: string; pill: string }> = {
  "Awaiting Payment": { dot: "bg-orange-400",            pill: "border-orange-500/30 bg-orange-500/10 text-orange-300" },
  Completed:          { dot: "bg-emerald-400",           pill: "border-emerald-500/30 bg-emerald-500/10 text-emerald-300" },
  Processing:         { dot: "bg-blue-400 animate-pulse", pill: "border-blue-500/30 bg-blue-500/10 text-blue-300" },
  Pending:            { dot: "bg-amber-400",             pill: "border-amber-500/30 bg-amber-500/10 text-amber-300" },
  Cancelled:          { dot: "bg-red-400",               pill: "border-red-500/30 bg-red-500/10 text-red-300" },
};

const ORDER_STATUS_KEYS: Record<string, string> = {
  "Awaiting Payment": "order.status.awaitingPayment",
  Completed:          "order.status.completed",
  Processing:         "order.status.processing",
  Pending:            "order.status.pending",
  Cancelled:          "order.status.cancelled",
};

function statusCfg(s: string) {
  return STATUS[s] ?? { dot: "bg-purple-400", pill: "border-purple-500/30 bg-purple-500/10 text-purple-300" };
}

function fmtPrice(v: number | string | null | undefined) {
  if (v == null) return null;
  const n = typeof v === "number" ? v : Number(String(v).replace(/[^\d.]/g, ""));
  return Number.isFinite(n) ? n.toLocaleString() : null;
}

function fmtDate(v: string | null | undefined) {
  if (!v) return null;
  const d = new Date(v);
  if (isNaN(d.getTime())) return null;
  return d.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "2-digit" });
}

/* ── Order progress timeline (derived from status) ── */
function OrderTimeline({ status }: { status: string }) {
  const steps = [
    { key: "created",    icon: Package },
    { key: "payment",    icon: Camera },
    { key: "confirmed",  icon: Check },
    { key: "processing", icon: Settings },
    { key: "delivered",  icon: PackageCheck },
  ];
  let active = 0;
  if (status === "Awaiting Payment" || status === "payment_rejected") active = 1;
  else if (status === "Pending") active = 2;
  else if (status === "Processing") active = 3;
  else if (status === "Completed") active = 4;
  const cancelled = status === "Cancelled";

  return (
    <div className="flex items-center justify-between gap-0 overflow-x-auto py-1">
      {steps.map((step, i) => {
        const done = !cancelled && i < active;
        const cur  = !cancelled && i === active;
        const Icon = step.icon;
        return (
          <div key={step.key} className="flex flex-1 items-center">
            <div
              className={`grid h-8 w-8 flex-shrink-0 place-items-center rounded-full border-2 transition
                ${done ? "border-emerald-500 bg-emerald-500/20 text-emerald-300" : ""}
                ${cur ? "border-purple-500 bg-purple-500/20 text-purple-300 shadow-[0_0_12px_rgba(168,85,247,0.35)]" : ""}
                ${!done && !cur && !cancelled ? "border-white/10 bg-white/[0.03] text-white/20" : ""}
                ${cancelled ? "border-red-500/30 bg-red-500/10 text-red-400/40" : ""}`}
            >
              {done ? <Check className="h-3.5 w-3.5 stroke-[3]" /> : <Icon className="h-3.5 w-3.5" />}
            </div>
            {i < steps.length - 1 && (
              <div className={`h-px flex-1 transition ${done ? "bg-emerald-500/50" : "bg-white/[0.07]"}`} />
            )}
          </div>
        );
      })}
    </div>
  );
}

/* ── Section shell ── */
function Section({
  icon, title, desc, children, delay = 0,
}: { icon: ReactNode; title: string; desc?: string; children: ReactNode; delay?: number }) {
  return (
    <motion.section
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, delay }}
    >
      <div className="mb-3 flex items-center gap-2">
        <div className="grid h-7 w-7 place-items-center rounded-lg border border-purple-500/20 bg-purple-500/10 text-purple-400">
          {icon}
        </div>
        <p className="text-sm font-black text-white">{title}</p>
        {desc && <p className="ms-1 text-xs text-zinc-600">{desc}</p>}
      </div>
      <div className="rounded-2xl border border-white/[0.07] bg-zinc-900/60 p-5">{children}</div>
    </motion.section>
  );
}

function Field({ icon, label, value }: { icon: ReactNode; label: string; value: string }) {
  return (
    <div className="flex items-center gap-2.5">
      <div className="text-zinc-500">{icon}</div>
      <div className="min-w-0">
        <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-600">{label}</p>
        <p className="truncate text-sm font-semibold text-zinc-200">{value}</p>
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════ */
export default function OrderDetailPanel({
  order,
  variant = "page",
  onViewImage,
}: {
  order: OrderView;
  variant?: "page" | "embedded";
  onViewImage?: (src: string) => void;
}) {
  const { translate } = useLanguage();

  const sc          = statusCfg(order.status);
  const statusLabel = ORDER_STATUS_KEYS[order.status] ? translate(ORDER_STATUS_KEYS[order.status]) : order.status;
  const displayRef  = order.orderRef ? String(order.orderRef).slice(0, 8).toUpperCase() : "";
  const price       = fmtPrice(order.price);
  const date        = fmtDate(order.createdAt);
  const isCompleted = order.status === "Completed";

  const wrapCls = variant === "embedded" ? "space-y-4" : "space-y-6";

  return (
    <div className={wrapCls}>
      {/* ── PRODUCT ── */}
      <Section icon={<Package className="h-3.5 w-3.5" />} title={translate("account.orderProduct")} delay={0.02}>
        <div className="flex items-start gap-4">
          {order.productImage ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={order.productImage}
              alt={order.productName ?? "Product"}
              className="h-16 w-16 flex-shrink-0 rounded-xl border border-white/[0.07] object-cover"
            />
          ) : (
            <div className="grid h-16 w-16 flex-shrink-0 place-items-center rounded-xl bg-gradient-to-br from-purple-700/30 to-fuchsia-700/20 ring-1 ring-purple-500/15">
              <Package className="h-7 w-7 text-purple-300" />
            </div>
          )}
          <div className="min-w-0 flex-1">
            <p className="text-base font-black leading-tight text-white">{order.productName ?? "—"}</p>
            {displayRef && <p className="mt-1 font-mono text-xs text-zinc-500">#{displayRef}</p>}
            {price && (
              <div className="mt-3 inline-flex items-center gap-1.5 rounded-xl border border-white/[0.06] bg-white/[0.03] px-3 py-1.5">
                <DollarSign className="h-3.5 w-3.5 flex-shrink-0 text-zinc-500" />
                <span className="text-sm font-black tabular-nums text-white">
                  {price}<span className="ms-0.5 text-[10px] font-bold text-zinc-600">EGP</span>
                </span>
              </div>
            )}
          </div>
        </div>
      </Section>

      {/* ── STATUS + TIMELINE ── */}
      <Section icon={<ListChecks className="h-3.5 w-3.5" />} title={translate("account.orderStatusLabel")} delay={0.04}>
        <div className="flex flex-wrap items-center gap-3">
          <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-bold ${sc.pill}`}>
            <span className={`h-1.5 w-1.5 rounded-full ${sc.dot.replace(" animate-pulse", "")}`} />
            {statusLabel}
          </span>
          {date && (
            <span className="inline-flex items-center gap-1.5 text-xs text-zinc-500">
              <Calendar className="h-3.5 w-3.5" />{date}
            </span>
          )}
        </div>
        <div className="mt-5 border-t border-white/[0.05] pt-4">
          <p className="mb-3 text-[10px] font-bold uppercase tracking-widest text-zinc-600">
            {translate("account.orderProgress")}
          </p>
          <OrderTimeline status={order.status} />
        </div>
      </Section>

      {/* ── PAYMENT INFORMATION ── */}
      <Section icon={<Receipt className="h-3.5 w-3.5" />} title={translate("account.paymentInformation")} delay={0.06}>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {order.paymentMethod && (
            <Field icon={<CreditCard className="h-4 w-4" />} label={translate("checkout.paymentMethod")} value={order.paymentMethod} />
          )}
          {price && (
            <Field icon={<DollarSign className="h-4 w-4" />} label={translate("account.amountLabel")} value={`${price} EGP`} />
          )}
          {order.paidTo && (
            <Field icon={<ShieldCheck className="h-4 w-4" />} label={translate("account.paidToLabel")} value={order.paidTo} />
          )}
          {order.usdtAmount != null && (
            <Field icon={<DollarSign className="h-4 w-4" />} label="USDT" value={`${order.usdtAmount}`} />
          )}
        </div>
      </Section>

      {/* ── PAYMENT PROOF ── */}
      {order.paymentProofUrl && (
        <Section icon={<Camera className="h-3.5 w-3.5" />} title={translate("account.paymentProof")} delay={0.08}>
          {onViewImage ? (
            <button
              onClick={() => onViewImage(order.paymentProofUrl!)}
              className="group relative block w-fit overflow-hidden rounded-xl border border-white/[0.08] transition hover:border-purple-500/30"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={order.paymentProofUrl}
                alt={translate("account.paymentProof")}
                className="max-h-64 object-contain"
              />
              <span className="absolute inset-0 grid place-items-center bg-black/0 text-white/0 transition group-hover:bg-black/40 group-hover:text-white/90">
                <ZoomIn className="h-6 w-6" />
              </span>
            </button>
          ) : (
            <a href={order.paymentProofUrl} target="_blank" rel="noopener noreferrer" className="block w-fit">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={order.paymentProofUrl}
                alt={translate("account.paymentProof")}
                className="max-h-64 rounded-xl border border-white/[0.08] object-contain transition hover:border-purple-500/30"
              />
            </a>
          )}
        </Section>
      )}

      {/* ── DELIVERY INFORMATION ── */}
      <Section icon={<Truck className="h-3.5 w-3.5" />} title={translate("account.deliveryInformation")} delay={0.1}>
        {isCompleted ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {order.handledByName && (
              <Field icon={<PackageCheck className="h-4 w-4" />} label={translate("account.deliveredBy")} value={order.handledByName} />
            )}
            {fmtDate(order.handledAt) && (
              <Field icon={<Calendar className="h-4 w-4" />} label={translate("account.deliveredAt")} value={fmtDate(order.handledAt)!} />
            )}
          </div>
        ) : (
          <p className="text-sm text-zinc-500">{translate("account.awaitingDelivery")}</p>
        )}
      </Section>

      {/* ── ORDER NOTES ── */}
      <Section icon={<StickyNote className="h-3.5 w-3.5" />} title={translate("account.orderNotes")} delay={0.12}>
        {order.customerPhone ? (
          <Field icon={<Phone className="h-4 w-4" />} label={translate("account.contactPhone")} value={order.customerPhone} />
        ) : (
          <p className="text-sm text-zinc-500">{translate("account.noNotes")}</p>
        )}
      </Section>
    </div>
  );
}
