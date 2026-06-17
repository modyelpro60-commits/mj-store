"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import ChatWorkspace from "../../../components/chat/ChatWorkspace";

function AdminChatInner() {
  const params = useSearchParams();
  const roomId = params.get("room");
  return (
    <div className="h-[calc(100vh-9rem)] min-h-[480px] overflow-hidden rounded-[2rem] border border-white/[0.08] shadow-[0_30px_80px_rgba(0,0,0,0.5)]">
      <ChatWorkspace variant="page" initialRoomId={roomId} />
    </div>
  );
}

export default function AdminChatPage() {
  return (
    <Suspense fallback={null}>
      <AdminChatInner />
    </Suspense>
  );
}
