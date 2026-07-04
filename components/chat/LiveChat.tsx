"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { AnimatePresence, motion } from "framer-motion";
import { MessageCircle, X } from "lucide-react";
import { useAuth } from "../auth/AuthProvider";
import { useChatUnread } from "./useChatUnread";
import { useLanguage } from "../../lib/i18n/LanguageProvider";

// Lazily loaded — keeps ChatWorkspace (1764 lines + framer-motion) out of the
// root client bundle. The chunk is fetched only when the user first opens chat.
const ChatWorkspace = dynamic(() => import("./ChatWorkspace"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center bg-[#0B0B18]">
      <div className="h-5 w-5 animate-spin rounded-full border-2 border-zinc-700 border-t-zinc-400" />
    </div>
  ),
});

export default function LiveChat() {
  const { accessToken, isLoading, role } = useAuth();
  const { language, translate } = useLanguage();
  const isStaff = role === "owner" || role === "admin" || role === "moderator" || role === "helper";
  const loggedIn = !isLoading && !!accessToken;
  const dir = language === "ar" ? "rtl" : "ltr";

  const [open, setOpen] = useState(false);
  const [initialRoomId, setInitialRoomId] = useState<string | null>(null);
  // Floating widget is customer SUPPORT only — never order chats.
  const unread = useChatUnread(
    accessToken,
    loggedIn,
    process.env.NODE_ENV === "development" ? 30_000 : 5_000,
    "support"
  );

  // After a manual payment we open the chat on that specific order thread.
  // Event → handles client-side navigation (LiveChat stays mounted).
  // localStorage → handles a full page reload.
  useEffect(() => {
    if (!loggedIn) return;
    try {
      const r = localStorage.getItem("mj_open_room");
      if (r) {
        localStorage.removeItem("mj_open_room");
        setInitialRoomId(r);
        setOpen(true);
      }
    } catch {
      /* ignore */
    }
    function onOpenRoom(e: Event) {
      const id = (e as CustomEvent).detail as string;
      if (id) {
        setInitialRoomId(id);
        setOpen(true);
      }
    }
    window.addEventListener("mj:open-room", onOpenRoom as EventListener);
    return () => window.removeEventListener("mj:open-room", onOpenRoom as EventListener);
  }, [loggedIn]);

  if (!loggedIn) return null;

  return (
    <div className="fixed bottom-5 end-5 z-[9999]" dir={dir}>
      {/* ─── Chat panel ─── */}
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, scale: 0.88, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.88, y: 20 }}
            transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
            className="absolute bottom-[72px] end-0 overflow-hidden rounded-2xl border border-white/[0.07] shadow-[0_32px_96px_rgba(0,0,0,0.85),0_0_0_1px_rgba(255,255,255,0.03)]"
            style={{
              width: isStaff ? "min(700px, calc(100vw - 24px))" : "min(380px, calc(100vw - 24px))",
              height: "min(560px, calc(100vh - 110px))",
            }}
          >
            <ChatWorkspace variant="floating" scope="support" onRequestClose={() => setOpen(false)} initialRoomId={initialRoomId} asCustomer />
          </motion.div>
        )}
      </AnimatePresence>

      {/* ─── Floating button ─── */}
      <motion.button
        onClick={() => setOpen((v) => !v)}
        aria-label={open ? translate("chat.workspace.close") : translate("nav.chatsAriaLabel")}
        whileHover={{ scale: 1.08 }}
        whileTap={{ scale: 0.92 }}
        className="relative h-14 w-14 rounded-2xl grid place-items-center"
        style={{
          background: "linear-gradient(135deg,#6d28d9,#9333ea,#c026d3)",
          boxShadow: "0 8px 32px rgba(139,92,246,0.5), 0 2px 8px rgba(0,0,0,0.4)",
        }}
      >
        {!open && (
          <>
            {/* GPU-composited CSS pulses (no main-thread animation) */}
            <span
              aria-hidden
              className="absolute inset-0 rounded-2xl"
              style={{ background: "rgba(139,92,246,0.35)", animation: "mj-ping-ring 2.8s ease-out infinite" }}
            />
            <span
              aria-hidden
              className="absolute inset-0 rounded-2xl"
              style={{ background: "rgba(168,85,247,0.2)", animation: "mj-ping-ring 2.8s ease-out infinite", animationDelay: "0.9s" }}
            />
          </>
        )}

        <AnimatePresence mode="wait">
          {open ? (
            <motion.div key="x" initial={{ rotate: -90, opacity: 0, scale: 0.6 }} animate={{ rotate: 0, opacity: 1, scale: 1 }} exit={{ rotate: 90, opacity: 0, scale: 0.6 }} transition={{ duration: 0.18 }}>
              <X className="h-6 w-6 text-white" />
            </motion.div>
          ) : (
            <motion.div key="chat" initial={{ rotate: 90, opacity: 0, scale: 0.6 }} animate={{ rotate: 0, opacity: 1, scale: 1 }} exit={{ rotate: -90, opacity: 0, scale: 0.6 }} transition={{ duration: 0.18 }}>
              <MessageCircle className="h-6 w-6 text-white" />
            </motion.div>
          )}
        </AnimatePresence>

        {/* Unread badge */}
        <AnimatePresence>
          {!open && unread > 0 && (
            <motion.span
              initial={{ scale: 0, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0, opacity: 0 }}
              transition={{ type: "spring", stiffness: 500, damping: 25 }}
              className="absolute -top-1.5 -start-1.5 min-w-[20px] h-5 px-1 rounded-full border-2 border-[#0A0A14] bg-red-500 grid place-items-center text-[10px] font-black text-white"
            >
              {unread > 9 ? "9+" : unread}
            </motion.span>
          )}
        </AnimatePresence>
      </motion.button>
    </div>
  );
}
