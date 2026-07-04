"use client";

/* ═══════════════════════════════════════════════════════════════════════════
   OrderConversation — the lightweight, embeddable conversation for an order.

   This is NOT the chat application. It renders ONLY:
     · message list (customer + staff bubbles + system cards)
     · attachments (image messages + image preview)
     · composer (emoji, attach, textarea)
     · send button

   It has NO header, NO sidebar, NO room selector, NO customer list, NO admin
   controls, NO floating chrome. The full ChatWorkspace remains responsible for
   the floating support widget, /chat, and admin chat.

   It reuses the exact same endpoints as ChatWorkspace, so messages stay in sync:
     GET  /api/chat/rooms?scope=order&orderRef=…   → resolve the order's room
     GET  /api/chat/rooms/[roomId]/messages         → messages + room meta
     POST /api/chat/rooms/[roomId]/messages         → send text / image
     POST /api/chat/upload                          → upload attachment
     PATCH/api/chat/rooms/[roomId]  {action:"read"} → mark read
═══════════════════════════════════════════════════════════════════════════ */

import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { toast } from "sonner";
import {
  Ban, Camera, Check, ImagePlus, Loader2, Lock, MessageCircle,
  PackageCheck, Send, Smile, X, XCircle, ZoomIn,
} from "lucide-react";
import { useAuth } from "../auth/AuthProvider";
import UserAvatar from "../ui/UserAvatar";
import { useLanguage } from "../../lib/i18n/LanguageProvider";
import ImageViewer from "./ImageViewer";
import { useTypingBroadcast } from "./useTypingBroadcast";
import { useChatSounds } from "./useChatSounds";

/* ── Types (mirror the chat messages endpoint) ── */
type Message = {
  id: number;
  senderId: string;
  senderName: string;
  senderRole: string | null;
  body: string;
  imageUrl?: string | null;
  isSystem?: boolean;
  createdAt: string;
  isOwn: boolean;
};

type RoomMeta = {
  status: string;
  closedByName?: string | null;
  orderStatus?: string | null;
};

const TERMINAL_STATUSES = ["Completed", "Cancelled", "Rejected"];

const EMOJIS = [
  "😊","😂","🙏","👍","❤️","🔥","✅","⭐","🎉","💯",
  "😮","🤔","👏","💪","🙌","🤝","💬","📦","💰","🚀",
  "⚡","🎯","✨","🔒","📸","📱","💻","🌟","⚠️","❌",
];

function fmtTime(iso: string, locale: string) {
  return new Date(iso).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" });
}

