"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  ArrowLeft,
  CreditCard,
  Calendar,
  DollarSign,
  MessageCircle,
  Package,
  PackageCheck,
  Camera,
  Check,
  Settings,
  LoaderCircle,
  ShieldCheck,
  Truck,
  StickyNote,
  Phone,
  Receipt,
  ListChecks,
} from "lucide-react";
import CommandBar from "../../../../components/nav/CommandBar";
import OrderConversation from "../../../../components/chat/OrderConversation";
import { useAuth } from "../../../../components/auth/AuthProvider";
import { useLanguage } from "../../../../lib/i18n/LanguageProvider";

/* ─── Order data shape (mirrors /api/orders/[orderRef]) ─────────────────────── */
type OrderDetail = {
  orderRef: string;
  orderId: number | string | null;
  productName: string;
  productId: number | string | null;
  productImage: string | null;
  status: string;
  price: number | string | null;
  paymentMethod: string | null;
  paymentProofUrl: string | null;
  paymentAccount: { name?: string; value?: string; method?: string } | null;
  usdtAmount: number | null;
  usdtRate: number | null;
  usdtFeePct: number | null;
  customerName: string | null;
  customerPhone: string | null;
  handledByName: string | null;
  handledAt: string | null;
  createdAt: string | null;
};

/* ─── Status badge config ───────────────────────────────────────────────── */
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

/* ─── Order progress timeline (derived from status) ─────────────────────── */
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

/* ─── Section shell ─────────────────────────────────────────────────────── */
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

