"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Award, CheckCircle, Edit2, Loader2, Plus, Trash2, Upload, X } from "lucide-react";
import { useAuth } from "../../../components/auth/AuthProvider";

// ─── Types ────────────────────────────────────────────────────────────────────

type BadgeDef = {
  id: number;
  name: string;
  slug: string;
  icon_url: string | null;
  description: string | null;
  color: string;
  is_active: boolean;
  created_at: string;
};

// ─── Component ────────────────────────────────────────────────────────────────

export default function BadgesPage() {
  const { accessToken } = useAuth();

  const [badges,  setBadges]  = useState<BadgeDef[]>([]);
  const [loading, setLoading] = useState(true);
  const [error,   setError]   = useState<string | null>(null);

  // Create modal
  const [showCreate, setShowCreate] = useState(false);
  const [creating,   setCreating]   = useState(false);
  const [createName, setCreateName] = useState("");
  const [createSlug, setCreateSlug] = useState("");
  const [createDesc, setCreateDesc] = useState("");
  const [createColor, setCreateColor] = useState("#6366f1");

  // Edit inline
  const [editingId,  setEditingId]  = useState<number | null>(null);
  const [editName,   setEditName]   = useState("");
  const [editColor,  setEditColor]  = useState("#6366f1");
  const [editSaving, setEditSaving] = useState(false);

  // Upload
  const [uploadingId,    setUploadingId]    = useState<number | null>(null);
  const [uploadProgress, setUploadProgress] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const headers = useCallback(
    () => ({ Authorization: `Bearer ${accessToken ?? ""}` }),
    [accessToken]
  );

  const loadBadges = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/badges", { headers: headers() });
      const j = await res.json() as { success: boolean; data?: BadgeDef[] };
      if (j.success) setBadges(j.data ?? []);
    } catch {
      setError("Failed to load badges.");
    } finally {
      setLoading(false);
    }
  }, [accessToken, headers]);

  useEffect(() => { void loadBadges(); }, [loadBadges]);

  // ── Handlers ──────────────────────────────────────────────────────────────

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!createName.trim() || !createSlug.trim()) return;
    setCreating(true);
    const res = await fetch("/api/admin/badges", {
      method: "POST",
      headers: { ...headers(), "Content-Type": "application/json" },
      body: JSON.stringify({ name: createName, slug: createSlug, description: createDesc, color: createColor }),
    });
    const j = await res.json() as { success: boolean; error?: string };
    if (j.success) {
      setShowCreate(false);
      setCreateName(""); setCreateSlug(""); setCreateDesc(""); setCreateColor("#6366f1");
      await loadBadges();
    } else {
      setError(j.error ?? "Failed to create badge");
    }
    setCreating(false);
  }

  async function handleToggleActive(badge: BadgeDef) {
    await fetch(`/api/admin/badges/${badge.id}`, {
      method: "PATCH",
      headers: { ...headers(), "Content-Type": "application/json" },
      body: JSON.stringify({ is_active: !badge.is_active }),
    });
    setBadges((prev) => prev.map((b) => b.id === badge.id ? { ...b, is_active: !b.is_active } : b));
  }

  async function handleDelete(id: number) {
    if (!confirm("Delete this badge? All user assignments will also be removed.")) return;
    await fetch(`/api/admin/badges/${id}`, { method: "DELETE", headers: headers() });
    setBadges((prev) => prev.filter((b) => b.id !== id));
  }

  async function handleEditSave(id: number) {
    setEditSaving(true);
    await fetch(`/api/admin/badges/${id}`, {
      method: "PATCH",
      headers: { ...headers(), "Content-Type": "application/json" },
      body: JSON.stringify({ name: editName, color: editColor }),
    });
    setBadges((prev) => prev.map((b) => b.id === id ? { ...b, name: editName, color: editColor } : b));
    setEditingId(null);
    setEditSaving(false);
  }

  async function handleUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || uploadingId === null) return;
    setUploadProgress("Uploading…");
    const fd = new FormData();
    fd.append("file", file);
    const res = await fetch(`/api/admin/badges/${uploadingId}/upload`, {
      method: "POST",
      headers: headers(),
      body: fd,
    });
    const j = await res.json() as { success: boolean; url?: string; error?: string };
    if (j.success && j.url) {
      setBadges((prev) => prev.map((b) => b.id === uploadingId ? { ...b, icon_url: j.url! } : b));
      setUploadProgress("Uploaded ✓");
    } else {
      setUploadProgress(j.error ?? "Upload failed");
    }
    e.target.value = "";
    setTimeout(() => { setUploadProgress(null); setUploadingId(null); }, 2000);
  }

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="space-y-6">

      {/* Page header */}
      <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }}>
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl border border-purple-500/25 bg-purple-500/10">
              <Award className="h-5 w-5 text-purple-300" />
            </div>
            <div>
              <h1 className="text-lg font-black">Badge Manager</h1>
              <p className="text-[11px] text-zinc-600">Create badges and assign them to users individually from their CRM profile.</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="flex items-center gap-2 rounded-xl border border-purple-400/30 bg-purple-500/15 px-3 py-2 text-xs font-semibold text-white shadow-[0_0_20px_rgba(168,85,247,0.18)] hover:bg-purple-500/25 transition-all"
          >
            <Plus className="h-3.5 w-3.5" />
            New Badge
          </button>
        </div>
      </motion.div>

      {error && (
        <div className="rounded-xl border border-red-500/25 bg-red-500/10 px-4 py-3 text-sm text-red-300">{error}</div>
      )}

      {/* Badges grid */}
      {loading ? (
        <div className="flex items-center justify-center py-16 text-zinc-500">
          <Loader2 className="h-6 w-6 animate-spin" />
        </div>
      ) : badges.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-3 py-16 text-zinc-500">
          <Award className="h-10 w-10 opacity-30" />
          <p className="text-sm">No badges yet. Create your first badge to get started.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {badges.map((badge, i) => (
            <motion.div
              key={badge.id}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.04 }}
              className="group relative rounded-2xl border border-white/[0.08] bg-zinc-950/80 p-4 backdrop-blur-sm transition-all hover:border-purple-500/20"
            >
              {/* Icon preview */}
              <div className="relative mx-auto mb-3 flex h-16 w-16 items-center justify-center">
                {badge.icon_url ? (
                  <img
                    src={badge.icon_url}
                    alt={badge.name}
                    className="h-full w-full object-contain"
                  />
                ) : (
                  <div
                    className="flex h-full w-full items-center justify-center rounded-full border"
                    style={{ borderColor: badge.color + "55", backgroundColor: badge.color + "22" }}
                  >
                    <Award className="h-7 w-7" style={{ color: badge.color }} />
                  </div>
                )}
                {!badge.is_active && (
                  <div className="absolute inset-0 flex items-center justify-center rounded-full bg-black/60">
                    <span className="text-[9px] font-black uppercase text-zinc-400">OFF</span>
                  </div>
                )}
              </div>

              {/* Color swatch */}
              <div className="mb-2 flex justify-center">
                <span
                  className="h-3 w-12 rounded-full"
                  style={{ backgroundColor: badge.color }}
                />
              </div>

              {/* Name / edit */}
              <div className="mb-3 min-h-[2rem]">
                {editingId === badge.id ? (
                  <div className="space-y-2">
                    <input
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      className="w-full rounded-lg border border-purple-500/30 bg-zinc-900 px-2 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-purple-500/50"
                      autoFocus
                    />
                    <div className="flex items-center gap-2">
                      <label className="text-[10px] text-zinc-500">Color</label>
                      <input type="color" value={editColor} onChange={(e) => setEditColor(e.target.value)} className="h-5 w-10 cursor-pointer rounded border border-white/10 bg-transparent" />
                    </div>
                    <div className="flex gap-1.5">
                      <button type="button" onClick={() => { void handleEditSave(badge.id); }} disabled={editSaving}
                        className="flex-1 rounded-lg border border-green-500/30 bg-green-500/10 py-1 text-[10px] font-bold text-green-300 hover:bg-green-500/20 disabled:opacity-50 flex items-center justify-center">
                        {editSaving ? <Loader2 className="h-3 w-3 animate-spin" /> : <><CheckCircle className="mr-1 h-3 w-3" />Save</>}
                      </button>
                      <button type="button" onClick={() => setEditingId(null)} className="rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-zinc-400 hover:bg-white/10">
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <p className="text-center text-sm font-bold text-white">{badge.name}</p>
                    <p className="mt-0.5 text-center text-[10px] text-zinc-600">{badge.slug}</p>
                  </>
                )}
              </div>

              {editingId !== badge.id && (
                <div className="flex items-center justify-center gap-1.5">
                  {/* Toggle active */}
                  <button
                    type="button"
                    onClick={() => { void handleToggleActive(badge); }}
                    className={`rounded-lg border px-2 py-1 text-[9px] font-black uppercase transition-all ${
                      badge.is_active
                        ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20"
                        : "border-zinc-700/40 bg-zinc-800/40 text-zinc-500 hover:bg-zinc-700/40"
                    }`}
                  >
                    {badge.is_active ? "Active" : "Inactive"}
                  </button>

                  {/* Upload icon */}
                  <button
                    type="button"
                    onClick={() => { setUploadingId(badge.id); fileInputRef.current?.click(); }}
                    className="rounded-lg border border-white/10 bg-white/5 p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white transition-all"
                    title="Upload badge icon"
                  >
                    <Upload className="h-3 w-3" />
                  </button>

                  {/* Edit */}
                  <button
                    type="button"
                    onClick={() => { setEditingId(badge.id); setEditName(badge.name); setEditColor(badge.color); }}
                    className="rounded-lg border border-white/10 bg-white/5 p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white transition-all"
                    title="Edit badge"
                  >
                    <Edit2 className="h-3 w-3" />
                  </button>

                  {/* Delete */}
                  <button
                    type="button"
                    onClick={() => { void handleDelete(badge.id); }}
                    className="rounded-lg border border-red-500/20 bg-red-500/5 p-1.5 text-red-400 hover:bg-red-500/15 transition-all"
                    title="Delete badge"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              )}

              {uploadingId === badge.id && uploadProgress && (
                <p className="mt-2 text-center text-[9px] text-purple-300">{uploadProgress}</p>
              )}

              {badge.description && (
                <p className="mt-2 text-center text-[10px] text-zinc-600 line-clamp-2">{badge.description}</p>
              )}
            </motion.div>
          ))}
        </div>
      )}

      {/* Hidden file input */}
      <input ref={fileInputRef} type="file" className="hidden" accept=".png,.webp,.gif,.apng" onChange={handleUpload} />

      {/* ── Create badge modal ───────────────────────────────────────────── */}
      <AnimatePresence>
        {showCreate && (
          <motion.div
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
            onClick={(e) => { if (e.target === e.currentTarget) setShowCreate(false); }}
          >
            <motion.div
              initial={{ scale: 0.92, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.92, opacity: 0 }}
              className="w-full max-w-md rounded-2xl border border-white/[0.1] bg-zinc-900 p-6 shadow-2xl"
            >
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-base font-black">New Badge</h2>
                <button type="button" onClick={() => setShowCreate(false)} className="rounded-xl border border-white/10 bg-white/5 p-2 text-zinc-400 hover:text-white">
                  <X className="h-4 w-4" />
                </button>
              </div>
              <form onSubmit={(e) => { void handleCreate(e); }} className="space-y-3">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-zinc-400">Name <span className="text-red-400">*</span></label>
                  <input
                    value={createName}
                    onChange={(e) => { setCreateName(e.target.value); setCreateSlug(e.target.value.toLowerCase().replace(/\s+/g, "-").replace(/[^a-z0-9-]/g, "")); }}
                    placeholder="Early Supporter"
                    className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-purple-500/50"
                    required
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-zinc-400">Slug <span className="text-red-400">*</span></label>
                  <input
                    value={createSlug}
                    onChange={(e) => setCreateSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""))}
                    placeholder="early-supporter"
                    className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-sm font-mono focus:outline-none focus:ring-1 focus:ring-purple-500/50"
                    required
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-zinc-400">Description</label>
                  <input
                    value={createDesc}
                    onChange={(e) => setCreateDesc(e.target.value)}
                    placeholder="Awarded to early supporters"
                    className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-purple-500/50"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-zinc-400">Color</label>
                  <div className="flex items-center gap-3">
                    <input type="color" value={createColor} onChange={(e) => setCreateColor(e.target.value)}
                      className="h-8 w-14 cursor-pointer rounded-lg border border-white/10 bg-transparent p-0.5" />
                    <input value={createColor} onChange={(e) => setCreateColor(e.target.value)}
                      placeholder="#6366f1"
                      className="flex-1 rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-sm font-mono focus:outline-none focus:ring-1 focus:ring-purple-500/50" />
                  </div>
                </div>
                <p className="text-[10px] text-zinc-600">Upload the badge icon after creating. PNG, WEBP, GIF, APNG — max 2 MB.</p>
                <button
                  type="submit" disabled={creating}
                  className="w-full rounded-xl border border-purple-400/30 bg-purple-500/15 py-2.5 text-sm font-bold text-white shadow-[0_0_20px_rgba(168,85,247,0.15)] hover:bg-purple-500/25 disabled:opacity-50 transition-all"
                >
                  {creating ? <Loader2 className="mx-auto h-4 w-4 animate-spin" /> : "Create Badge"}
                </button>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

    </div>
  );
}
