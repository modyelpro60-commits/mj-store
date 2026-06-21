"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { toast } from "sonner";
import {
  AlertTriangle,
  Check,
  CheckCircle,
  ChevronLeft,
  Copy,
  CreditCard,
  ExternalLink,
  Info,
  Loader2,
  PlayCircle,
  Receipt,
  RefreshCw,
  Star,
  Trash2,
  Upload,
  X,
  XCircle,
} from "lucide-react";
import { useLanguage } from "../../lib/i18n/LanguageProvider";
import type { PaymentMethod, PaymentCategory, InstructionBlock } from "../../app/lib/payment/methods";
import QrCanvas from "./QrCode";

/* ── Types ─────────────────────────────────────────────────── */
type Step = "category" | "method" | "pay" | "upload" | "success";

/* Synthetic bucket for methods that have no category (backward-compat). */
const OTHER_CATEGORY_ID = "__other__";

/* ── Helpers ────────────────────────────────────────────────── */
function egp(n: number) {
  return `${n.toLocaleString("en")} EGP`;
}
function isUsdt(method: PaymentMethod | null): boolean {
  if (!method) return false;
  return method.slug.toLowerCase().includes("usdt");
}
function isImageIcon(v: string): boolean {
  return /^https?:\/\//.test(v);
}

