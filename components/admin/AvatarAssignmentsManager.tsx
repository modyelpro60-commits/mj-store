"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { ImageIcon, Loader2, Trash2, Upload, UserCircle } from "lucide-react";
import { useAuth } from "../auth/AuthProvider";
import { CUSTOMER_LEVELS } from "../../lib/loyalty/levels";
import { VIP_TIERS } from "../../lib/loyalty/vip";

/* ── Slot definitions (the only editable keys) ───────────────────────────── */
type Slot = { type: "role" | "vip" | "loyalty"; key: string; label: string; emoji: string };

// Loyalty + VIP keys are canonical; Role keys are loaded dynamically from the DB.
const LEVEL_SLOTS: Slot[] = CUSTOMER_LEVELS.map((l) => ({ type: "loyalty", key: l.key, label: l.label, emoji: l.emoji }));
const VIP_SLOTS:   Slot[] = VIP_TIERS.map((v) => ({ type: "vip", key: v.key, label: v.label, emoji: v.emoji }));

type AvatarRow = { assignment_type: string; assignment_key: string; image_url: string };

function keyOf(type: string, key: string) { return `${type}:${key}`; }

export default function AvatarAssignmentsManager() {
  const { accessToken } = useAuth();

  const [rows,    setRows]    = useState<Record<string, string>>({}); // "type:key" → image_url
  const [roleSlots, setRoleSlots] = useState<Slot[]>([]);             // dynamic from DB roles
  const [loading, setLoading] = useState(true);
  const [error,   setError]   = useState<string | null>(null);
  const [busy,    setBusy]    = useState<string | null>(null);        // "type:key" currently uploading/deleting

  const pendingSlot = useRef<Slot | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const headers = useCallback(
    () => ({ Authorization: `Bearer ${accessToken ?? ""}` }),
    [accessToken]
  );

  const load = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setError(null);
    try {
      const [aRes, rRes] = await Promise.all([
        fetch("/api/admin/avatars", { headers: headers() }),
        fetch("/api/admin/roles",   { headers: headers() }),
      ]);
      const j = await aRes.json() as { success: boolean; data?: AvatarRow[]; error?: string };
      if (j.success) {
        const map: Record<string, string> = {};
        for (const r of j.data ?? []) map[keyOf(r.assignment_type, r.assignment_key)] = r.image_url;
        setRows(map);
      } else {
        setError(j.error ?? "Failed to load avatars.");
      }

      // Roles are dynamic — every role except the base "user" gets an avatar slot.
      const rj = await rRes.json() as { success: boolean; data?: Array<{ slug: string; name: string }> };
      if (rj.success) {
        setRoleSlots(
          (rj.data ?? [])
            .filter((r) => r.slug !== "user")
            .map((r) => ({ type: "role" as const, key: r.slug, label: r.name, emoji: "🛡" }))
        );
      }
    } catch {
      setError("Failed to load avatars.");
    } finally {
      setLoading(false);
    }
  }, [accessToken, headers]);

  useEffect(() => { void load(); }, [load]);

  function triggerUpload(slot: Slot) {
    pendingSlot.current = slot;
    fileInputRef.current?.click();
  }

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    const slot = pendingSlot.current;
    e.target.value = "";
    if (!file || !slot) return;

    const id = keyOf(slot.type, slot.key);
    setBusy(id);
    setError(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("type", slot.type);
      fd.append("key", slot.key);
      const res = await fetch("/api/admin/avatars/upload", { method: "POST", headers: headers(), body: fd });
      const j = await res.json() as { success: boolean; url?: string; error?: string };
      if (j.success && j.url) {
        setRows((prev) => ({ ...prev, [id]: j.url! }));
      } else {
        setError(j.error ?? "Upload failed.");
      }
    } catch {
      setError("Upload failed.");
    } finally {
      setBusy(null);
      pendingSlot.current = null;
    }
  }

  async function handleDelete(slot: Slot) {
    const id = keyOf(slot.type, slot.key);
    if (!confirm(`Remove the ${slot.label} avatar?`)) return;
    setBusy(id);
    try {
      await fetch(`/api/admin/avatars?type=${slot.type}&key=${slot.key}`, { method: "DELETE", headers: headers() });
      setRows((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
    } catch {
      setError("Delete failed.");
    } finally {
      setBusy(null);
    }
  }

  function renderGroup(title: string, slots: Slot[], accent: string) {
    return (
      <div className="space-y-3">
        <h3 className="text-[11px] font-black uppercase tracking-widest" style={{ color: accent }}>{title}</h3>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
          {slots.map((slot) => {
            const id  = keyOf(slot.type, slot.key);
            const url = rows[id];
            const isBusy = busy === id;
            return (
              <div key={id} className="flex flex-col items-center gap-2 rounded-2xl border border-white/[0.07] bg-zinc-950/70 p-3">
                <div className="relative h-16 w-16">
                  {url ? (
                    <img src={url} alt={slot.label} className="h-full w-full rounded-full object-cover object-top" />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center rounded-full border border-white/10 bg-white/5">
                      <UserCircle className="h-7 w-7 text-zinc-600" />
                    </div>
                  )}
                  {isBusy && (
                    <div className="absolute inset-0 flex items-center justify-center rounded-full bg-black/60">
                      <Loader2 className="h-4 w-4 animate-spin text-purple-300" />
                    </div>
                  )}
                </div>
                <p className="text-center text-[11px] font-bold text-white/70 leading-none">
                  <span className="me-1">{slot.emoji}</span>{slot.label}
                </p>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => triggerUpload(slot)}
                    disabled={isBusy}
                    title={url ? "Replace avatar" : "Upload avatar"}
                    className="flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-[10px] font-bold text-zinc-300 transition-all hover:bg-white/10 disabled:opacity-50"
                  >
                    <Upload className="h-3 w-3" />
                    {url ? "Replace" : "Upload"}
                  </button>
                  {url && (
                    <button
                      type="button"
                      onClick={() => { void handleDelete(slot); }}
                      disabled={isBusy}
                      title="Remove avatar"
                      className="rounded-lg border border-red-500/20 bg-red-500/5 p-1.5 text-red-400 transition-all hover:bg-red-500/15 disabled:opacity-50"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <motion.section
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-5 rounded-3xl border border-white/[0.08] bg-zinc-950/40 p-5"
    >
      <div className="flex items-center gap-3">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-fuchsia-500/25 bg-fuchsia-500/10">
          <ImageIcon className="h-4 w-4 text-fuchsia-300" />
        </div>
        <div>
          <h2 className="text-base font-black">Avatar Manager</h2>
          <p className="text-[11px] text-zinc-600">
            Upload one base avatar per Role / VIP tier / Loyalty level. Applied automatically — priority: Role → VIP → Loyalty.
          </p>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-500/25 bg-red-500/10 px-4 py-2.5 text-sm text-red-300">{error}</div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-10 text-zinc-500">
          <Loader2 className="h-6 w-6 animate-spin" />
        </div>
      ) : (
        <div className="space-y-6">
          {renderGroup("Roles",          roleSlots,   "#c084fc")}
          {renderGroup("VIP Tiers",      VIP_SLOTS,   "#fbbf24")}
          {renderGroup("Loyalty Levels", LEVEL_SLOTS, "#60a5fa")}
        </div>
      )}

      <input
        ref={fileInputRef}
        type="file"
        className="hidden"
        accept=".png,.webp,.gif,.apng,.jpg,.jpeg"
        onChange={handleFile}
      />
    </motion.section>
  );
}
