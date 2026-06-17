"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Award,
  CheckCircle,
  ChevronDown,
  Edit2,
  Frame,
  Loader2,
  Plus,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { useAuth } from "../../../components/auth/AuthProvider";
import AvatarAssignmentsManager from "../../../components/admin/AvatarAssignmentsManager";

// ─── Types ────────────────────────────────────────────────────────────────────

type FrameDef = {
  id: number;
  name: string;
  slug: string;
  description: string | null;
  image_url: string | null;
  preview_url: string | null;
  frame_type: "static" | "animated";
  category: string;
  rarity: "common" | "rare" | "epic" | "legendary";
  is_active: boolean;
  sort_order: number;
  created_at: string;
};

type FrameAssignment = {
  id: number;
  frame_id: number;
  assignment_type: "loyalty" | "vip" | "role";
  assignment_key: string;
  frames?: {
    id: number;
    name: string;
    slug: string;
    rarity: string;
    is_active: boolean;
  };
};

// ─── Constants ────────────────────────────────────────────────────────────────

const RARITY_CLZ: Record<string, string> = {
  common:    "border-zinc-500/30 bg-zinc-500/10 text-zinc-300",
  rare:      "border-blue-500/30 bg-blue-500/10 text-blue-300",
  epic:      "border-purple-500/30 bg-purple-500/15 text-purple-200",
  legendary: "border-amber-500/30 bg-amber-500/15 text-amber-200",
};

// VIP / loyalty keys are canonical; role keys are loaded dynamically from the DB
// so newly-created roles appear here automatically.
const ASSIGNMENT_KEYS: Record<string, string[]> = {
  vip:     ["silver","gold","platinum","diamond"],
  loyalty: ["bronze","silver","gold","platinum","diamond"],
};

// ─── Component ────────────────────────────────────────────────────────────────