/* ── System message card (faithful to ChatWorkspace) ── */
function SystemCard({ body, createdAt, locale }: { body: string; createdAt: string; locale: string }) {
  let variant: "success" | "error" | "neutral" | "info" = "info";
  let icon = <MessageCircle className="h-4 w-4" />;
  let title = "";

  if (body.includes("تم تأكيد الدفع بنجاح") || body.includes("Payment confirmed")) {
    variant = "success"; icon = <Check className="h-4 w-4" />; title = "✅ Payment Confirmed";
  } else if (body.includes("تم تسليم الطلب بنجاح") || body.includes("order delivered")) {
    variant = "success"; icon = <PackageCheck className="h-4 w-4" />; title = "🎉 Order Delivered";
  } else if (body.includes("تم رفض إثبات الدفع") || body.includes("payment rejected")) {
    variant = "error"; icon = <XCircle className="h-4 w-4" />; title = "❌ Payment Rejected";
  } else if (body.includes("تم إلغاء الطلب") || body.includes("order cancelled")) {
    variant = "error"; icon = <Ban className="h-4 w-4" />; title = "🚫 Order Cancelled";
  } else if (body.includes("بإغلاق المحادثة") || body.includes("closed the conversation")) {
    variant = "neutral"; icon = <Lock className="h-4 w-4" />; title = "🔒 Chat Closed";
  } else if (body.includes("تم استلام لقطة الشاشة") || body.includes("screenshot received")) {
    variant = "success"; icon = <Camera className="h-4 w-4" />; title = "📸 Screenshot Received";
  }

  if (!title) {
    return (
      <div className="my-2 flex justify-center">
        <div className="max-w-[88%] rounded-2xl border border-purple-500/15 bg-purple-500/[0.06] px-4 py-2.5 text-center">
          <p className="whitespace-pre-line text-[11px] font-semibold leading-relaxed text-purple-200/70">{body}</p>
          <p className="mt-1 text-[9px] text-white/20">{fmtTime(createdAt, locale)}</p>
        </div>
      </div>
    );
  }

  const styles = {
    success: { border: "border-emerald-500/25", bg: "bg-emerald-500/[0.07]", ic: "text-emerald-400 bg-emerald-500/15 border-emerald-500/25", badge: "text-emerald-300" },
    error:   { border: "border-red-500/25",     bg: "bg-red-500/[0.07]",     ic: "text-red-400 bg-red-500/15 border-red-500/25",             badge: "text-red-300" },
    info:    { border: "border-blue-500/25",     bg: "bg-blue-500/[0.07]",    ic: "text-blue-400 bg-blue-500/15 border-blue-500/25",          badge: "text-blue-300" },
    neutral: { border: "border-white/10",        bg: "bg-white/[0.04]",       ic: "text-white/50 bg-white/[0.07] border-white/10",            badge: "text-white/40" },
  }[variant];

  const descLines = body.split("\n").filter(
    (l) => l.trim() && !/^[🎉✅❌🚫🔒📸]/.test(l) && !l.startsWith("قام المسؤول")
  );

  return (
    <motion.div
      initial={{ opacity: 0, y: 8, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ type: "spring", stiffness: 300, damping: 28 }}
      className="my-3 flex justify-center px-2"
    >
      <div className={`w-full max-w-sm overflow-hidden rounded-2xl border ${styles.border} ${styles.bg}`}>
        <div className="flex items-center gap-3 px-4 py-3">
          <div className={`grid h-8 w-8 flex-shrink-0 place-items-center rounded-xl border ${styles.ic}`}>{icon}</div>
          <div className="min-w-0 flex-1">
            <p className={`text-sm font-black ${styles.badge}`}>{title}</p>
            {descLines.length > 0 && (
              <p className="mt-0.5 whitespace-pre-line text-[10px] leading-relaxed text-white/45">
                {descLines.slice(0, 3).join("\n")}
              </p>
            )}
          </div>
          <p className="mt-0.5 flex-shrink-0 self-start text-[9px] text-white/20">{fmtTime(createdAt, locale)}</p>
        </div>
      </div>
    </motion.div>
  );
}