/* ═══════════════════════════════════════════════════════════════
   PaymentModal — V2 (Category → Method → Pay → Receipt)
   - Loads categories + methods from the DB (fully dynamic)
   - Smart-sorted methods, featured-first, grouped under categories
═══════════════════════════════════════════════════════════════ */
export default function PaymentModal({
  open,
  onClose,
  accessToken,
  subtotal,
  onPaid,
}: {
  open: boolean;
  onClose: () => void;
  accessToken: string | null;
  subtotal: number;
  onPaid?: () => void;
}) {
  const router = useRouter();
  const { translate, language } = useLanguage();
  const dir = language === "ar" ? "rtl" : "ltr";

  /* ── Wizard ── */
  const [step, setStep] = useState<Step>("category");
  const [selectedCategory, setSelectedCategory] = useState<PaymentCategory | null>(null);
  const [selected, setSelected] = useState<PaymentMethod | null>(null);

  /* ── Data ── */
  const [methods, setMethods] = useState<PaymentMethod[]>([]);
  const [categories, setCategories] = useState<PaymentCategory[]>([]);
  const [dataLoading, setDataLoading] = useState(true);
  const [dataError, setDataError] = useState(false);

  /* ── USDT rate (only used for usdt-type methods) ── */
  const [usdtRate, setUsdtRate] = useState(50);
  const [usdtFeePct, setUsdtFeePct] = useState(3);

  /* ── Copy / QR ── */
  const [copied, setCopied] = useState(false);
  const [qrImgError, setQrImgError] = useState(false);

  /* ── Resolved wallet account for the selected method (rotation) ── */
  type DisplayAccount = { id: string | null; label: string | null; account_value: string | null; qr_image_url: string | null };
  const [selectedAccount, setSelectedAccount] = useState<DisplayAccount | null>(null);
  const [accountLoading, setAccountLoading] = useState(false);

  /* ── Proof upload ── */
  const fileRef = useRef<HTMLInputElement>(null);
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [proofPreview, setProofPreview] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  /* ── Submission ── */
  const [uploading, setUploading] = useState(false);
  const [placing, setPlacing] = useState(false);
  const [placedRoomId, setPlacedRoomId] = useState<string | null>(null);
  const [placedOrderRef, setPlacedOrderRef] = useState<string | null>(null);

  /* ── Derived ── */
  // USDT pricing is owned by the canonical payment method (Phase 2). Fall back
  // to the store_settings values (usdtRate/usdtFeePct) until the method row is
  // backfilled — keeps pricing identical during the transition.
  const effUsdtRate =
    isUsdt(selected) && selected?.usdt_rate_egp != null && selected.usdt_rate_egp > 0
      ? selected.usdt_rate_egp : usdtRate;
  const effUsdtFeePct =
    isUsdt(selected) && selected?.usdt_fee_pct != null
      ? selected.usdt_fee_pct : usdtFeePct;

  const usdtAmount = useMemo(() => {
    if (!isUsdt(selected) || effUsdtRate <= 0) return 0;
    return Math.ceil((subtotal / effUsdtRate) * (1 + effUsdtFeePct / 100) * 100) / 100;
  }, [selected, effUsdtRate, effUsdtFeePct, subtotal]);

  // The account shown on the pay screen (rotated pick, or the method's own value).
  const payAccount: DisplayAccount | null = useMemo(() => {
    if (selectedAccount) return selectedAccount;
    if (selected) return { id: null, label: selected.account_label, account_value: selected.account_value, qr_image_url: selected.qr_image_url };
    return null;
  }, [selectedAccount, selected]);

  // Categories that actually have at least one active method (+ "Other" bucket).
  const visibleCategories = useMemo(() => {
    const withMethods = new Set(methods.map((m) => m.category_id ?? OTHER_CATEGORY_ID));
    const list: PaymentCategory[] = categories.filter((c) => withMethods.has(c.id));
    if (withMethods.has(OTHER_CATEGORY_ID)) {
      list.push({
        id: OTHER_CATEGORY_ID,
        name: translate("payment.category.other"),
        slug: "other",
        description: null,
        icon: "💳",
        color: "#6b7280",
        sort_order: 9999,
        is_active: true,
        created_at: "",
        updated_at: "",
      });
    }
    return list;
  }, [categories, methods, translate]);

  const methodsForCategory = useMemo(() => {
    if (!selectedCategory) return [];
    return methods.filter(
      (m) => (m.category_id ?? OTHER_CATEGORY_ID) === selectedCategory.id
    );
  }, [methods, selectedCategory]);

  /* ── Fetch categories + methods + rate when opened ── */
  useEffect(() => {
    if (!open || !accessToken) return;
    let cancelled = false;

    // dataLoading starts true (and is reset on close) — no sync setState in effect.
    (async () => {
      try {
        const [catRes, mRes] = await Promise.all([
          fetch("/api/payment-categories", { headers: { Authorization: `Bearer ${accessToken}` } }),
          fetch("/api/payment-methods", { headers: { Authorization: `Bearer ${accessToken}` } }),
        ]);
        const catJson = await catRes.json();
        const mJson = await mRes.json();
        if (!cancelled) {
          if (mJson.success && Array.isArray(mJson.data)) {
            setMethods(mJson.data);
            setCategories(catJson.success && Array.isArray(catJson.data) ? catJson.data : []);
            setDataError(false);
          } else {
            setDataError(true);
          }
        }
      } catch {
        if (!cancelled) setDataError(true);
      } finally {
        if (!cancelled) setDataLoading(false);
      }
    })();

    fetch("/api/settings")
      .then((r) => r.json())
      .then((d) => {
        if (cancelled) return;
        const rate = parseFloat(d.usdt_rate_egp);
        const fee = parseFloat(d.usdt_fee_pct);
        if (rate > 0) setUsdtRate(rate);
        if (fee >= 0) setUsdtFeePct(fee);
      })
      .catch(() => {});

    return () => { cancelled = true; };
  }, [open, accessToken]);

  /* ── Helpers ── */
  function reset() {
    setStep("category");
    setSelectedCategory(null);
    setSelected(null);
    setSelectedAccount(null);
    setAccountLoading(false);
    setDataLoading(true);
    setDataError(false);
    setCopied(false);
    setQrImgError(false);
    setPlacedRoomId(null);
    setPlacedOrderRef(null);
    setProofFile(null);
    setProofPreview(null);
    setIsDragging(false);
    setUploadError(null);
    setUploading(false);
    setPlacing(false);
  }

  function close() {
    if (placing || uploading) return;
    reset();
    onClose();
  }

  function pickCategory(c: PaymentCategory) {
    setSelectedCategory(c);
    setStep("method");
  }

  function pickMethod(m: PaymentMethod) {
    setSelected(m);
    setSelectedAccount(null);
    setCopied(false);
    setQrImgError(false);
    setStep("pay");
    // Resolve which wallet/account the customer should pay to (rotation).
    setAccountLoading(true);
    fetch(`/api/payment-methods/${m.id}/account`, { headers: { Authorization: `Bearer ${accessToken ?? ""}` } })
      .then((r) => r.json())
      .then((json) => { if (json.success && json.data) setSelectedAccount(json.data as DisplayAccount); })
      .catch(() => {})
      .finally(() => setAccountLoading(false));
  }

  function copyAccount() {
    const val = payAccount?.account_value;
    if (!val) return;
    navigator.clipboard.writeText(val)
      .then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
        toast.success(translate("payment.usdt.addressCopied"));
      })
      .catch(() => {});
  }

  function goToChat() {
    // Order chat now lives in Order Details, not the support widget/page.
    const target = placedOrderRef ? `/account/orders/${encodeURIComponent(placedOrderRef)}` : "/account";
    reset();
    onClose();
    router.push(target);
  }

  function goBack() {
    if (step === "method") { setStep("category"); setSelectedCategory(null); }
    else if (step === "pay") { setStep("method"); setSelected(null); }
    else if (step === "upload") { setStep("pay"); }
  }

  useEffect(() => {
    if (step !== "success") return;
    const timer = setTimeout(() => { goToChat(); }, 2600);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  /* ── Proof file ── */
  function acceptFile(file: File) {
    if (!file.type.startsWith("image/")) { setUploadError(translate("payment.error.notImage")); return; }
    if (file.size > 8 * 1024 * 1024) { setUploadError(translate("payment.error.tooLarge")); return; }
    setUploadError(null);
    setProofFile(file);
    const reader = new FileReader();
    reader.onload = (e) => setProofPreview(e.target?.result as string);
    reader.readAsDataURL(file);
  }
  function removeProof() { setProofFile(null); setProofPreview(null); }
  function onDragOver(e: React.DragEvent) { e.preventDefault(); setIsDragging(true); }
  function onDragLeave() { setIsDragging(false); }
  function onDrop(e: React.DragEvent) {
    e.preventDefault(); setIsDragging(false);
    const f = e.dataTransfer.files?.[0]; if (f) acceptFile(f);
  }

  function onPaidClick() {
    if (!selected) return;
    if (selected.requires_receipt) setStep("upload");
    else void placeOrder(null);
  }

  async function placeOrder(proofUrl: string | null) {
    if (!selected || placing) return;
    setPlacing(true);
    try {
      const body: Record<string, unknown> = {
        method: selected.slug,
        payment_method_id: selected.id,
        method_account_id: selectedAccount?.id ?? null,
        payment_proof_url: proofUrl,
      };
      if (isUsdt(selected)) {
        body.usdt_amount = usdtAmount;
        body.usdt_rate = effUsdtRate;
        body.usdt_fee_pct = effUsdtFeePct;
      }
      const res = await fetch("/api/checkout", {
        method: "POST",
        headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const d = await res.json();
      if (d.success) {
        onPaid?.();
        setPlacedRoomId(d.roomId ?? null);
        setPlacedOrderRef(d.orderRef ?? null);
        setPlacing(false);
        setStep("success");
      } else {
        toast.error(d.error ?? translate("payment.error.orderFailed"));
        setPlacing(false);
      }
    } catch {
      toast.error(translate("payment.error.orderFailed"));
      setPlacing(false);
    }
  }

  async function submitWithProof() {
    if (!proofFile || !selected || placing || uploading) return;
    setUploadError(null);
    setUploading(true);
    let proofUrl: string;
    try {
      const fd = new FormData();
      fd.append("file", proofFile);
      const upRes = await fetch("/api/chat/upload", {
        method: "POST",
        headers: { Authorization: `Bearer ${accessToken}` },
        body: fd,
      });
      const upData = (await upRes.json()) as { success?: boolean; url?: string; error?: string };
      if (!upData.success || !upData.url) {
        setUploadError(upData.error ?? translate("payment.error.uploadFailed"));
        return;
      }
      proofUrl = upData.url;
    } catch {
      setUploadError(translate("payment.error.connectionFailed"));
      return;
    } finally {
      setUploading(false);
    }
    await placeOrder(proofUrl);
  }

  /* ── Step meta ── */
  const stepTitle =
    step === "category" ? translate("payment.title.chooseCategory") :
    step === "method"   ? (selectedCategory?.name ?? translate("payment.title.chooseMethod")) :
    step === "success"  ? translate("payment.success.title") :
    step === "pay"      ? (selected?.name ?? translate("payment.step.pay")) :
    translate("payment.title.uploadProof");

  const visibleSteps = useMemo(() => {
    const base = [
      { key: "category", label: translate("payment.step.category") },
      { key: "method", label: translate("payment.step.method") },
      { key: "pay", label: translate("payment.step.pay") },
    ];
    if (!selected || selected.requires_receipt) base.push({ key: "upload", label: translate("payment.step.upload") });
    return base;
  }, [selected, translate]);
  const stepIdx = step === "category" ? 0 : step === "method" ? 1 : step === "pay" ? 2 : 3;

  /* ── Icon renderer (emoji | image | text) ── */
  function CategoryIcon({ category, size }: { category: PaymentCategory; size: number }) {
    if (isImageIcon(category.icon)) {
      // eslint-disable-next-line @next/next/no-img-element
      return <img src={category.icon} alt={category.name} style={{ width: size, height: size }} className="object-contain" />;
    }
    return <span style={{ fontSize: size * 0.7, lineHeight: 1 }}>{category.icon || "💳"}</span>;
  }

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
          className="fixed inset-0 z-[120] grid place-items-center bg-black/80 p-4 backdrop-blur-sm"
          onClick={close}
          dir={dir}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 12 }}
            transition={{ duration: 0.2 }}
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[92vh] w-full max-w-md flex-col overflow-hidden rounded-3xl border border-white/[0.08] bg-[#0B0B18] shadow-[0_40px_100px_rgba(0,0,0,0.75)]"
          >
            {/* Header */}
            <div className="flex shrink-0 items-center justify-between border-b border-white/[0.05] px-5 py-4">
              <div className="flex items-center gap-2">
                {(step === "method" || step === "pay" || step === "upload") && (
                  <button type="button" onClick={goBack} disabled={placing || uploading}
                    className="grid h-7 w-7 place-items-center rounded-lg border border-white/[0.07] text-white/40 hover:text-white disabled:opacity-40">
                    <ChevronLeft className="h-4 w-4 rotate-180" />
                  </button>
                )}
                <h3 className="text-base font-black text-white">{stepTitle}</h3>
              </div>
              <button type="button" onClick={close} disabled={placing || uploading}
                className="grid h-8 w-8 place-items-center rounded-lg border border-white/[0.07] text-white/30 hover:text-white disabled:opacity-40">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto p-5">

              {/* Step indicator */}
              {step !== "success" && (
                <div className="flex items-center gap-0" dir="ltr">
                  {visibleSteps.map((s, i) => (
                    <div key={s.key} className="flex items-center">
                      <div className="flex flex-col items-center gap-1">
                        <div className={[
                          "h-6 w-6 rounded-full border flex items-center justify-center text-[10px] font-black transition-all",
                          i < stepIdx ? "border-emerald-500 bg-emerald-600/20 text-emerald-400"
                            : i === stepIdx ? "border-purple-500 bg-purple-600 text-white shadow-[0_0_8px_rgba(168,85,247,0.5)]"
                            : "border-zinc-700 bg-zinc-800 text-zinc-600",
                        ].join(" ")}>
                          {i < stepIdx ? <CheckCircle className="h-3 w-3" /> : i + 1}
                        </div>
                        <span className={`text-[8px] font-bold ${i === stepIdx ? "text-white" : i < stepIdx ? "text-emerald-400" : "text-zinc-600"}`}>{s.label}</span>
                      </div>
                      {i < visibleSteps.length - 1 && (
                        <div className="relative mx-1 mb-3.5 h-px w-7 overflow-hidden rounded-full bg-zinc-800">
                          <div className="absolute inset-y-0 left-0 bg-purple-500 transition-all duration-400" style={{ width: i < stepIdx ? "100%" : "0%" }} />
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {/* Amount chip */}
              {step !== "success" && (
                <div className="flex items-center justify-between rounded-xl border border-white/[0.06] bg-white/[0.02] px-4 py-3">
                  <span className="text-sm text-zinc-400">{translate("payment.amount.label")}</span>
                  <div className="text-right">
                    <span className="text-lg font-black text-white" style={{ textShadow: "0 0 20px rgba(168,85,247,0.4)" }}>{egp(subtotal)}</span>
                    {isUsdt(selected) && usdtAmount > 0 && (
                      <p className="text-xs font-bold text-yellow-400 tabular-nums">≈ {usdtAmount} USDT</p>
                    )}
                  </div>
                </div>
              )}

              <AnimatePresence mode="wait" initial={false}>

                {/* STEP 1: choose category */}
                {step === "category" && (
                  <motion.div key="category"
                    initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }}
                    transition={{ duration: 0.18 }} className="space-y-3">
                    {dataLoading ? (
                      <div className="grid grid-cols-2 gap-3">
                        {[...Array(4)].map((_, i) => <div key={i} className="h-[88px] animate-pulse rounded-2xl border border-white/[0.06] bg-white/[0.03]" />)}
                      </div>
                    ) : dataError ? (
                      <div className="flex items-start gap-3 rounded-xl border border-red-500/25 bg-red-500/[0.06] px-4 py-3 text-sm text-red-300">
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /><span>{translate("payment.account.error")}</span>
                      </div>
                    ) : visibleCategories.length === 0 ? (
                      <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-4 py-8 text-center text-sm text-zinc-500">{translate("payment.noMethods")}</div>
                    ) : (
                      <div className="grid grid-cols-2 gap-3">
                        {visibleCategories.map((c) => (
                          <button key={c.id} type="button" onClick={() => pickCategory(c)}
                            className="group flex flex-col items-center gap-2 rounded-2xl border p-4 text-center transition hover:brightness-110"
                            style={{ borderColor: `${c.color}40`, background: `${c.color}10` }}>
                            <div className="grid h-12 w-12 place-items-center rounded-xl text-white" style={{ background: c.color, boxShadow: `0 0 18px ${c.color}55` }}>
                              <CategoryIcon category={c} size={26} />
                            </div>
                            <p className="text-sm font-black text-white">{c.name}</p>
                          </button>
                        ))}
                      </div>
                    )}
                  </motion.div>
                )}

                {/* STEP 2: choose method (within category) */}
                {step === "method" && (
                  <motion.div key="method"
                    initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }}
                    transition={{ duration: 0.18 }} className="space-y-3">
                    {methodsForCategory.length === 0 ? (
                      <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-4 py-8 text-center text-sm text-zinc-500">{translate("payment.noMethods")}</div>
                    ) : (
                      methodsForCategory.map((m) => (
                        <button key={m.id} type="button" onClick={() => pickMethod(m)}
                          className="group flex w-full items-center gap-4 rounded-2xl border p-4 text-start transition hover:brightness-110"
                          style={{ borderColor: `${m.theme_color}40`, background: `${m.theme_color}10` }}>
                          <div className="grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-xl text-white"
                            style={{ background: m.theme_color, boxShadow: `0 0 20px ${m.theme_color}66` }}>
                            {m.icon_url ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={m.icon_url} alt={m.name} className="h-full w-full object-cover" />
                            ) : <CreditCard className="h-6 w-6" />}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <p className="font-black text-white">{m.name}</p>
                              {m.is_featured && (
                                <span className="inline-flex items-center gap-0.5 rounded-full border border-amber-400/30 bg-amber-500/15 px-1.5 py-0.5 text-[8px] font-black uppercase text-amber-300">
                                  <Star className="h-2 w-2" /> {translate("payment.recommended")}
                                </span>
                              )}
                            </div>
                            {m.description && <p className="truncate text-xs text-zinc-500">{m.description}</p>}
                          </div>
                          <ChevronLeft className="h-4 w-4 text-zinc-600 transition group-hover:text-white" />
                        </button>
                      ))
                    )}
                  </motion.div>
                )}

                {/* STEP 3: pay (dynamic) */}
                {step === "pay" && selected && (
                  <motion.div key="pay"
                    initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }}
                    transition={{ duration: 0.18 }} className="space-y-3">

                    <div className="flex items-center gap-3">
                      <div className="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-xl text-white" style={{ background: selected.theme_color }}>
                        {selected.icon_url ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={selected.icon_url} alt={selected.name} className="h-full w-full object-cover" />
                        ) : <CreditCard className="h-5 w-5" />}
                      </div>
                      <div className="min-w-0">
                        <p className="font-black text-white">{selected.name}</p>
                        {selected.description && <p className="truncate text-xs text-zinc-500">{selected.description}</p>}
                      </div>
                    </div>

                    {isUsdt(selected) && (
                      <div className="flex items-start gap-2 rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2.5">
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
                        <p className="text-xs font-bold leading-relaxed text-red-300">{translate("payment.usdt.warning")}</p>
                      </div>
                    )}

                    {accountLoading ? (
                      <div className="flex items-center justify-center gap-2 rounded-2xl border border-white/[0.06] bg-white/[0.02] py-10 text-zinc-500">
                        <Loader2 className="h-4 w-4 animate-spin" />
                        <span className="text-xs font-semibold">{translate("payment.account.loading")}</span>
                      </div>
                    ) : payAccount?.account_value ? (
                      <>
                        {payAccount.qr_image_url && !qrImgError && (
                          <div className="flex flex-col items-center gap-2 rounded-2xl border bg-white/[0.02] p-4" style={{ borderColor: `${selected.theme_color}33` }}>
                            <div className="rounded-2xl bg-white p-3" style={{ boxShadow: `0 0 30px ${selected.theme_color}33` }}>
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img src={payAccount.qr_image_url} alt="Payment QR" width={200} height={200} className="h-48 w-48 object-contain" onError={() => setQrImgError(true)} />
                            </div>
                            <p className="text-[11px] font-bold uppercase tracking-widest text-zinc-500">{translate("payment.usdt.scanToPay")}</p>
                          </div>
                        )}

                        {isUsdt(selected) && usdtAmount > 0 && (
                          <div className="rounded-xl border border-yellow-500/25 bg-yellow-500/10 px-4 py-3 text-center">
                            <p className="mb-1 text-[10px] font-black uppercase tracking-wider text-zinc-500">{translate("payment.usdt.amountToSend")}</p>
                            <p className="text-3xl font-black tabular-nums text-yellow-300">{usdtAmount} <span className="text-lg text-yellow-400/80">USDT</span></p>
                          </div>
                        )}

                        <div className="rounded-xl border bg-zinc-950/50 p-3" style={{ borderColor: `${selected.theme_color}33` }}>
                          <p className="mb-1.5 text-[10px] font-black uppercase tracking-widest text-zinc-600">{payAccount.label || translate("payment.account.value")}</p>
                          <p className="mb-3 select-all break-all font-mono text-sm leading-relaxed text-zinc-200" dir="ltr">{payAccount.account_value}</p>
                          <button type="button" onClick={copyAccount}
                            className="flex w-full items-center justify-center gap-2 rounded-xl border py-3.5 text-sm font-black transition active:scale-[0.98]"
                            style={{ borderColor: `${selected.theme_color}55`, background: `${selected.theme_color}22`, color: selected.theme_color }}>
                            {copied ? <><Check className="h-4 w-4 text-emerald-400" /> {translate("payment.copied")}</> : <><Copy className="h-4 w-4" /> {translate("payment.usdt.copyAddress")}</>}
                          </button>
                        </div>
                      </>
                    ) : null}

                    {(selected.instruction_blocks.length > 0 || selected.instructions.length > 0) && (
                      <div className="rounded-xl border border-white/[0.05] bg-zinc-950/50 px-3 py-3" dir={dir}>
                        <p className="mb-2 text-[10px] font-black uppercase tracking-widest text-zinc-600">{translate("payment.stepsHeader")}</p>
                        {selected.instruction_blocks.length > 0 ? (
                          <div className="space-y-2">
                            {selected.instruction_blocks.map((b, i) => <InstructionBlockView key={i} block={b} />)}
                          </div>
                        ) : (
                          <ol className="space-y-1.5">
                            {selected.instructions.map((ins, i) => (
                              <li key={i} className="flex items-start gap-2 text-xs leading-relaxed text-zinc-400">
                                <span className="mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full bg-purple-500/15 text-[9px] font-black text-purple-300">{i + 1}</span>
                                <span>{ins}</span>
                              </li>
                            ))}
                          </ol>
                        )}
                      </div>
                    )}

                    <button type="button" onClick={onPaidClick} disabled={placing}
                      className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-purple-600 to-fuchsia-600 py-4 text-sm font-black text-white shadow-[0_0_24px_rgba(168,85,247,0.3)] transition active:scale-[0.99] hover:shadow-[0_0_44px_rgba(168,85,247,0.55)] disabled:opacity-50">
                      {placing
                        ? <><Loader2 className="h-4 w-4 animate-spin" /> {translate("payment.submit.placing")}</>
                        : selected.requires_receipt
                          ? <><CheckCircle className="h-4 w-4" /> {translate("payment.usdt.iHavePaid")}</>
                          : <><Check className="h-4 w-4" /> {translate("payment.submit.ready")}</>}
                    </button>
                    {!selected.requires_receipt && (
                      <p className="flex items-center justify-center gap-1.5 text-center text-[10px] text-zinc-600">
                        <Receipt className="h-3 w-3" /> {translate("payment.noReceiptNeeded")}
                      </p>
                    )}
                  </motion.div>
                )}

                {/* STEP 4: upload proof */}
                {step === "upload" && selected && (
                  <motion.div key="upload"
                    initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 20 }}
                    transition={{ duration: 0.18 }} className="space-y-4">
                    <AnimatePresence>
                      {uploadError && (
                        <motion.div initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }}
                          className="flex items-center gap-2 rounded-xl border border-red-500/25 bg-red-500/[0.08] px-3 py-2.5 text-sm text-red-300">
                          <XCircle className="h-4 w-4 shrink-0" />{uploadError}
                        </motion.div>
                      )}
                    </AnimatePresence>

                    <input ref={fileRef} type="file" accept="image/*" className="hidden"
                      onChange={(e) => { const f = e.target.files?.[0]; if (f) acceptFile(f); e.target.value = ""; }} />

                    <div>
                      <div className="mb-2 flex items-center justify-between">
                        <p className="text-xs font-black uppercase tracking-widest text-zinc-500">{translate("payment.proof.label.other")}</p>
                        <span className="text-[10px] font-bold text-red-400">{translate("payment.proof.required")}</span>
                      </div>
                      <AnimatePresence mode="wait">
                        {proofPreview ? (
                          <motion.div key="preview" initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.97 }}
                            transition={{ duration: 0.18 }} className="overflow-hidden rounded-2xl border border-emerald-500/30 bg-zinc-950/70">
                            <div className="relative bg-zinc-950">
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img src={proofPreview} alt="Payment proof" className="w-full object-contain" style={{ maxHeight: "220px" }} />
                              <div className="absolute left-2 top-2">
                                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/25 px-2.5 py-0.5 text-[10px] font-black text-emerald-300 backdrop-blur-sm">
                                  <CheckCircle className="h-2.5 w-2.5" /> {translate("payment.proof.imageReady")}
                                </span>
                              </div>
                            </div>
                            <div className="flex items-center gap-2 border-t border-white/[0.05] px-3 py-2.5">
                              <p className="flex-1 truncate text-xs text-zinc-600">{proofFile?.name ?? ""}</p>
                              <button type="button" onClick={() => fileRef.current?.click()}
                                className="inline-flex items-center gap-1 rounded-lg border border-white/[0.08] bg-zinc-900/60 px-3 py-1.5 text-xs font-bold text-zinc-400 transition hover:border-purple-500/30 hover:text-purple-300">
                                <RefreshCw className="h-3 w-3" /> {translate("payment.proof.replace")}
                              </button>
                              <button type="button" onClick={removeProof}
                                className="inline-flex items-center gap-1 rounded-lg border border-red-500/20 bg-red-500/[0.06] px-3 py-1.5 text-xs font-bold text-red-400 transition hover:bg-red-500/15">
                                <Trash2 className="h-3 w-3" /> {translate("payment.proof.remove")}
                              </button>
                            </div>
                          </motion.div>
                        ) : (
                          <motion.div key="dropzone" initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.97 }}
                            transition={{ duration: 0.18 }} role="button" tabIndex={0}
                            onClick={() => fileRef.current?.click()}
                            onKeyDown={(e) => e.key === "Enter" && fileRef.current?.click()}
                            onDragOver={onDragOver} onDragLeave={onDragLeave} onDrop={onDrop}
                            className={[
                              "flex cursor-pointer flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed py-10 px-5 transition-all duration-200",
                              isDragging ? "border-purple-500/60 bg-purple-500/[0.08] text-purple-300"
                                : "border-white/[0.1] bg-white/[0.02] text-zinc-500 hover:border-purple-500/40 hover:bg-purple-500/[0.04] hover:text-purple-300",
                            ].join(" ")}>
                            <div className={`grid h-12 w-12 place-items-center rounded-2xl border transition-colors ${isDragging ? "border-purple-500/30 bg-purple-500/15" : "border-white/[0.08] bg-zinc-800/60"}`}>
                              <Upload className={`h-5 w-5 ${isDragging ? "text-purple-400 animate-bounce" : ""}`} />
                            </div>
                            <div className="text-center">
                              <p className="text-sm font-black">{isDragging ? translate("payment.proof.dropzone.drag") : translate("payment.proof.dropzone.idle")}</p>
                              <p className="mt-0.5 text-xs text-zinc-600">{translate("payment.proof.dropzone.types")}</p>
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>

                    <div className="space-y-2">
                      <button type="button" onClick={submitWithProof} disabled={!proofFile || placing || uploading}
                        className={[
                          "flex w-full items-center justify-center gap-2 rounded-xl py-3.5 text-sm font-black text-white transition-all",
                          proofFile && !placing && !uploading
                            ? "bg-gradient-to-r from-purple-600 to-fuchsia-600 shadow-[0_0_24px_rgba(168,85,247,0.3)] hover:shadow-[0_0_44px_rgba(168,85,247,0.55)] cursor-pointer"
                            : (placing || uploading) ? "bg-purple-500/20 text-purple-400 cursor-not-allowed" : "bg-zinc-800/70 text-zinc-500 cursor-not-allowed",
                        ].join(" ")}>
                        {uploading ? <><Loader2 className="h-4 w-4 animate-spin" /> {translate("payment.submit.uploading")}</>
                          : placing ? <><Loader2 className="h-4 w-4 animate-spin" /> {translate("payment.submit.placing")}</>
                          : proofFile ? <><CheckCircle className="h-4 w-4" /> {translate("payment.submit.ready")}</>
                          : <><Upload className="h-4 w-4" /> {translate("payment.submit.waitProof")}</>}
                      </button>
                      <p className="text-center text-[10px] leading-relaxed text-zinc-700">{translate("payment.submit.confirm")}</p>
                    </div>
                  </motion.div>
                )}

                {/* STEP 5: success */}
                {step === "success" && (
                  <motion.div key="success"
                    initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.96 }}
                    transition={{ duration: 0.22 }} className="flex flex-col items-center gap-4 py-4 text-center">
                    <motion.div initial={{ scale: 0 }} animate={{ scale: 1 }}
                      transition={{ type: "spring", stiffness: 260, damping: 18, delay: 0.05 }}
                      className="grid h-20 w-20 place-items-center rounded-full border border-emerald-500/40 bg-emerald-500/15 shadow-[0_0_40px_rgba(16,185,129,0.35)]">
                      <CheckCircle className="h-10 w-10 text-emerald-400" />
                    </motion.div>
                    <div className="w-full rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3.5">
                      <p className="text-sm font-bold leading-relaxed text-emerald-200">{translate("payment.success.banner")}</p>
                    </div>
                    <button type="button" onClick={goToChat}
                      className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-purple-600 to-fuchsia-600 py-3.5 text-sm font-black text-white shadow-[0_0_24px_rgba(168,85,247,0.3)] transition active:scale-[0.99] hover:shadow-[0_0_44px_rgba(168,85,247,0.55)]">
                      {translate("payment.success.goToChat")}
                    </button>
                    <p className="flex items-center gap-1.5 text-[11px] text-zinc-600">
                      <Loader2 className="h-3 w-3 animate-spin" /> {translate("payment.success.redirecting")}
                    </p>
                  </motion.div>
                )}

              </AnimatePresence>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/* ── Rich instruction block renderer (checkout) ── */