export default function FramesPage() {
  const { accessToken } = useAuth();

  const [frames,      setFrames]      = useState<FrameDef[]>([]);
  const [assignments, setAssignments] = useState<FrameAssignment[]>([]);
  const [roleKeys,    setRoleKeys]    = useState<string[]>([]);   // dynamic role slugs from DB
  const [loading,     setLoading]     = useState(true);
  const [error,       setError]       = useState<string | null>(null);

  // Create-frame modal
  const [showCreate, setShowCreate] = useState(false);
  const [creating,   setCreating]   = useState(false);
  const [createName, setCreateName] = useState("");
  const [createSlug, setCreateSlug] = useState("");
  const [createDesc, setCreateDesc] = useState("");
  const [createRarity,    setCreateRarity]    = useState<"common"|"rare"|"epic"|"legendary">("common");
  const [createFrameType, setCreateFrameType] = useState<"static"|"animated">("static");
  const [createCategory,  setCreateCategory]  = useState("special");

  // Edit frame (inline)
  const [editingId,   setEditingId]   = useState<number | null>(null);
  const [editName,    setEditName]    = useState("");
  const [editSaving,  setEditSaving]  = useState(false);

  // Upload
  const [uploadingId,   setUploadingId]   = useState<number | null>(null);
  const [uploadSlot,    setUploadSlot]    = useState<"image"|"preview">("image");
  const [uploadProgress, setUploadProgress] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Assignment modal
  const [showAssign, setShowAssign]   = useState(false);
  const [asnFrameId, setAsnFrameId]   = useState<number | "">("");
  const [asnType,    setAsnType]      = useState<"loyalty"|"vip"|"role">("role");
  const [asnKey,     setAsnKey]       = useState("");
  const [asnSaving,  setAsnSaving]    = useState(false);
  const [asnError,   setAsnError]     = useState<string | null>(null);

  const headers = useCallback(
    () => ({ Authorization: `Bearer ${accessToken ?? ""}` }),
    [accessToken]
  );

  // ── Fetchers ──────────────────────────────────────────────────────────────

  const loadAll = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setError(null);
    try {
      const [fRes, aRes, rRes] = await Promise.all([
        fetch("/api/admin/frames",        { headers: headers() }),
        fetch("/api/admin/frames/assign", { headers: headers() }),
        fetch("/api/admin/roles",         { headers: headers() }),
      ]);
      const fJson = await fRes.json() as { success: boolean; data?: FrameDef[] };
      const aJson = await aRes.json() as { success: boolean; data?: FrameAssignment[] };
      const rJson = await rRes.json() as { success: boolean; data?: Array<{ slug: string }> };
      if (fJson.success) setFrames(fJson.data ?? []);
      if (aJson.success) setAssignments(aJson.data ?? []);
      if (rJson.success) setRoleKeys((rJson.data ?? []).map((r) => r.slug).filter((s) => s !== "user"));
    } catch {
      setError("Failed to load frames.");
    } finally {
      setLoading(false);
    }
  }, [accessToken, headers]);

  useEffect(() => { void loadAll(); }, [loadAll]);

  // ── Handlers ──────────────────────────────────────────────────────────────

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!createName.trim() || !createSlug.trim()) return;
    setCreating(true);
    const res = await fetch("/api/admin/frames", {
      method: "POST",
      headers: { ...headers(), "Content-Type": "application/json" },
      body: JSON.stringify({ name: createName, slug: createSlug, description: createDesc,
                             rarity: createRarity, frame_type: createFrameType, category: createCategory }),
    });
    const j = await res.json() as { success: boolean; error?: string };
    if (j.success) {
      setShowCreate(false);
      setCreateName(""); setCreateSlug(""); setCreateDesc("");
      await loadAll();
    } else {
      setError(j.error ?? "Failed to create frame");
    }
    setCreating(false);
  }

  async function handleToggleActive(frame: FrameDef) {
    await fetch(`/api/admin/frames/${frame.id}`, {
      method: "PATCH",
      headers: { ...headers(), "Content-Type": "application/json" },
      body: JSON.stringify({ is_active: !frame.is_active }),
    });
    setFrames((prev) => prev.map((f) => f.id === frame.id ? { ...f, is_active: !f.is_active } : f));
  }

  async function handleDelete(id: number) {
    if (!confirm("Delete this frame? This cannot be undone.")) return;
    await fetch(`/api/admin/frames/${id}`, { method: "DELETE", headers: headers() });
    setFrames((prev) => prev.filter((f) => f.id !== id));
    setAssignments((prev) => prev.filter((a) => a.frame_id !== id));
  }

  async function handleEditSave(id: number) {
    setEditSaving(true);
    await fetch(`/api/admin/frames/${id}`, {
      method: "PATCH",
      headers: { ...headers(), "Content-Type": "application/json" },
      body: JSON.stringify({ name: editName }),
    });
    setFrames((prev) => prev.map((f) => f.id === id ? { ...f, name: editName } : f));
    setEditingId(null);
    setEditSaving(false);
  }

  async function handleUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || uploadingId === null) return;
    setUploadProgress("Uploading…");
    const fd = new FormData();
    fd.append("file", file);
    fd.append("slot", uploadSlot);
    const res = await fetch(`/api/admin/frames/${uploadingId}/upload`, {
      method: "POST",
      headers: headers(),
      body: fd,
    });
    const j = await res.json() as { success: boolean; url?: string; error?: string };
    if (j.success && j.url) {
      setFrames((prev) => prev.map((f) => f.id === uploadingId
        ? { ...f, [uploadSlot === "preview" ? "preview_url" : "image_url"]: j.url! }
        : f
      ));
      setUploadProgress("Uploaded ✓");
    } else {
      setUploadProgress(j.error ?? "Upload failed");
    }
    e.target.value = "";
    setTimeout(() => { setUploadProgress(null); setUploadingId(null); }, 2000);
  }

  async function handleAssign(e: React.FormEvent) {
    e.preventDefault();
    if (!asnFrameId || !asnKey.trim()) return;
    setAsnSaving(true); setAsnError(null);
    const res = await fetch("/api/admin/frames/assign", {
      method: "POST",
      headers: { ...headers(), "Content-Type": "application/json" },
      body: JSON.stringify({ frame_id: asnFrameId, assignment_type: asnType, assignment_key: asnKey }),
    });
    const j = await res.json() as { success: boolean; error?: string };
    if (j.success) {
      setShowAssign(false);
      setAsnKey(""); setAsnFrameId("");
      await loadAll();
    } else {
      setAsnError(j.error ?? "Failed to create assignment");
    }
    setAsnSaving(false);
  }

  async function handleDeleteAssignment(id: number) {
    await fetch(`/api/admin/frames/assign?id=${id}`, { method: "DELETE", headers: headers() });
    setAssignments((prev) => prev.filter((a) => a.id !== id));
  }

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="space-y-6">

      {/* Page header */}
      <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }}>
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl border border-purple-500/25 bg-purple-500/10">
              <Frame className="h-5 w-5 text-purple-300" />
            </div>
            <div>
              <h1 className="text-lg font-black">Frame Manager</h1>
              <p className="text-[11px] text-zinc-600">Upload and manage avatar frames. All artwork must be uploaded by administrators.</p>
            </div>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setShowAssign(true)}
              className="flex items-center gap-2 rounded-xl border border-purple-500/25 bg-purple-500/10 px-3 py-2 text-xs font-semibold text-purple-200 hover:bg-purple-500/20 transition-all"
            >
              <Award className="h-3.5 w-3.5" />
              Assign Rules
            </button>
            <button
              type="button"
              onClick={() => setShowCreate(true)}
              className="flex items-center gap-2 rounded-xl border border-purple-400/30 bg-purple-500/15 px-3 py-2 text-xs font-semibold text-white shadow-[0_0_20px_rgba(168,85,247,0.18)] hover:bg-purple-500/25 transition-all"
            >
              <Plus className="h-3.5 w-3.5" />
              New Frame
            </button>
          </div>
        </div>
      </motion.div>

      {error && (
        <div className="rounded-xl border border-red-500/25 bg-red-500/10 px-4 py-3 text-sm text-red-300">{error}</div>
      )}

      {/* Frames grid */}
      {loading ? (
        <div className="flex items-center justify-center py-16 text-zinc-500">
          <Loader2 className="h-6 w-6 animate-spin" />
        </div>
      ) : frames.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-3 py-16 text-zinc-500">
          <Frame className="h-10 w-10 opacity-30" />
          <p className="text-sm">No frames yet. Create your first frame to get started.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {frames.map((frame, i) => (
            <motion.div
              key={frame.id}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.04 }}
              className="group relative rounded-2xl border border-white/[0.08] bg-zinc-950/80 p-4 backdrop-blur-sm transition-all hover:border-purple-500/20"
            >
              {/* Rarity badge */}
              <span className={`absolute right-3 top-3 rounded-full border px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider ${RARITY_CLZ[frame.rarity] ?? ""}`}>
                {frame.rarity}
              </span>

              {/* Preview */}
              <div className="relative mx-auto mb-3 h-24 w-24">
                {frame.image_url ? (
                  <img
                    src={frame.image_url}
                    alt={frame.name}
                    className="h-full w-full rounded-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center rounded-full border border-white/10 bg-white/5">
                    <Frame className="h-8 w-8 text-zinc-600" />
                  </div>
                )}
                {!frame.is_active && (
                  <div className="absolute inset-0 flex items-center justify-center rounded-full bg-black/60">
                    <span className="text-[9px] font-black uppercase text-zinc-400">OFF</span>
                  </div>
                )}
              </div>

              {/* Name */}
              <div className="mb-3 min-h-[2rem]">
                {editingId === frame.id ? (
                  <div className="flex gap-1.5">
                    <input
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      className="min-w-0 flex-1 rounded-lg border border-purple-500/30 bg-zinc-900 px-2 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-purple-500/50"
                      autoFocus
                    />
                    <button
                      type="button"
                      onClick={() => { void handleEditSave(frame.id); }}
                      disabled={editSaving}
                      className="rounded-lg border border-green-500/30 bg-green-500/10 px-2 py-1 text-[10px] font-bold text-green-300 hover:bg-green-500/20 disabled:opacity-50"
                    >
                      {editSaving ? <Loader2 className="h-3 w-3 animate-spin" /> : <CheckCircle className="h-3 w-3" />}
                    </button>
                    <button type="button" onClick={() => setEditingId(null)} className="rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-[10px] text-zinc-400 hover:bg-white/10">
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                ) : (
                  <p className="text-center text-sm font-bold text-white">{frame.name}</p>
                )}
                <p className="mt-0.5 text-center text-[10px] text-zinc-600">{frame.slug}</p>
              </div>

              {/* Actions row */}
              <div className="flex items-center justify-center gap-1.5">
                {/* Toggle active */}
                <button
                  type="button"
                  onClick={() => { void handleToggleActive(frame); }}
                  className={`rounded-lg border px-2 py-1 text-[9px] font-black uppercase transition-all ${
                    frame.is_active
                      ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20"
                      : "border-zinc-700/40 bg-zinc-800/40 text-zinc-500 hover:bg-zinc-700/40"
                  }`}
                >
                  {frame.is_active ? "Active" : "Inactive"}
                </button>

                {/* Upload image */}
                <button
                  type="button"
                  onClick={() => { setUploadingId(frame.id); setUploadSlot("image"); fileInputRef.current?.click(); }}
                  className="rounded-lg border border-white/10 bg-white/5 p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white transition-all"
                  title="Upload frame image"
                >
                  <Upload className="h-3 w-3" />
                </button>

                {/* Edit name */}
                <button
                  type="button"
                  onClick={() => { setEditingId(frame.id); setEditName(frame.name); }}
                  className="rounded-lg border border-white/10 bg-white/5 p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white transition-all"
                  title="Edit name"
                >
                  <Edit2 className="h-3 w-3" />
                </button>

                {/* Delete */}
                <button
                  type="button"
                  onClick={() => { void handleDelete(frame.id); }}
                  className="rounded-lg border border-red-500/20 bg-red-500/5 p-1.5 text-red-400 hover:bg-red-500/15 transition-all"
                  title="Delete frame"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>

              {uploadingId === frame.id && uploadProgress && (
                <p className="mt-2 text-center text-[9px] text-purple-300">{uploadProgress}</p>
              )}

              {/* Animated type tag */}
              {frame.frame_type === "animated" && (
                <p className="mt-1.5 text-center text-[9px] font-semibold text-amber-400/70">✦ Animated</p>
              )}
            </motion.div>
          ))}
        </div>
      )}

      {/* Hidden file input */}
      <input ref={fileInputRef} type="file" className="hidden" accept=".png,.webp,.gif,.apng" onChange={handleUpload} />

      {/* ── Assignment rules section ──────────────────────────────────────── */}
      {assignments.length > 0 && (
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-3">
          <h2 className="text-sm font-bold text-zinc-400">Assignment Rules</h2>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {assignments.map((a) => (
              <div key={a.id} className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <span className={`rounded-full border px-2 py-0.5 text-[9px] font-bold uppercase ${
                    a.assignment_type === "role"    ? "border-purple-500/30 bg-purple-500/10 text-purple-300" :
                    a.assignment_type === "vip"     ? "border-amber-500/30 bg-amber-500/10 text-amber-300" :
                    "border-blue-500/30 bg-blue-500/10 text-blue-300"
                  }`}>{a.assignment_type}</span>
                  <span className="ml-2 text-xs text-zinc-300">{a.assignment_key}</span>
                  {a.frames && (
                    <span className="ml-2 text-[10px] text-zinc-600">→ {a.frames.name}</span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => { void handleDeleteAssignment(a.id); }}
                  className="shrink-0 rounded-lg border border-red-500/15 bg-red-500/5 p-1 text-red-400 hover:bg-red-500/15 transition-all"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>
        </motion.div>
      )}

      {/* ── Avatar Manager (role / vip / loyalty base avatars) ───────────── */}
      <AvatarAssignmentsManager />

      {/* ── Create frame modal ───────────────────────────────────────────── */}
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
                <h2 className="text-base font-black">New Frame</h2>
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
                    placeholder="Golden Crown"
                    className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-purple-500/50"
                    required
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-zinc-400">Slug <span className="text-red-400">*</span></label>
                  <input
                    value={createSlug}
                    onChange={(e) => setCreateSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""))}
                    placeholder="golden-crown"
                    className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-sm font-mono focus:outline-none focus:ring-1 focus:ring-purple-500/50"
                    required
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-zinc-400">Description</label>
                  <input
                    value={createDesc}
                    onChange={(e) => setCreateDesc(e.target.value)}
                    placeholder="Optional description"
                    className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-purple-500/50"
                  />
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-zinc-400">Rarity</label>
                    <select value={createRarity} onChange={(e) => setCreateRarity(e.target.value as "common"|"rare"|"epic"|"legendary")}
                      className="w-full rounded-xl border border-white/10 bg-zinc-950 px-2 py-2 text-xs focus:outline-none">
                      <option value="common">Common</option>
                      <option value="rare">Rare</option>
                      <option value="epic">Epic</option>
                      <option value="legendary">Legendary</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-zinc-400">Type</label>
                    <select value={createFrameType} onChange={(e) => setCreateFrameType(e.target.value as "static"|"animated")}
                      className="w-full rounded-xl border border-white/10 bg-zinc-950 px-2 py-2 text-xs focus:outline-none">
                      <option value="static">Static</option>
                      <option value="animated">Animated</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-zinc-400">Category</label>
                    <select value={createCategory} onChange={(e) => setCreateCategory(e.target.value)}
                      className="w-full rounded-xl border border-white/10 bg-zinc-950 px-2 py-2 text-xs focus:outline-none">
                      <option value="special">Special</option>
                      <option value="seasonal">Seasonal</option>
                      <option value="loyalty">Loyalty</option>
                      <option value="vip">VIP</option>
                      <option value="role">Role</option>
                      <option value="event">Event</option>
                    </select>
                  </div>
                </div>
                <p className="text-[10px] text-zinc-600">Upload the actual frame image after creating. PNG, WEBP, GIF, APNG — max 5 MB.</p>
                <button
                  type="submit"
                  disabled={creating}
                  className="w-full rounded-xl border border-purple-400/30 bg-purple-500/15 py-2.5 text-sm font-bold text-white shadow-[0_0_20px_rgba(168,85,247,0.15)] hover:bg-purple-500/25 disabled:opacity-50 transition-all"
                >
                  {creating ? <Loader2 className="mx-auto h-4 w-4 animate-spin" /> : "Create Frame"}
                </button>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Assign rule modal ────────────────────────────────────────────── */}
      <AnimatePresence>
        {showAssign && (
          <motion.div
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
            onClick={(e) => { if (e.target === e.currentTarget) setShowAssign(false); }}
          >
            <motion.div
              initial={{ scale: 0.92, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.92, opacity: 0 }}
              className="w-full max-w-sm rounded-2xl border border-white/[0.1] bg-zinc-900 p-6 shadow-2xl"
            >
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-base font-black">Assign Frame to Rule</h2>
                <button type="button" onClick={() => setShowAssign(false)} className="rounded-xl border border-white/10 bg-white/5 p-2 text-zinc-400 hover:text-white">
                  <X className="h-4 w-4" />
                </button>
              </div>
              {asnError && (
                <div className="mb-3 rounded-xl border border-red-500/25 bg-red-500/10 px-3 py-2 text-xs text-red-300">{asnError}</div>
              )}
              <form onSubmit={(e) => { void handleAssign(e); }} className="space-y-3">
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-zinc-400">Frame</label>
                  <select value={asnFrameId} onChange={(e) => setAsnFrameId(Number(e.target.value))}
                    className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-sm focus:outline-none" required>
                    <option value="">Select frame…</option>
                    {frames.filter((f) => f.is_active).map((f) => (
                      <option key={f.id} value={f.id}>{f.name} ({f.rarity})</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-zinc-400">Type</label>
                  <div className="flex gap-2">
                    {(["role","vip","loyalty"] as const).map((t) => (
                      <button key={t} type="button" onClick={() => { setAsnType(t); setAsnKey(""); }}
                        className={`flex-1 rounded-xl border py-1.5 text-xs font-bold transition-all ${
                          asnType === t
                            ? "border-purple-400/35 bg-purple-500/15 text-white"
                            : "border-white/10 bg-white/5 text-zinc-400 hover:text-zinc-200"
                        }`}>
                        {t}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-semibold text-zinc-400">Key</label>
                  <select value={asnKey} onChange={(e) => setAsnKey(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-sm focus:outline-none" required>
                    <option value="">Select key…</option>
                    {(asnType === "role" ? roleKeys : (ASSIGNMENT_KEYS[asnType] ?? [])).map((k) => (
                      <option key={k} value={k}>{k}</option>
                    ))}
                  </select>
                  <p className="mt-1 text-[10px] text-zinc-600">
                    {asnType === "role" ? "Assigns to users with this staff role." :
                     asnType === "vip"  ? "Assigns to users at this VIP tier."    :
                     "Assigns to users at this loyalty level."}
                  </p>
                </div>
                <button
                  type="submit" disabled={asnSaving}
                  className="w-full rounded-xl border border-purple-400/30 bg-purple-500/15 py-2.5 text-sm font-bold text-white hover:bg-purple-500/25 disabled:opacity-50 transition-all"
                >
                  {asnSaving ? <Loader2 className="mx-auto h-4 w-4 animate-spin" /> : "Save Assignment"}
                </button>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

    </div>
  );
}