/* ═══════════════════════════════════════════════════════════
   Main component
═══════════════════════════════════════════════════════════ */
export default function OrderConversation({ orderRef }: { orderRef: string }) {
  const { accessToken, profile } = useAuth();
  const { language, translate } = useLanguage();
  const userId = (profile as Record<string, unknown> | null)?.id as string | null ?? null;
  const dir = language === "ar" ? "rtl" : "ltr";
  const locale = language === "ar" ? "ar-EG" : language === "fr" ? "fr-FR" : "en-US";
  const withVars = (key: string, vars: Record<string, string>) =>
    Object.entries(vars).reduce((t, [n, v]) => t.replaceAll(`{${n}}`, v), translate(key));

  const [roomId, setRoomId]       = useState<string | null>(null);
  const [resolving, setResolving] = useState(true);
  const [messages, setMessages]   = useState<Message[]>([]);
  const [meta, setMeta]           = useState<RoomMeta>({ status: "open" });
  const [msgsLoading, setMsgsLoading] = useState(false);
  const [input, setInput]         = useState("");
  const [sending, setSending]     = useState(false);
  const [uploading, setUploading] = useState(false);
  const [imgPreview, setImgPreview] = useState<{ file: File; url: string } | null>(null);
  const [viewerSrc, setViewerSrc] = useState<string | null>(null);
  const [emojiOpen, setEmojiOpen] = useState(false);

  const messagesRef = useRef<HTMLDivElement>(null);
  const stickRef    = useRef(true);
  const inputRef    = useRef<HTMLTextAreaElement>(null);
  const fileRef     = useRef<HTMLInputElement>(null);
  const pollRef     = useRef<ReturnType<typeof setInterval> | null>(null);
  const lastReadId  = useRef<number>(0);
  const soundSeenId = useRef<number>(0);
  const soundBaseline = useRef<string | null>(null);

  const { playIncoming, playOutgoing } = useChatSounds();
  const { otherIsTyping, broadcastTyping } = useTypingBroadcast(roomId, userId);

  const hdrs = useCallback(
    () => ({ Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" }),
    [accessToken]
  );

  /* ── Auto-scroll ── */
  useEffect(() => {
    if (!stickRef.current) return;
    const el = messagesRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [messages]);

  function onScroll() {
    const el = messagesRef.current;
    if (!el) return;
    stickRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 100;
  }

  /* ── Auto-resize textarea ── */
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight, 100) + "px";
  }, [input]);

  const markRead = useCallback(async (rid: string) => {
    if (!accessToken) return;
    try {
      await fetch(`/api/chat/rooms/${rid}`, {
        method: "PATCH", headers: hdrs(), body: JSON.stringify({ action: "read" }),
      });
    } catch {}
  }, [accessToken, hdrs]);

  const fetchMessages = useCallback(async (rid: string, silent = false) => {
    if (!accessToken) return;
    if (!silent) setMsgsLoading(true);
    try {
      const res = await fetch(`/api/chat/rooms/${rid}/messages`, { headers: hdrs() });
      const d = await res.json();
      if (d.success) {
        const incoming: Message[] = d.data ?? [];
        const maxId = incoming.reduce((m, x) => Math.max(m, x.id), 0);
        if (soundBaseline.current !== rid) {
          soundBaseline.current = rid;
          soundSeenId.current = maxId;
        } else {
          const hasNew = incoming.some((x) => x.id > soundSeenId.current && !x.isOwn && !x.isSystem);
          if (maxId > soundSeenId.current) soundSeenId.current = maxId;
          if (hasNew) playIncoming();
        }
        setMessages(incoming);
        if (d.room) setMeta(d.room);
        const newest = incoming[incoming.length - 1];
        if (newest && !newest.isOwn && newest.id !== lastReadId.current) {
          lastReadId.current = newest.id;
          markRead(rid);
        }
      }
    } catch {}
    if (!silent) setMsgsLoading(false);
  }, [accessToken, hdrs, markRead, playIncoming]);

  /* ── Resolve the order's room (same key the order page uses) ── */
  useEffect(() => {
    if (!accessToken || !orderRef) return;
    let cancelled = false;
    setResolving(true);
    (async () => {
      try {
        const qs = new URLSearchParams({ scope: "order", orderRef });
        const res = await fetch(`/api/chat/rooms?${qs.toString()}`, { headers: hdrs() });
        const d = await res.json();
        const first = d.success ? (d.data ?? [])[0] : null;
        if (!cancelled) setRoomId(first?.id ?? null);
      } catch {
        if (!cancelled) setRoomId(null);
      } finally {
        if (!cancelled) setResolving(false);
      }
    })();
    return () => { cancelled = true; };
  }, [accessToken, orderRef, hdrs]);

  /* ── Load messages + poll once room is known ── */
  useEffect(() => {
    if (!roomId) return;
    lastReadId.current = 0;
    stickRef.current = true;
    fetchMessages(roomId);
    markRead(roomId);
    if (pollRef.current) clearInterval(pollRef.current);
    pollRef.current = setInterval(() => fetchMessages(roomId, true), 3000);
    return () => { if (pollRef.current) clearInterval(pollRef.current); };
  }, [roomId, fetchMessages, markRead]);

  /* ── Derived state (customer-only gating) ── */
  const orderStatus     = meta.orderStatus ?? null;
  const isClosed        = meta.status === "closed";
  const awaitingPayment = orderStatus === "Awaiting Payment";
  const paymentRejected = orderStatus === "payment_rejected";
  const isTerminal      = !!orderStatus && TERMINAL_STATUSES.includes(orderStatus);
  const customerSentImg = messages.some((m) => m.isOwn && m.imageUrl);
  const showProofBanner = awaitingPayment && !customerSentImg;
  const showRejected    = paymentRejected;
  const canSend         = !isClosed && !isTerminal && !paymentRejected;

  /* ── Send ── */
  async function send() {
    const body = input.trim();
    if ((!body && !imgPreview) || !roomId || !accessToken || sending) return;

    if (imgPreview) {
      await sendImage(imgPreview.file);
      URL.revokeObjectURL(imgPreview.url);
      setImgPreview(null);
      if (!body) return;
    }
    if (!body) return;

    setSending(true);
    setInput("");
    stickRef.current = true;
    try {
      const res = await fetch(`/api/chat/rooms/${roomId}/messages`, {
        method: "POST", headers: hdrs(), body: JSON.stringify({ body }),
      });
      const d = await res.json().catch(() => ({ success: false }));
      if (!d.success) { toast.error(d.error ?? translate("chat.workspace.toast.messageFailed")); setInput(body); }
      else { playOutgoing(); await fetchMessages(roomId, true); }
    } catch { toast.error(translate("chat.workspace.toast.messageFailed")); setInput(body); }
    setSending(false);
    inputRef.current?.focus();
  }

  async function sendImage(file: File) {
    if (!roomId || !accessToken || uploading) return;
    if (!file.type.startsWith("image/")) { toast.error(translate("chat.workspace.toast.imageTypeError")); return; }
    setUploading(true);
    stickRef.current = true;
    try {
      const fd = new FormData();
      fd.append("file", file);
      const up = await fetch("/api/chat/upload", {
        method: "POST", headers: { Authorization: `Bearer ${accessToken}` }, body: fd,
      });
      const ud = await up.json().catch(() => ({ success: false }));
      if (!ud.success || !ud.url) { toast.error(ud.error ?? translate("chat.workspace.toast.uploadFailed")); setUploading(false); return; }
      const res = await fetch(`/api/chat/rooms/${roomId}/messages`, {
        method: "POST", headers: hdrs(), body: JSON.stringify({ imageUrl: ud.url }),
      });
      const d = await res.json().catch(() => ({ success: false }));
      if (!d.success) toast.error(d.error ?? translate("chat.workspace.toast.messageFailed"));
      else { playOutgoing(); await fetchMessages(roomId, true); }
    } catch { toast.error(translate("chat.workspace.toast.uploadFailed")); }
    setUploading(false);
  }

  function onKey(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); }
  }
  function pickFile(file: File) {
    if (!file.type.startsWith("image/")) { toast.error(translate("chat.workspace.toast.imageTypeError")); return; }
    setImgPreview({ file, url: URL.createObjectURL(file) });
  }

  /* ════════════════════ RENDER ════════════════════ */
  return (
    <div className="flex h-full w-full flex-col overflow-hidden" dir={dir} style={{ background: "#07071A" }}>

      {/* ── Messages ── */}
      <div
        ref={messagesRef}
        onScroll={onScroll}
        className="flex flex-1 flex-col gap-0.5 overflow-y-auto px-3 py-4"
        style={{ scrollbarWidth: "thin", scrollbarColor: "rgba(255,255,255,0.06) transparent" }}
      >
        {resolving || msgsLoading ? (
          <div className="flex h-full items-center justify-center gap-2 text-white/15">
            <Loader2 className="h-5 w-5 animate-spin" />
            <span className="text-sm">{translate("chat.workspace.messagesLoading")}</span>
          </div>
        ) : messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-4 text-center">
            <MessageCircle className="h-10 w-10 text-white/[0.04]" />
            <p className="text-sm text-white/15">{translate("chat.workspace.startConversation")}</p>
          </div>
        ) : (
          <div className="mt-auto space-y-1">
            <AnimatePresence initial={false}>
              {messages.map((msg) =>
                msg.isSystem ? (
                  <SystemCard key={msg.id} body={msg.body} createdAt={msg.createdAt} locale={locale} />
                ) : (
                  <motion.div
                    key={msg.id}
                    initial={{ opacity: 0, y: 10, scale: 0.97 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    transition={{ type: "spring", stiffness: 340, damping: 28 }}
                    className={`flex gap-2.5 ${msg.isOwn ? "flex-row-reverse" : "flex-row"}`}
                  >
                    <div className="mt-5 flex-shrink-0">
                      <UserAvatar role={msg.senderRole} verified={msg.isOwn ? profile?.verified : undefined} size="sm" />
                    </div>
                    <div className={`flex max-w-[72%] flex-col gap-1 ${msg.isOwn ? "items-end" : "items-start"}`}>
                      <span className="px-0.5 text-[10px] font-bold text-white/35">
                        {msg.isOwn ? translate("chat.workspace.you") : msg.senderName}
                      </span>
                      {msg.imageUrl ? (
                        <button
                          onClick={() => setViewerSrc(msg.imageUrl!)}
                          className="group relative overflow-hidden rounded-2xl border border-white/[0.08] transition-all hover:border-purple-500/30"
                          title={translate("chat.workspace.attachment")}
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={msg.imageUrl} alt={translate("chat.workspace.attachment")} className="block max-h-52 w-auto max-w-[220px] object-cover" />
                          <div className="absolute inset-0 flex items-center justify-center bg-black/0 transition-all group-hover:bg-black/30">
                            <ZoomIn className="h-6 w-6 text-white opacity-0 transition-opacity group-hover:opacity-100" />
                          </div>
                        </button>
                      ) : (
                        <div
                          className={`break-words rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed ${
                            msg.isOwn ? "rounded-tr-sm text-white" : "rounded-tl-sm border border-white/[0.06] bg-white/[0.04] text-white/80"
                          }`}
                          style={msg.isOwn ? { background: "linear-gradient(135deg,#6d28d9,#9333ea)", boxShadow: "0 4px 24px rgba(147,51,234,0.35)" } : { backdropFilter: "blur(8px)" }}
                        >
                          {msg.body}
                        </div>
                      )}
                      <div className={`flex items-center gap-1 ${msg.isOwn ? "flex-row-reverse" : "flex-row"}`}>
                        <span className="px-0.5 text-[9px] text-white/15">{fmtTime(msg.createdAt, locale)}</span>
                        {msg.isOwn && <Check className="h-2.5 w-2.5 text-white/20" />}
                      </div>
                    </div>
                  </motion.div>
                )
              )}
            </AnimatePresence>
            <AnimatePresence>
              {otherIsTyping && (
                <motion.div
                  initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 6 }}
                  className="flex items-center gap-2 px-4 py-2"
                >
                  <div className="flex items-center gap-1.5 rounded-2xl rounded-tl-sm border border-white/[0.06] bg-white/[0.04] px-3 py-2">
                    {[0, 0.18, 0.36].map((delay) => (
                      <motion.span key={delay} animate={{ y: [0, -4, 0] }} transition={{ duration: 0.6, repeat: Infinity, delay }} className="h-1.5 w-1.5 rounded-full bg-white/30" />
                    ))}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        )}
      </div>

      {/* ── Banners ── */}
      {isClosed && (
        <div className="shrink-0 border-t border-amber-500/10 bg-amber-500/[0.05] px-4 py-2.5 text-center">
          <p className="text-[11px] text-amber-300/70">
            <Lock className="me-1 mb-0.5 inline h-2.5 w-2.5" />
            {meta.closedByName ? withVars("chat.workspace.closedBy", { name: meta.closedByName }) : translate("chat.workspace.conversationClosed")}
            {` ${translate("chat.workspace.reOpenByMessage")}`}
          </p>
        </div>
      )}
      {showProofBanner && (
        <motion.div
          initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }}
          className="shrink-0 border-t-2 border-amber-500/50 px-4 py-3 text-center"
          style={{ background: "linear-gradient(135deg,rgba(180,83,9,0.12),rgba(120,53,15,0.08))" }}
        >
          <p className="flex items-center justify-center gap-1.5 text-sm font-black text-amber-200">
            <Camera className="h-4 w-4" /> {translate("chat.workspace.sendProofPrompt")}
          </p>
          <p className="mt-0.5 text-[11px] text-amber-100/60">{translate("chat.workspace.attachScreenshot")}</p>
        </motion.div>
      )}
      {showRejected && (
        <motion.div
          initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }}
          className="shrink-0 border-t-2 border-rose-500/50 px-4 py-3 text-center"
          style={{ background: "linear-gradient(135deg,rgba(159,18,57,0.12),rgba(136,19,55,0.08))" }}
        >
          <p className="flex items-center justify-center gap-1.5 text-sm font-black text-rose-200">
            <XCircle className="h-4 w-4" /> {translate("chat.workspace.paymentRejectedBanner")}
          </p>
          <p className="mt-0.5 text-[11px] text-rose-100/50">{translate("chat.workspace.attachScreenshot")}</p>
        </motion.div>
      )}
      {isTerminal && (
        <div className="shrink-0 border-t border-white/[0.05] bg-white/[0.02] px-4 py-2 text-center">
          <p className="text-[11px] font-semibold text-white/25">
            <Lock className="me-1 mb-0.5 inline h-2.5 w-2.5" />
            {translate("chat.workspace.orderClosedNotice")}
          </p>
        </div>
      )}

      {/* ── Composer ── */}
      {(canSend || showRejected) && (
        <div className="shrink-0 border-t border-white/[0.05] px-3 py-3" style={{ background: "rgba(5,5,18,0.7)" }}>
          <AnimatePresence>
            {imgPreview && (
              <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="mb-2 overflow-hidden">
                <div className="flex items-start gap-2 rounded-xl border border-purple-500/20 bg-purple-500/[0.06] p-2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={imgPreview.url} alt="preview" className="h-14 w-14 flex-shrink-0 rounded-lg object-cover" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[11px] text-white/50">{imgPreview.file.name}</p>
                    <p className="text-[10px] text-white/25">{(imgPreview.file.size / 1024).toFixed(0)} KB</p>
                  </div>
                  <button onClick={() => { URL.revokeObjectURL(imgPreview.url); setImgPreview(null); }} className="grid h-6 w-6 flex-shrink-0 place-items-center rounded-lg bg-white/[0.05] text-white/40 hover:text-white">
                    <X className="h-3 w-3" />
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          <div className="flex items-end gap-2 rounded-2xl border border-white/[0.07] bg-white/[0.03] px-3 py-2 transition-colors focus-within:border-purple-500/30" style={{ backdropFilter: "blur(8px)" }}>
            <input ref={fileRef} type="file" accept="image/*" className="hidden"
              onChange={(e) => { const f = e.target.files?.[0]; if (f) pickFile(f); e.target.value = ""; }}
            />

            {/* Emoji */}
            <div className="relative flex-shrink-0">
              <button onClick={() => setEmojiOpen((v) => !v)} className="grid h-8 w-8 place-items-center rounded-xl border border-white/[0.07] bg-white/[0.03] text-white/30 transition-all hover:border-white/15 hover:text-white">
                <Smile className="h-4 w-4" />
              </button>
              <AnimatePresence>
                {emojiOpen && (
                  <>
                    <div className="fixed inset-0 z-20" onClick={() => setEmojiOpen(false)} />
                    <motion.div
                      initial={{ opacity: 0, y: 8, scale: 0.95 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 8, scale: 0.95 }}
                      className="absolute bottom-full left-0 z-30 mb-2 rounded-2xl border border-white/10 bg-[#0F0E1E]/95 p-2 shadow-xl backdrop-blur-xl"
                      style={{ width: 224 }}
                    >
                      <div className="grid grid-cols-8 gap-0.5">
                        {EMOJIS.map((e) => (
                          <button key={e} onClick={() => { setInput((v) => v + e); setEmojiOpen(false); }} className="flex h-7 w-7 items-center justify-center rounded-lg text-base transition-colors hover:bg-white/10">
                            {e}
                          </button>
                        ))}
                      </div>
                    </motion.div>
                  </>
                )}
              </AnimatePresence>
            </div>

            {/* Attach */}
            <button
              onClick={() => fileRef.current?.click()}
              disabled={uploading}
              className={`grid h-8 w-8 flex-shrink-0 place-items-center rounded-xl border transition-all disabled:opacity-40 ${
                (showProofBanner || showRejected) && !customerSentImg
                  ? "animate-pulse border-amber-500/50 bg-amber-500/15 text-amber-300"
                  : "border-white/[0.07] bg-white/[0.03] text-white/30 hover:border-white/15 hover:text-white"
              }`}
              title={translate("chat.workspace.attachImage")}
            >
              {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ImagePlus className="h-4 w-4" />}
            </button>

            {/* Textarea */}
            <textarea
              ref={inputRef}
              value={input}
              onChange={(e) => { setInput(e.target.value); broadcastTyping(); }}
              onKeyDown={onKey}
              placeholder={translate("chat.workspace.messagePlaceholder")}
              rows={1}
              className="flex-1 resize-none overflow-y-auto bg-transparent text-sm leading-relaxed text-white/80 outline-none placeholder:text-white/15"
              style={{ maxHeight: 100 }}
            />

            {/* Send */}
            <motion.button
              whileTap={{ scale: 0.9 }}
              onClick={send}
              disabled={(!input.trim() && !imgPreview) || sending}
              className="grid h-8 w-8 flex-shrink-0 place-items-center rounded-xl transition-all hover:opacity-90 disabled:opacity-20"
              style={{ background: "linear-gradient(135deg,#7c3aed,#a855f7)" }}
            >
              {sending ? <Loader2 className="h-3.5 w-3.5 animate-spin text-white" /> : <Send className="h-3.5 w-3.5 text-white" />}
            </motion.button>
          </div>
        </div>
      )}

      {viewerSrc && <ImageViewer src={viewerSrc} onClose={() => setViewerSrc(null)} />}
    </div>
  );
}