/* ══════════════════════════════════════════════════════════════
   ORDER DETAILS PAGE — order-first.
   Every order section renders ABOVE the conversation.
   The chat is the final section of the order, not the page.
══════════════════════════════════════════════════════════════ */
export default function OrderDetailsPage() {
  const { orderRef } = useParams<{ orderRef: string }>();
  const router = useRouter();
  const { accessToken, isLoading } = useAuth();
  const { language, translate } = useLanguage();
  const dir = language === "ar" ? "rtl" : "ltr";

  const [order, setOrder]               = useState<OrderDetail | null>(null);
  const [orderLoading, setOrderLoading] = useState(true);
  const [orderError, setOrderError]     = useState(false);

  /* ── Auth guard ── */
  useEffect(() => {
    if (!isLoading && !accessToken) router.replace("/login");
  }, [isLoading, accessToken, router]);

  /* ── Fetch order — keyed on the SAME orderRef the chat room uses ── */
  useEffect(() => {
    if (!accessToken || !orderRef) return;
    let cancelled = false;
    setOrderLoading(true);
    setOrderError(false);

    fetch(`/api/orders/${encodeURIComponent(orderRef)}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    })
      .then((r) => r.json())
      .then((j) => {
        if (cancelled) return;
        if (j.success && j.order) setOrder(j.order as OrderDetail);
        else setOrderError(true);
      })
      .catch(() => { if (!cancelled) setOrderError(true); })
      .finally(() => { if (!cancelled) setOrderLoading(false); });

    return () => { cancelled = true; };
  }, [accessToken, orderRef]);

  if (isLoading || !accessToken) return null;

  const sc          = statusCfg(order?.status ?? "");
  const statusLabel = order
    ? (ORDER_STATUS_KEYS[order.status] ? translate(ORDER_STATUS_KEYS[order.status]) : order.status)
    : "";
  const displayRef = String(orderRef).slice(0, 8).toUpperCase();
  const price      = fmtPrice(order?.price);
  const date       = fmtDate(order?.createdAt);
  const isCompleted = order?.status === "Completed";
  const paidTo = order?.paymentAccount
    ? (order.paymentAccount.name || order.paymentAccount.value || null)
    : null;

  return (
    <>
      <CommandBar />
      <main
        className="relative min-h-screen bg-zinc-950 px-4 pt-24 pb-10 text-white md:px-8"
        dir={dir}
      >
        <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
          <div className="absolute -top-40 -left-40 h-[500px] w-[500px] rounded-full bg-purple-700/[0.06] blur-[140px]" />
        </div>

        <div className="mx-auto max-w-3xl space-y-6">

          {/* ── 1 · ORDER HEADER ── */}
          <div className="flex items-center gap-3">
            <Link
              href="/account"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/[0.08] bg-white/[0.04] text-white/50 transition hover:border-purple-500/25 hover:text-white"
              aria-label={translate("account.backToStore")}
            >
              <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
            </Link>
            <div className="flex items-center gap-2">
              <Package className="h-4 w-4 text-purple-300" />
              <h1 className="text-sm font-black tracking-tight">
                {translate("account.orderDetails")}
                <span className="mx-2 text-white/20">·</span>
                <span className="font-mono text-purple-300">#{displayRef}</span>
              </h1>
            </div>
          </div>

          {orderLoading ? (
            /* Loading skeleton */
            <div className="space-y-4">
              <div className="h-28 animate-pulse rounded-2xl border border-white/[0.06] bg-zinc-900/60" />
              <div className="h-24 animate-pulse rounded-2xl border border-white/[0.06] bg-zinc-900/60" />
            </div>
          ) : orderError || !order ? (
            /* Not found */
            <div className="flex items-center gap-3 rounded-2xl border border-white/[0.07] bg-zinc-900/60 p-5 text-zinc-500">
              <ShieldCheck className="h-5 w-5 flex-shrink-0 text-zinc-700" />
              <p className="text-sm">{translate("account.orderNotFound")}</p>
            </div>
          ) : (
            <>
              {/* ── 2 · PRODUCT ── */}
              <Section icon={<Package className="h-3.5 w-3.5" />} title={translate("account.orderProduct")} delay={0.02}>
                <div className="flex items-start gap-4">
                  {order.productImage ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={order.productImage}
                      alt={order.productName}
                      className="h-16 w-16 flex-shrink-0 rounded-xl border border-white/[0.07] object-cover"
                    />
                  ) : (
                    <div className="grid h-16 w-16 flex-shrink-0 place-items-center rounded-xl bg-gradient-to-br from-purple-700/30 to-fuchsia-700/20 ring-1 ring-purple-500/15">
                      <Package className="h-7 w-7 text-purple-300" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="text-base font-black leading-tight text-white">{order.productName}</p>
                    <p className="mt-1 font-mono text-xs text-zinc-500">#{displayRef}</p>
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

              {/* ── 3 · ORDER STATUS + 4 · TIMELINE ── */}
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

              {/* ── 5 · PAYMENT INFORMATION ── */}
              <Section icon={<Receipt className="h-3.5 w-3.5" />} title={translate("account.paymentInformation")} delay={0.06}>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {order.paymentMethod && (
                    <Field icon={<CreditCard className="h-4 w-4" />} label={translate("checkout.paymentMethod")} value={order.paymentMethod} />
                  )}
                  {price && (
                    <Field icon={<DollarSign className="h-4 w-4" />} label={translate("account.amountLabel")} value={`${price} EGP`} />
                  )}
                  {paidTo && (
                    <Field icon={<ShieldCheck className="h-4 w-4" />} label={translate("account.paidToLabel")} value={paidTo} />
                  )}
                  {order.usdtAmount != null && (
                    <Field icon={<DollarSign className="h-4 w-4" />} label="USDT" value={`${order.usdtAmount}`} />
                  )}
                </div>
              </Section>

              {/* ── 6 · PAYMENT PROOF ── */}
              {order.paymentProofUrl && (
                <Section icon={<Camera className="h-3.5 w-3.5" />} title={translate("account.paymentProof")} delay={0.08}>
                  <a href={order.paymentProofUrl} target="_blank" rel="noopener noreferrer" className="block w-fit">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={order.paymentProofUrl}
                      alt={translate("account.paymentProof")}
                      className="max-h-64 rounded-xl border border-white/[0.08] object-contain transition hover:border-purple-500/30"
                    />
                  </a>
                </Section>
              )}

              {/* ── 7 · DELIVERY INFORMATION ── */}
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

              {/* ── 8 · ORDER NOTES ── */}
              <Section icon={<StickyNote className="h-3.5 w-3.5" />} title={translate("account.orderNotes")} delay={0.12}>
                {order.customerPhone ? (
                  <Field icon={<Phone className="h-4 w-4" />} label={translate("account.contactPhone")} value={order.customerPhone} />
                ) : (
                  <p className="text-sm text-zinc-500">{translate("account.noNotes")}</p>
                )}
              </Section>

              {/* ── 9 · ORDER CONVERSATION (final section) ── */}
              <motion.section
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3, delay: 0.14 }}
              >
                <div className="mb-3 flex items-center gap-2">
                  <div className="grid h-7 w-7 place-items-center rounded-lg border border-purple-500/20 bg-purple-500/10">
                    <MessageCircle className="h-3.5 w-3.5 text-purple-400" />
                  </div>
                  <p className="text-sm font-black text-white">{translate("account.orderConversation")}</p>
                  <p className="ms-1 text-xs text-zinc-600">{translate("account.orderConversationDesc")}</p>
                </div>

                <div
                  className="overflow-hidden rounded-2xl border border-white/[0.07] shadow-[0_20px_60px_rgba(0,0,0,0.45)]"
                  style={{ height: "min(560px, calc(100vh - 16rem))", minHeight: "420px" }}
                >
                  <OrderConversation orderRef={orderRef} />
                </div>
              </motion.section>
            </>
          )}
        </div>
      </main>
    </>
  );
}
