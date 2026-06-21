"use client";

import { useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Package } from "lucide-react";
import CommandBar from "../../../../components/nav/CommandBar";
import ChatWorkspace from "../../../../components/chat/ChatWorkspace";
import { useAuth } from "../../../../components/auth/AuthProvider";
import { useLanguage } from "../../../../lib/i18n/LanguageProvider";

/* Account → Orders → Order Details → Chat.
   The order conversation lives here (reusing chat_rooms / chat_messages via the
   existing ChatWorkspace, scoped to this order's room). It is NEVER shown in the
   global support widget. */
export default function OrderDetailsPage() {
  const { orderRef } = useParams<{ orderRef: string }>();
  const router = useRouter();
  const { accessToken, isLoading } = useAuth();
  const { language, translate } = useLanguage();
  const dir = language === "ar" ? "rtl" : "ltr";

  useEffect(() => {
    if (!isLoading && !accessToken) router.replace("/login");
  }, [isLoading, accessToken, router]);

  if (isLoading || !accessToken) return null;

  return (
    <>
      <CommandBar />
      <main className="relative min-h-screen bg-void-base px-4 pt-24 pb-8 text-white md:px-8" dir={dir}>
        <div className="mx-auto max-w-5xl">
          {/* Header */}
          <div className="mb-4 flex items-center gap-3">
            <Link
              href="/account"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/[0.08] bg-white/[0.04] text-white/50 transition hover:border-purple-500/25 hover:text-white"
              aria-label="Back to account"
            >
              <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
            </Link>
            <div className="flex items-center gap-2">
              <Package className="h-4 w-4 text-purple-300" />
              <h1 className="text-sm font-black tracking-tight">
                {translate("account.recentOrders")} ·{" "}
                <span className="font-mono text-purple-300">#{String(orderRef).slice(0, 8).toUpperCase()}</span>
              </h1>
            </div>
          </div>

          {/* Order chat (scoped to this order's room) */}
          <div
            id="chat"
            className="h-[calc(100vh-12rem)] min-h-[480px] overflow-hidden rounded-[2rem] border border-white/[0.08] shadow-[0_30px_80px_rgba(0,0,0,0.5)]"
          >
            <ChatWorkspace variant="page" scope="order" scopeOrderRef={orderRef} hideSidebar />
          </div>
        </div>
      </main>
    </>
  );
}
