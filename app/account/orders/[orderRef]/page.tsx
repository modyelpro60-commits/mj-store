"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { motion } from "framer-motion";
import { ArrowLeft, Package, MessageCircle, ShieldCheck } from "lucide-react";
import CommandBar from "../../../../components/nav/CommandBar";
import OrderConversation from "../../../../components/chat/OrderConversation";
import OrderDetailPanel from "../../../../components/orders/OrderDetailPanel";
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

  const displayRef = String(orderRef).slice(0, 8).toUpperCase();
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
              {/* ── 2-8 · ORDER SECTIONS (shared with the admin chat view) ── */}
              <OrderDetailPanel
                variant="page"
                order={{
                  orderRef:        order.orderRef,
                  productName:     order.productName,
                  productImage:    order.productImage,
                  status:          order.status,
                  price:           order.price,
                  paymentMethod:   order.paymentMethod,
                  paidTo,
                  usdtAmount:      order.usdtAmount,
                  paymentProofUrl: order.paymentProofUrl,
                  handledByName:   order.handledByName,
                  handledAt:       order.handledAt,
                  customerName:    order.customerName,
                  customerPhone:   order.customerPhone,
                  createdAt:       order.createdAt,
                }}
              />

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