function InstructionBlockView({ block }: { block: InstructionBlock }) {
  switch (block.type) {
    case "warning":
      return (
        <div className="flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs font-semibold leading-relaxed text-red-300">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" /><span>{block.content}</span>
        </div>
      );
    case "success":
      return (
        <div className="flex items-start gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs font-semibold leading-relaxed text-emerald-300">
          <CheckCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" /><span>{block.content}</span>
        </div>
      );
    case "info":
      return (
        <div className="flex items-start gap-2 rounded-lg border border-blue-500/30 bg-blue-500/10 px-3 py-2 text-xs font-semibold leading-relaxed text-blue-300">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" /><span>{block.content}</span>
        </div>
      );
    case "qr":
      return (
        <div className="flex justify-center py-1">
          {/^https?:\/\//.test(block.content) ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={block.content} alt="QR" className="h-40 w-40 rounded-lg bg-white object-contain p-1" />
          ) : (
            <div className="rounded-lg bg-white p-2"><QrCanvas value={block.content} size={150} /></div>
          )}
        </div>
      );
    case "image":
      // eslint-disable-next-line @next/next/no-img-element
      return <img src={block.content} alt={block.label ?? "instruction"} className="w-full rounded-lg" />;
    case "video":
      return (
        <a href={block.content} target="_blank" rel="noreferrer"
          className="flex items-center gap-2 rounded-lg border border-purple-400/30 bg-purple-500/10 px-3 py-2 text-xs font-bold text-purple-300 hover:bg-purple-500/20">
          <PlayCircle className="h-3.5 w-3.5" /> {block.label || block.content}
        </a>
      );
    case "link":
      return (
        <a href={block.content} target="_blank" rel="noreferrer"
          className="flex items-center gap-2 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-xs font-bold text-zinc-300 hover:text-white">
          <ExternalLink className="h-3.5 w-3.5" /> {block.label || block.content}
        </a>
      );
    case "text":
    default:
      return <p className="text-xs leading-relaxed text-zinc-400">{block.content}</p>;
  }
}
