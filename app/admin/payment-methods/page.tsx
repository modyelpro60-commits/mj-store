"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronsDown,
  ChevronsUp,
  Copy,
  CreditCard,
  Download,
  ImageIcon,
  Layers,
  LoaderCircle,
  Pencil,
  Plus,
  Power,
  QrCode,
  Receipt,
  Save,
  Sparkles,
  Star,
  Trash2,
  Upload,
  Wallet2,
  X,
} from "lucide-react";
import { useAuth } from "../../../components/auth/AuthProvider";
import { useLanguage } from "../../../lib/i18n/LanguageProvider";
import PaymentAnalyticsPanel from "../../../components/admin/PaymentAnalyticsPanel";
import type {
  PaymentMethod,
  PaymentMethodType,
  PaymentCategory,
  PaymentMethodAccount,
  RotationMode,
  InstructionBlock,
  InstructionBlockType,
} from "../../lib/payment/methods";
import { ROTATION_MODES, INSTRUCTION_BLOCK_TYPES } from "../../lib/payment/methods";

type CategoryWithCount = PaymentCategory & { method_count?: number };

type CategoryEditorState = {
  id: string | null;
  name: string;
  description: string;
  icon: string;
  color: string;
  is_active: boolean;
};

const EMPTY_CATEGORY_EDITOR: CategoryEditorState = {
  id: null,
  name: "",
  description: "",
  icon: "💳",
  color: "#a855f7",
  is_active: true,
};

// ─── Theme palette ──────────────────────────────────────────────────────────
const COLOR_PALETTE = [
  "#a855f7", "#ef4444", "#f59e0b", "#10b981",
  "#3b82f6", "#ec4899", "#06b6d4", "#8b5cf6",
  "#f97316", "#14b8a6", "#eab308", "#6b7280",
];

type EditorState = {
  id: string | null;
  category_id: string;
  name: string;
  slug: string;
  description: string;
  type: PaymentMethodType;
  icon_url: string;
  qr_image_url: string;
  theme_color: string;
  account_label: string;
  account_value: string;
  instructions: string[];
  instruction_blocks: InstructionBlock[];
  requires_receipt: boolean;
  is_active: boolean;
  is_featured: boolean;
  rotation_mode: RotationMode;
  active_account_id: string | null;
};

const EMPTY_EDITOR: EditorState = {
  id: null,
  category_id: "",
  name: "",
  slug: "",
  description: "",
  type: "manual",
  icon_url: "",
  qr_image_url: "",
  theme_color: "#a855f7",
  account_label: "",
  account_value: "",
  instructions: [],
  instruction_blocks: [],
  requires_receipt: true,
  is_active: true,
  is_featured: false,
  rotation_mode: "manual",
  active_account_id: null,
};

// ─── Guard ──────────────────────────────────────────────────────────────────
export default function PaymentMethodsPage() {
  const router = useRouter();
  const { can, isLoading } = useAuth();
  const allowed = can("manage_payment_methods");

  useEffect(() => {
    if (isLoading) return;
    if (!allowed) router.replace("/admin");
  }, [isLoading, allowed, router]);

  if (isLoading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <LoaderCircle className="h-6 w-6 animate-spin text-purple-400" />
      </div>
    );
  }
  if (!allowed) return null;
  return <PaymentMethodsContent />;
}

// ─── Main content ─────────────────────────────────────────────────────────────
function PaymentMethodsContent() {
  const { accessToken } = useAuth();
  const { translate } = useLanguage();

  const [methods, setMethods] = useState<PaymentMethod[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [editor, setEditor] = useState<EditorState | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<PaymentMethod | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Categories
  const [categories, setCategories] = useState<CategoryWithCount[]>([]);
  const [catEditor, setCatEditor] = useState<CategoryEditorState | null>(null);
  const [catSaving, setCatSaving] = useState(false);
  const [catDeleteTarget, setCatDeleteTarget] = useState<CategoryWithCount | null>(null);
  const [catBusyId, setCatBusyId] = useState<string | null>(null);

  // Bulk selection + import/export
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
  const [importing, setImporting] = useState(false);
  const importInputRef = useRef<HTMLInputElement>(null);

  const authHeader = useCallback(
    () => ({ Authorization: `Bearer ${accessToken ?? ""}` }),
    [accessToken]
  );

  const loadCategories = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/payment-categories", { headers: authHeader() });
      const json = await res.json();
      if (json.success) setCategories(json.data ?? []);
    } catch {
      /* non-fatal */
    }
  }, [authHeader]);

  const categoryName = useCallback(
    (id: string | null) => (id ? categories.find((c) => c.id === id)?.name ?? null : null),
    [categories]
  );

  const load = useCallback(async () => {
    // Note: `loading` starts true; we intentionally do NOT setState(true) here
    // so this can be called from an effect without a cascading-render warning.
    try {
      const res = await fetch("/api/admin/payment-methods", { headers: authHeader() });
      const json = await res.json();
      if (json.success) setMethods(json.data ?? []);
      else setError(json.error ?? "Failed to load");
    } catch {
      setError("Failed to load payment methods");
    } finally {
      setLoading(false);
    }
  }, [authHeader]);

  // Initial load — inline async IIFE so no setState runs synchronously in the effect.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [mRes, cRes] = await Promise.all([
          fetch("/api/admin/payment-methods", { headers: authHeader() }),
          fetch("/api/admin/payment-categories", { headers: authHeader() }),
        ]);
        const mJson = await mRes.json();
        const cJson = await cRes.json();
        if (!cancelled) {
          if (mJson.success) setMethods(mJson.data ?? []);
          else setError(mJson.error ?? "Failed to load");
          if (cJson.success) setCategories(cJson.data ?? []);
        }
      } catch {
        if (!cancelled) setError("Failed to load payment methods");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [authHeader]);

  // ── Category CRUD ──
  async function saveCategory() {
    if (!catEditor) return;
    if (catEditor.name.trim().length < 2) { alert("Name must be at least 2 characters"); return; }
    setCatSaving(true);
    try {
      const payload = {
        name: catEditor.name,
        description: catEditor.description,
        icon: catEditor.icon,
        color: catEditor.color,
        is_active: catEditor.is_active,
      };
      const url = catEditor.id
        ? `/api/admin/payment-categories/${catEditor.id}`
        : "/api/admin/payment-categories";
      const res = await fetch(url, {
        method: catEditor.id ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json", ...authHeader() },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error);
      setCatEditor(null);
      await loadCategories();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Save failed");
    } finally {
      setCatSaving(false);
    }
  }

  async function patchCategory(id: string, body: Record<string, unknown>) {
    setCatBusyId(id);
    try {
      await fetch(`/api/admin/payment-categories/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", ...authHeader() },
        body: JSON.stringify(body),
      });
      await loadCategories();
    } catch { /* ignore */ } finally { setCatBusyId(null); }
  }

  async function moveCategory(index: number, dir: -1 | 1) {
    const target = categories[index];
    const swapWith = categories[index + dir];
    if (!target || !swapWith) return;
    setCatBusyId(target.id);
    try {
      await Promise.all([
        fetch(`/api/admin/payment-categories/${target.id}`, {
          method: "PATCH", headers: { "Content-Type": "application/json", ...authHeader() },
          body: JSON.stringify({ sort_order: swapWith.sort_order }),
        }),
        fetch(`/api/admin/payment-categories/${swapWith.id}`, {
          method: "PATCH", headers: { "Content-Type": "application/json", ...authHeader() },
          body: JSON.stringify({ sort_order: target.sort_order }),
        }),
      ]);
      await loadCategories();
    } catch { /* ignore */ } finally { setCatBusyId(null); }
  }

  async function confirmDeleteCategory() {
    if (!catDeleteTarget) return;
    setCatBusyId(catDeleteTarget.id);
    try {
      const res = await fetch(`/api/admin/payment-categories/${catDeleteTarget.id}`, {
        method: "DELETE", headers: authHeader(),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error);
      setCatDeleteTarget(null);
      await Promise.all([loadCategories(), load()]);
    } catch (err) {
      alert(err instanceof Error ? err.message : "Delete failed");
    } finally { setCatBusyId(null); }
  }

  function openCreate() {
    setEditor({ ...EMPTY_EDITOR });
  }

  function openEdit(m: PaymentMethod) {
    setEditor({
      id: m.id,
      category_id: m.category_id ?? "",
      name: m.name,
      slug: m.slug,
      description: m.description ?? "",
      type: m.type,
      icon_url: m.icon_url ?? "",
      qr_image_url: m.qr_image_url ?? "",
      theme_color: m.theme_color,
      account_label: m.account_label ?? "",
      account_value: m.account_value ?? "",
      instructions: [...m.instructions],
      instruction_blocks: m.instruction_blocks.length > 0
        ? m.instruction_blocks.map((b) => ({ ...b }))
        : m.instructions.map((c) => ({ type: "text" as InstructionBlockType, content: c })),
      requires_receipt: m.requires_receipt,
      is_active: m.is_active,
      is_featured: m.is_featured,
      rotation_mode: m.rotation_mode,
      active_account_id: m.active_account_id,
    });
  }

  async function saveEditor() {
    if (!editor) return;
    if (editor.name.trim().length < 2) {
      alert("Name must be at least 2 characters");
      return;
    }
    setSaving(true);
    try {
      const payload = {
        category_id: editor.category_id || null,
        name: editor.name,
        slug: editor.slug,
        description: editor.description,
        type: editor.type,
        icon_url: editor.icon_url,
        qr_image_url: editor.qr_image_url,
        theme_color: editor.theme_color,
        account_label: editor.account_label,
        account_value: editor.account_value,
        instruction_blocks: editor.instruction_blocks.filter((b) => b.content.trim() || b.type === "qr" || b.type === "image"),
        // Keep the legacy string column in sync from text blocks (backward-compat).
        instructions: editor.instruction_blocks.filter((b) => b.type === "text" && b.content.trim()).map((b) => b.content.trim()),
        requires_receipt: editor.requires_receipt,
        is_active: editor.is_active,
        is_featured: editor.is_featured,
        rotation_mode: editor.rotation_mode,
        active_account_id: editor.active_account_id,
      };
      const url = editor.id
        ? `/api/admin/payment-methods/${editor.id}`
        : "/api/admin/payment-methods";
      const res = await fetch(url, {
        method: editor.id ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json", ...authHeader() },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error);
      setEditor(null);
      await load();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Save failed");
    } finally {
      setSaving(false);
    }
  }

  async function duplicate(m: PaymentMethod) {
    setBusyId(m.id);
    try {
      const res = await fetch("/api/admin/payment-methods", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeader() },
        body: JSON.stringify({
          name: `${m.name} (Copy)`,
          category_id: m.category_id,
          description: m.description,
          type: m.type,
          icon_url: m.icon_url,
          qr_image_url: m.qr_image_url,
          theme_color: m.theme_color,
          account_label: m.account_label,
          account_value: m.account_value,
          instructions: m.instructions,
          requires_receipt: m.requires_receipt,
          is_active: false,
          is_featured: false,
        }),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error);
      await load();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Duplicate failed");
    } finally {
      setBusyId(null);
    }
  }

  async function patchMethod(id: string, body: Record<string, unknown>) {
    setBusyId(id);
    try {
      const res = await fetch(`/api/admin/payment-methods/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", ...authHeader() },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error);
      await load();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Update failed");
    } finally {
      setBusyId(null);
    }
  }

  async function toggleActive(m: PaymentMethod) {
    await patchMethod(m.id, { is_active: !m.is_active });
  }

  async function move(index: number, dir: -1 | 1) {
    const target = methods[index];
    const swapWith = methods[index + dir];
    if (!target || !swapWith) return;
    // Swap their sort_order values
    setBusyId(target.id);
    try {
      await Promise.all([
        fetch(`/api/admin/payment-methods/${target.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json", ...authHeader() },
          body: JSON.stringify({ sort_order: swapWith.sort_order }),
        }),
        fetch(`/api/admin/payment-methods/${swapWith.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json", ...authHeader() },
          body: JSON.stringify({ sort_order: target.sort_order }),
        }),
      ]);
      await load();
    } catch {
      /* ignore */
    } finally {
      setBusyId(null);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setBusyId(deleteTarget.id);
    try {
      const res = await fetch(`/api/admin/payment-methods/${deleteTarget.id}`, {
        method: "DELETE",
        headers: authHeader(),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error);
      setDeleteTarget(null);
      await load();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Delete failed");
    } finally {
      setBusyId(null);
    }
  }

  // ── Bulk selection ──
  function toggleSelect(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }
  function clearSelection() { setSelectedIds(new Set()); }

  async function bulkAction(action: "enable" | "disable" | "delete" | "move_category", categoryId?: string | null) {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    if (action === "delete" && !confirm(`Delete ${ids.length} method(s)? This cannot be undone.`)) return;
    setBulkBusy(true);
    try {
      const res = await fetch("/api/admin/payment-methods/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeader() },
        body: JSON.stringify({ action, ids, category_id: categoryId ?? null }),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error);
      clearSelection();
      await load();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Bulk action failed");
    } finally {
      setBulkBusy(false);
    }
  }

  // ── Move to top / bottom ──
  async function moveToEdge(id: string, edge: "top" | "bottom") {
    if (methods.length < 2) return;
    const orders = methods.map((m) => m.sort_order);
    const target = edge === "top" ? Math.min(...orders) - 1 : Math.max(...orders) + 1;
    await patchMethod(id, { sort_order: target });
  }

  // ── Export ── (fetch with auth, then download as a file)
  async function exportData() {
    try {
      const res = await fetch("/api/admin/payment-methods/export", { headers: authHeader() });
      if (!res.ok) throw new Error("Export failed");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `payment-methods-${Date.now()}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      alert(err instanceof Error ? err.message : "Export failed");
    }
  }

  // ── Import ──
  async function importData(file: File) {
    setImporting(true);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const res = await fetch("/api/admin/payment-methods/import", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeader() },
        body: JSON.stringify({ categories: parsed.categories ?? [], methods: parsed.methods ?? [] }),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error);
      alert(`Imported: ${json.imported.methods} methods, ${json.imported.categories} categories, ${json.imported.accounts} accounts.`);
      await Promise.all([load(), loadCategories()]);
    } catch (err) {
      alert(err instanceof Error ? `Import failed: ${err.message}` : "Import failed — invalid JSON?");
    } finally {
      setImporting(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="mb-1 inline-flex items-center gap-2 rounded-full border border-purple-400/20 bg-purple-400/10 px-3 py-1 text-[10px] font-bold uppercase tracking-widest text-purple-300">
            <CreditCard className="h-3 w-3" />
            {translate("admin.pm.badge")}
          </div>
          <h1 className="text-2xl font-black tracking-tight text-white">{translate("admin.pm.title")}</h1>
          <p className="mt-1 text-sm text-zinc-500">{translate("admin.pm.subtitle")}</p>
        </div>
        <div className="flex items-center gap-2">
          <input ref={importInputRef} type="file" accept="application/json,.json" className="hidden"
            onChange={(e) => { const f = e.target.files?.[0]; if (f) importData(f); e.target.value = ""; }} />
          <button type="button" onClick={() => importInputRef.current?.click()} disabled={importing}
            className="flex items-center gap-2 rounded-2xl border border-white/[0.08] bg-white/[0.03] px-3.5 py-2.5 text-sm font-bold text-zinc-300 transition hover:border-purple-400/30 hover:text-purple-300 disabled:opacity-50">
            {importing ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
            {translate("admin.pm.import")}
          </button>
          <button type="button" onClick={exportData}
            className="flex items-center gap-2 rounded-2xl border border-white/[0.08] bg-white/[0.03] px-3.5 py-2.5 text-sm font-bold text-zinc-300 transition hover:border-purple-400/30 hover:text-purple-300">
            <Download className="h-4 w-4" />
            {translate("admin.pm.export")}
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="flex items-center gap-2 rounded-2xl border border-purple-400/30 bg-purple-500/15 px-4 py-2.5 text-sm font-bold text-purple-200 transition-all hover:bg-purple-500/25 hover:shadow-[0_0_20px_rgba(168,85,247,0.2)]"
          >
            <Plus className="h-4 w-4" />
            {translate("admin.pm.create")}
          </button>
        </div>
      </div>

      {/* Bulk action bar */}
      <AnimatePresence>
        {selectedIds.size > 0 && (
          <motion.div
            initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}
            className="flex flex-wrap items-center gap-2 rounded-2xl border border-purple-400/25 bg-purple-500/10 px-4 py-3"
          >
            <span className="text-sm font-bold text-purple-200">{selectedIds.size} {translate("admin.pm.bulk.selected")}</span>
            <div className="flex-1" />
            <button onClick={() => bulkAction("enable")} disabled={bulkBusy}
              className="rounded-xl border border-emerald-400/25 bg-emerald-500/10 px-3 py-1.5 text-xs font-bold text-emerald-300 transition hover:bg-emerald-500/20 disabled:opacity-50">{translate("admin.pm.bulk.enable")}</button>
            <button onClick={() => bulkAction("disable")} disabled={bulkBusy}
              className="rounded-xl border border-zinc-500/25 bg-zinc-700/20 px-3 py-1.5 text-xs font-bold text-zinc-300 transition hover:bg-zinc-700/40 disabled:opacity-50">{translate("admin.pm.bulk.disable")}</button>
            <select onChange={(e) => { if (e.target.value) { bulkAction("move_category", e.target.value === "__none__" ? null : e.target.value); e.target.value = ""; } }}
              disabled={bulkBusy} defaultValue=""
              className="rounded-xl border border-white/[0.1] bg-zinc-900 px-3 py-1.5 text-xs font-bold text-zinc-300 focus:outline-none disabled:opacity-50">
              <option value="" disabled>{translate("admin.pm.bulk.moveTo")}</option>
              <option value="__none__">{translate("admin.pm.f.noCategory")}</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <button onClick={() => bulkAction("delete")} disabled={bulkBusy}
              className="rounded-xl border border-red-500/25 bg-red-500/10 px-3 py-1.5 text-xs font-bold text-red-300 transition hover:bg-red-500/20 disabled:opacity-50">{translate("admin.pm.bulk.delete")}</button>
            <button onClick={clearSelection} className="grid h-7 w-7 place-items-center rounded-lg text-zinc-500 hover:text-white"><X className="h-4 w-4" /></button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Analytics */}
      <PaymentAnalyticsPanel />

      {/* Categories manager */}
      <CategoriesPanel
        categories={categories}
        busyId={catBusyId}
        translate={translate}
        onAdd={() => setCatEditor({ ...EMPTY_CATEGORY_EDITOR })}
        onEdit={(c) => setCatEditor({ id: c.id, name: c.name, description: c.description ?? "", icon: c.icon, color: c.color, is_active: c.is_active })}
        onDelete={(c) => setCatDeleteTarget(c)}
        onToggle={(c) => patchCategory(c.id, { is_active: !c.is_active })}
        onMoveUp={(i) => moveCategory(i, -1)}
        onMoveDown={(i) => moveCategory(i, 1)}
      />

      {/* List */}
      {loading ? (
        <div className="space-y-3">
          {[...Array(3)].map((_, i) => (
            <div key={i} className="h-24 animate-pulse rounded-3xl border border-white/[0.06] bg-white/[0.03]" />
          ))}
        </div>
      ) : error ? (
        <div className="rounded-3xl border border-red-500/20 bg-red-500/10 p-6 text-center text-red-300">{error}</div>
      ) : methods.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-3xl border border-white/[0.06] bg-white/[0.02] py-16 text-center">
          <CreditCard className="h-10 w-10 text-zinc-700" />
          <p className="mt-3 text-sm font-semibold text-zinc-500">{translate("admin.pm.empty")}</p>
        </div>
      ) : (
        <div className="space-y-3">
          <AnimatePresence>
            {methods.map((m, i) => (
              <MethodRow
                key={m.id}
                m={m}
                index={i}
                count={methods.length}
                busy={busyId === m.id}
                categoryName={categoryName(m.category_id)}
                selected={selectedIds.has(m.id)}
                translate={translate}
                onSelect={() => toggleSelect(m.id)}
                onEdit={() => openEdit(m)}
                onDuplicate={() => duplicate(m)}
                onDelete={() => setDeleteTarget(m)}
                onToggle={() => toggleActive(m)}
                onMoveUp={() => move(i, -1)}
                onMoveDown={() => move(i, 1)}
                onMoveTop={() => moveToEdge(m.id, "top")}
                onMoveBottom={() => moveToEdge(m.id, "bottom")}
              />
            ))}
          </AnimatePresence>
        </div>
      )}

      {/* Editor modal */}
      <AnimatePresence>
        {editor && (
          <EditorModal
            editor={editor}
            setEditor={setEditor}
            saving={saving}
            categories={categories}
            onSave={saveEditor}
            onClose={() => setEditor(null)}
            accessToken={accessToken}
            translate={translate}
          />
        )}
      </AnimatePresence>

      {/* Delete confirm */}
      <AnimatePresence>
        {deleteTarget && (
          <motion.div
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-0 z-[120] flex items-center justify-center p-4"
            style={{ background: "rgba(0,0,0,0.78)", backdropFilter: "blur(14px)" }}
            onClick={() => setDeleteTarget(null)}
          >
            <motion.div
              initial={{ scale: 0.93, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.93, opacity: 0 }}
              className="w-full max-w-sm rounded-[2rem] border border-red-500/25 bg-[#0c0c1a] p-6"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border border-red-500/20 bg-red-500/10">
                <Trash2 className="h-5 w-5 text-red-400" />
              </div>
              <h2 className="text-base font-black text-white">{translate("admin.pm.deleteTitle")} &ldquo;{deleteTarget.name}&rdquo;?</h2>
              <p className="mt-2 text-sm text-zinc-400">{translate("admin.pm.deleteConfirm")}</p>
              <div className="mt-5 flex items-center gap-3">
                <button onClick={() => setDeleteTarget(null)} className="flex-1 rounded-xl border border-white/[0.08] py-2.5 text-sm font-semibold text-zinc-400 transition hover:text-white">
                  {translate("admin.pm.cancel")}
                </button>
                <button
                  onClick={confirmDelete}
                  disabled={busyId === deleteTarget.id}
                  className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-red-500/25 bg-red-500/15 py-2.5 text-sm font-bold text-red-300 transition hover:bg-red-500/25 disabled:opacity-40"
                >
                  {busyId === deleteTarget.id ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                  {translate("admin.pm.delete")}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Category editor modal */}
      <AnimatePresence>
        {catEditor && (
          <CategoryEditorModal
            editor={catEditor}
            setEditor={setCatEditor}
            saving={catSaving}
            onSave={saveCategory}
            onClose={() => setCatEditor(null)}
            translate={translate}
          />
        )}
      </AnimatePresence>

      {/* Category delete confirm */}
      <AnimatePresence>
        {catDeleteTarget && (
          <motion.div
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-0 z-[120] flex items-center justify-center p-4"
            style={{ background: "rgba(0,0,0,0.78)", backdropFilter: "blur(14px)" }}
            onClick={() => setCatDeleteTarget(null)}
          >
            <motion.div
              initial={{ scale: 0.93, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.93, opacity: 0 }}
              className="w-full max-w-sm rounded-[2rem] border border-red-500/25 bg-[#0c0c1a] p-6"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border border-red-500/20 bg-red-500/10">
                <Trash2 className="h-5 w-5 text-red-400" />
              </div>
              <h2 className="text-base font-black text-white">{translate("admin.pm.deleteTitle")} &ldquo;{catDeleteTarget.name}&rdquo;?</h2>
              <p className="mt-2 text-sm text-zinc-400">{translate("admin.pm.cat.deleteConfirm")}</p>
              <div className="mt-5 flex items-center gap-3">
                <button onClick={() => setCatDeleteTarget(null)} className="flex-1 rounded-xl border border-white/[0.08] py-2.5 text-sm font-semibold text-zinc-400 transition hover:text-white">
                  {translate("admin.pm.cancel")}
                </button>
                <button
                  onClick={confirmDeleteCategory}
                  disabled={catBusyId === catDeleteTarget.id}
                  className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-red-500/25 bg-red-500/15 py-2.5 text-sm font-bold text-red-300 transition hover:bg-red-500/25 disabled:opacity-40"
                >
                  {catBusyId === catDeleteTarget.id ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                  {translate("admin.pm.delete")}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// ─── Categories panel ─────────────────────────────────────────────────────────
function CategoriesPanel({
  categories, busyId, translate, onAdd, onEdit, onDelete, onToggle, onMoveUp, onMoveDown,
}: {
  categories: CategoryWithCount[];
  busyId: string | null;
  translate: (k: string) => string;
  onAdd: () => void;
  onEdit: (c: CategoryWithCount) => void;
  onDelete: (c: CategoryWithCount) => void;
  onToggle: (c: CategoryWithCount) => void;
  onMoveUp: (i: number) => void;
  onMoveDown: (i: number) => void;
}) {
  function CatIcon({ c }: { c: CategoryWithCount }) {
    if (/^https?:\/\//.test(c.icon)) {
      // eslint-disable-next-line @next/next/no-img-element
      return <img src={c.icon} alt={c.name} className="h-5 w-5 object-contain" />;
    }
    return <span className="text-lg leading-none">{c.icon || "💳"}</span>;
  }
  return (
    <section className="overflow-hidden rounded-3xl border border-white/[0.08] bg-zinc-950/60">
      <div className="flex items-center justify-between border-b border-white/[0.06] px-5 py-3.5">
        <div className="flex items-center gap-2">
          <span className="grid h-7 w-7 place-items-center rounded-lg border border-purple-400/20 bg-purple-500/10 text-purple-300"><Layers className="h-3.5 w-3.5" /></span>
          <p className="text-sm font-black text-white">{translate("admin.pm.cat.title")}</p>
          <span className="rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] font-bold text-zinc-500">{categories.length}</span>
        </div>
        <button onClick={onAdd}
          className="flex items-center gap-1.5 rounded-xl border border-purple-400/30 bg-purple-500/15 px-3 py-1.5 text-xs font-bold text-purple-200 transition hover:bg-purple-500/25">
          <Plus className="h-3.5 w-3.5" /> {translate("admin.pm.cat.add")}
        </button>
      </div>
      {categories.length === 0 ? (
        <p className="px-5 py-6 text-center text-xs text-zinc-600">{translate("admin.pm.cat.empty")}</p>
      ) : (
        <div className="divide-y divide-white/[0.04]">
          {categories.map((c, i) => (
            <div key={c.id} className="flex items-center gap-3 px-5 py-3">
              <div className="flex flex-col gap-0.5">
                <button onClick={() => onMoveUp(i)} disabled={i === 0 || busyId === c.id} className="grid h-5 w-5 place-items-center rounded text-zinc-600 hover:text-white disabled:opacity-20"><ArrowUp className="h-3 w-3" /></button>
                <button onClick={() => onMoveDown(i)} disabled={i === categories.length - 1 || busyId === c.id} className="grid h-5 w-5 place-items-center rounded text-zinc-600 hover:text-white disabled:opacity-20"><ArrowDown className="h-3 w-3" /></button>
              </div>
              <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border" style={{ background: `${c.color}1a`, borderColor: `${c.color}40` }}>
                <CatIcon c={c} />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <p className="truncate text-sm font-bold text-white">{c.name}</p>
                  <span className="rounded-md border border-white/10 bg-white/5 px-1.5 py-0.5 text-[9px] font-mono text-zinc-500">{c.method_count ?? 0} {translate("admin.pm.cat.methods")}</span>
                  {!c.is_active && <span className="rounded-md border border-zinc-600/40 bg-zinc-700/20 px-1.5 py-0.5 text-[9px] font-bold uppercase text-zinc-500">{translate("admin.pm.disabled")}</span>}
                </div>
                {c.description && <p className="truncate text-[11px] text-zinc-600">{c.description}</p>}
              </div>
              <button onClick={() => onToggle(c)} disabled={busyId === c.id} title={c.is_active ? "Disable" : "Enable"}
                className={`grid h-8 w-8 place-items-center rounded-lg border transition disabled:opacity-40 ${c.is_active ? "border-emerald-400/20 bg-emerald-500/10 text-emerald-300" : "border-white/[0.08] text-zinc-500"}`}>
                {busyId === c.id ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <Power className="h-3.5 w-3.5" />}
              </button>
              <button onClick={() => onEdit(c)} className="grid h-8 w-8 place-items-center rounded-lg border border-white/[0.08] text-zinc-400 transition hover:border-purple-400/30 hover:text-purple-300"><Pencil className="h-3.5 w-3.5" /></button>
              <button onClick={() => onDelete(c)} className="grid h-8 w-8 place-items-center rounded-lg border border-white/[0.06] text-zinc-600 transition hover:border-red-400/20 hover:text-red-400"><Trash2 className="h-3.5 w-3.5" /></button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

// ─── Category editor modal ─────────────────────────────────────────────────────
function CategoryEditorModal({
  editor, setEditor, saving, onSave, onClose, translate,
}: {
  editor: CategoryEditorState;
  setEditor: (e: CategoryEditorState) => void;
  saving: boolean;
  onSave: () => void;
  onClose: () => void;
  translate: (k: string) => string;
}) {
  const set = <K extends keyof CategoryEditorState>(k: K, v: CategoryEditorState[K]) => setEditor({ ...editor, [k]: v });
  return (
    <motion.div
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      className="fixed inset-0 z-[121] flex items-center justify-center p-4"
      style={{ background: "rgba(0,0,0,0.8)", backdropFilter: "blur(16px)" }}
      onClick={onClose}
    >
      <motion.div
        initial={{ scale: 0.94, opacity: 0, y: 16 }} animate={{ scale: 1, opacity: 1, y: 0 }} exit={{ scale: 0.94, opacity: 0, y: 16 }}
        transition={{ type: "spring", stiffness: 320, damping: 28 }}
        className="w-full max-w-md rounded-[2rem] border border-white/[0.1] bg-[#0c0c1a] p-6 shadow-[0_0_80px_rgba(168,85,247,0.12)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-5 flex items-center justify-between">
          <h2 className="text-lg font-black text-white">{editor.id ? translate("admin.pm.cat.editTitle") : translate("admin.pm.cat.createTitle")}</h2>
          <button onClick={onClose} className="grid h-8 w-8 place-items-center rounded-xl text-zinc-500 transition hover:bg-white/[0.06] hover:text-white"><X className="h-4 w-4" /></button>
        </div>
        <div className="space-y-4">
          <div>
            <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-zinc-500">{translate("admin.pm.f.name")}</label>
            <input value={editor.name} onChange={(e) => set("name", e.target.value)} placeholder="Crypto" className={inputCls} />
          </div>
          <div>
            <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-zinc-500">{translate("admin.pm.f.description")}</label>
            <input value={editor.description} onChange={(e) => set("description", e.target.value)} placeholder="Cryptocurrency payments" className={inputCls} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-zinc-500">{translate("admin.pm.cat.icon")}</label>
              <input value={editor.icon} onChange={(e) => set("icon", e.target.value)} placeholder="🪙 or image URL" className={inputCls} />
              <p className="mt-1 text-[9px] text-zinc-600">{translate("admin.pm.cat.iconHint")}</p>
            </div>
            <div>
              <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-zinc-500">{translate("admin.pm.f.color")}</label>
              <div className="flex flex-wrap gap-1.5">
                {COLOR_PALETTE.map((c) => (
                  <button key={c} type="button" onClick={() => set("color", c)}
                    className={`h-6 w-6 rounded-lg transition-all ${editor.color === c ? "scale-110 ring-2 ring-white ring-offset-1 ring-offset-[#0c0c1a]" : "opacity-60 hover:opacity-100"}`}
                    style={{ background: c }} />
                ))}
              </div>
            </div>
          </div>
          <button type="button" onClick={() => set("is_active", !editor.is_active)}
            className="flex w-full items-center justify-between rounded-xl border border-white/[0.07] bg-white/[0.02] px-4 py-3 text-left transition hover:border-white/[0.12]">
            <div><p className="text-sm font-bold text-white">{translate("admin.pm.f.active")}</p><p className="text-[11px] text-zinc-600">{translate("admin.pm.cat.activeDesc")}</p></div>
            <span className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${editor.is_active ? "bg-purple-500" : "bg-zinc-700"}`}>
              <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all ${editor.is_active ? "left-[22px]" : "left-0.5"}`} />
            </span>
          </button>
        </div>
        <div className="mt-5 flex items-center justify-end gap-3">
          <button onClick={onClose} className="rounded-xl border border-white/[0.08] px-4 py-2 text-sm font-semibold text-zinc-400 transition hover:text-white">{translate("admin.pm.cancel")}</button>
          <button onClick={onSave} disabled={saving}
            className="flex items-center gap-2 rounded-xl border border-purple-400/30 bg-purple-500/15 px-5 py-2 text-sm font-bold text-purple-200 transition hover:bg-purple-500/25 disabled:opacity-50">
            {saving ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            {translate("admin.pm.save")}
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}

// ─── Method row ───────────────────────────────────────────────────────────────
function MethodRow({
  m, index, count, busy, categoryName, selected, translate, onSelect, onEdit, onDuplicate, onDelete, onToggle, onMoveUp, onMoveDown, onMoveTop, onMoveBottom,
}: {
  m: PaymentMethod;
  index: number;
  count: number;
  busy: boolean;
  categoryName: string | null;
  selected: boolean;
  translate: (k: string) => string;
  onSelect: () => void;
  onEdit: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onToggle: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onMoveTop: () => void;
  onMoveBottom: () => void;
}) {
  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.97 }}
      className="group relative overflow-hidden rounded-3xl border border-white/[0.08] bg-zinc-950/80 p-4 transition-all hover:border-white/[0.14]"
    >
      <div
        className="absolute inset-y-0 left-0 w-1 opacity-80"
        style={{ background: m.theme_color }}
      />
      <div className="flex items-center gap-3 pl-2">
        {/* Bulk select */}
        <button onClick={onSelect} aria-label="Select method"
          className={`grid h-5 w-5 shrink-0 place-items-center rounded-md border transition ${selected ? "border-purple-400 bg-purple-500" : "border-zinc-600 hover:border-zinc-400"}`}>
          {selected && <Check className="h-3.5 w-3.5 text-white" />}
        </button>

        {/* Reorder: top / up / down / bottom */}
        <div className="grid grid-cols-2 gap-0.5">
          <button onClick={onMoveTop} disabled={index === 0 || busy} title="Move to top"
            className="grid h-5 w-5 place-items-center rounded text-zinc-600 transition hover:bg-white/[0.06] hover:text-white disabled:opacity-20">
            <ChevronsUp className="h-3.5 w-3.5" />
          </button>
          <button onClick={onMoveUp} disabled={index === 0 || busy} title="Move up"
            className="grid h-5 w-5 place-items-center rounded text-zinc-600 transition hover:bg-white/[0.06] hover:text-white disabled:opacity-20">
            <ArrowUp className="h-3.5 w-3.5" />
          </button>
          <button onClick={onMoveBottom} disabled={index === count - 1 || busy} title="Move to bottom"
            className="grid h-5 w-5 place-items-center rounded text-zinc-600 transition hover:bg-white/[0.06] hover:text-white disabled:opacity-20">
            <ChevronsDown className="h-3.5 w-3.5" />
          </button>
          <button onClick={onMoveDown} disabled={index === count - 1 || busy} title="Move down"
            className="grid h-5 w-5 place-items-center rounded text-zinc-600 transition hover:bg-white/[0.06] hover:text-white disabled:opacity-20">
            <ArrowDown className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Icon */}
        <div
          className="grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-2xl border"
          style={{ background: `${m.theme_color}1a`, borderColor: `${m.theme_color}40` }}
        >
          {m.icon_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={m.icon_url} alt={m.name} className="h-full w-full object-cover" />
          ) : (
            <CreditCard className="h-5 w-5" style={{ color: m.theme_color }} />
          )}
        </div>

        {/* Info */}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-black text-white">{m.name}</p>
            {m.is_featured && (
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/30 bg-amber-500/10 px-2 py-0.5 text-[9px] font-bold uppercase text-amber-300">
                <Star className="h-2.5 w-2.5" /> {translate("admin.pm.featured")}
              </span>
            )}
            {m.requires_receipt && (
              <span className="inline-flex items-center gap-1 rounded-full border border-blue-400/25 bg-blue-500/10 px-2 py-0.5 text-[9px] font-bold uppercase text-blue-300">
                <Receipt className="h-2.5 w-2.5" /> {translate("admin.pm.receipt")}
              </span>
            )}
            <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[9px] font-bold uppercase ${
              m.is_active
                ? "border-emerald-400/30 bg-emerald-500/10 text-emerald-300"
                : "border-zinc-600/40 bg-zinc-700/20 text-zinc-500"
            }`}>
              {m.is_active ? translate("admin.pm.active") : translate("admin.pm.disabled")}
            </span>
            {categoryName && (
              <span className="inline-flex items-center gap-1 rounded-md border border-purple-400/25 bg-purple-500/10 px-1.5 py-0.5 text-[9px] font-bold text-purple-300">
                <Layers className="h-2.5 w-2.5" /> {categoryName}
              </span>
            )}
            {m.usage_count > 0 && (
              <span className="rounded-md border border-white/10 bg-white/5 px-1.5 py-0.5 text-[9px] font-mono text-zinc-500">
                {m.usage_count} {translate("admin.pm.used")}
              </span>
            )}
            <span className="rounded-md border border-white/10 bg-white/5 px-1.5 py-0.5 text-[9px] font-mono text-zinc-500">
              #{m.sort_order} · {m.type}
            </span>
          </div>
          {m.description && <p className="mt-0.5 truncate text-xs text-zinc-500">{m.description}</p>}
          {m.account_value && (
            <p className="mt-0.5 truncate font-mono text-[11px] text-zinc-600" dir="ltr">
              {m.account_label ? `${m.account_label}: ` : ""}{m.account_value}
            </p>
          )}
        </div>

        {/* Actions */}
        <div className="flex items-center gap-1.5">
          <button onClick={onToggle} disabled={busy} title={m.is_active ? "Disable" : "Enable"}
            className={`grid h-9 w-9 place-items-center rounded-xl border transition disabled:opacity-40 ${
              m.is_active
                ? "border-emerald-400/20 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20"
                : "border-white/[0.08] text-zinc-500 hover:text-white"
            }`}>
            {busy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Power className="h-4 w-4" />}
          </button>
          <button onClick={onEdit} className="rounded-xl border border-white/[0.08] px-3 py-2 text-xs font-bold text-zinc-400 transition hover:border-purple-400/30 hover:bg-purple-500/10 hover:text-purple-300">
            {translate("admin.pm.edit")}
          </button>
          <button onClick={onDuplicate} disabled={busy} title="Duplicate"
            className="grid h-9 w-9 place-items-center rounded-xl border border-white/[0.08] text-zinc-500 transition hover:text-white disabled:opacity-40">
            <Copy className="h-4 w-4" />
          </button>
          <button onClick={onDelete} title="Delete"
            className="grid h-9 w-9 place-items-center rounded-xl border border-white/[0.06] text-zinc-600 transition hover:border-red-400/20 hover:bg-red-500/10 hover:text-red-400">
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </div>
    </motion.div>
  );
}

// ─── Editor modal ─────────────────────────────────────────────────────────────
function EditorModal({
  editor, setEditor, saving, categories, onSave, onClose, accessToken, translate,
}: {
  editor: EditorState;
  setEditor: (e: EditorState) => void;
  saving: boolean;
  categories: CategoryWithCount[];
  onSave: () => void;
  onClose: () => void;
  accessToken: string | null;
  translate: (k: string) => string;
}) {
  const iconInput = useRef<HTMLInputElement>(null);
  const qrInput = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState<"icon" | "qr" | null>(null);

  const set = <K extends keyof EditorState>(key: K, val: EditorState[K]) =>
    setEditor({ ...editor, [key]: val });

  async function upload(file: File, kind: "icon" | "qr") {
    setUploading(kind);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/upload-image", {
        method: "POST",
        headers: { Authorization: `Bearer ${accessToken ?? ""}` },
        body: fd,
      });
      const json = await res.json();
      if (json.success && json.url) {
        set(kind === "icon" ? "icon_url" : "qr_image_url", json.url);
      } else {
        alert(json.error ?? "Upload failed");
      }
    } catch {
      alert("Upload failed");
    } finally {
      setUploading(null);
    }
  }

  // Instruction block builder helpers
  function addBlock() { set("instruction_blocks", [...editor.instruction_blocks, { type: "text", content: "" }]); }
  function updateBlock(i: number, patch: Partial<InstructionBlock>) {
    const next = editor.instruction_blocks.map((b, idx) => (idx === i ? { ...b, ...patch } : b));
    set("instruction_blocks", next);
  }
  function removeBlock(i: number) {
    set("instruction_blocks", editor.instruction_blocks.filter((_, idx) => idx !== i));
  }
  function moveBlock(i: number, dir: -1 | 1) {
    const j = i + dir;
    if (j < 0 || j >= editor.instruction_blocks.length) return;
    const next = [...editor.instruction_blocks];
    [next[i], next[j]] = [next[j], next[i]];
    set("instruction_blocks", next);
  }

  return (
    <motion.div
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
      className="fixed inset-0 z-[120] flex items-end justify-center sm:items-center"
      style={{ background: "rgba(0,0,0,0.78)", backdropFilter: "blur(16px)" }}
      onClick={onClose}
    >
      <motion.div
        initial={{ y: 60, opacity: 0, scale: 0.97 }} animate={{ y: 0, opacity: 1, scale: 1 }} exit={{ y: 40, opacity: 0, scale: 0.97 }}
        transition={{ type: "spring", stiffness: 320, damping: 30 }}
        className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-[2rem] border border-white/[0.1] bg-[#0c0c1a] shadow-[0_0_120px_rgba(168,85,247,0.12)] sm:rounded-[2rem]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between border-b border-white/[0.08] px-6 py-4">
          <div className="flex items-center gap-3">
            <span className="h-3 w-3 rounded-full ring-2 ring-white/10" style={{ background: editor.theme_color }} />
            <h2 className="text-lg font-black text-white">
              {editor.id ? translate("admin.pm.editTitle") : translate("admin.pm.createTitle")}
            </h2>
          </div>
          <div className="flex items-center gap-2">
            <motion.button
              whileHover={{ scale: 1.04 }} whileTap={{ scale: 0.97 }}
              onClick={onSave} disabled={saving}
              className="flex items-center gap-2 rounded-xl border border-purple-400/30 bg-purple-500/15 px-4 py-2 text-sm font-bold text-purple-200 transition hover:bg-purple-500/25 disabled:opacity-50"
            >
              {saving ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
              {translate("admin.pm.save")}
            </motion.button>
            <button onClick={onClose} className="grid h-9 w-9 place-items-center rounded-xl text-zinc-500 transition hover:bg-white/[0.06] hover:text-white">
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-6 overflow-y-auto p-6">
          {/* General */}
          <Section title={translate("admin.pm.section.general")} icon={<Sparkles className="h-3.5 w-3.5" />}>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={translate("admin.pm.f.name")}>
                <input value={editor.name} onChange={(e) => set("name", e.target.value)}
                  placeholder="Bank Transfer" className={inputCls} />
              </Field>
              <Field label={translate("admin.pm.f.slug")}>
                <input value={editor.slug} onChange={(e) => set("slug", e.target.value)}
                  placeholder="auto-generated" className={`${inputCls} font-mono`} />
              </Field>
            </div>
            <Field label={translate("admin.pm.f.description")}>
              <input value={editor.description} onChange={(e) => set("description", e.target.value)}
                placeholder="Transfer to bank account" className={inputCls} />
            </Field>
            <Field label={translate("admin.pm.f.category")}>
              <select value={editor.category_id} onChange={(e) => set("category_id", e.target.value)}
                className={`${inputCls} appearance-none`}>
                <option value="">{translate("admin.pm.f.noCategory")}</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={translate("admin.pm.f.type")}>
                <div className="flex gap-2">
                  {(["manual", "gateway"] as PaymentMethodType[]).map((t) => (
                    <button key={t} type="button" onClick={() => set("type", t)}
                      className={`flex-1 rounded-xl border px-3 py-2 text-xs font-bold capitalize transition ${
                        editor.type === t
                          ? "border-purple-400/40 bg-purple-500/15 text-purple-200"
                          : "border-white/[0.08] text-zinc-500 hover:text-zinc-300"
                      }`}>
                      {t}
                    </button>
                  ))}
                </div>
              </Field>
              <Field label={translate("admin.pm.f.color")}>
                <div className="flex flex-wrap gap-1.5">
                  {COLOR_PALETTE.map((c) => (
                    <button key={c} type="button" onClick={() => set("theme_color", c)}
                      className={`h-7 w-7 rounded-lg transition-all ${editor.theme_color === c ? "scale-110 ring-2 ring-white ring-offset-1 ring-offset-[#0c0c1a]" : "opacity-60 hover:opacity-100"}`}
                      style={{ background: c }} />
                  ))}
                </div>
              </Field>
            </div>
          </Section>

          {/* Media */}
          <Section title={translate("admin.pm.section.media")} icon={<ImageIcon className="h-3.5 w-3.5" />}>
            <div className="grid gap-3 sm:grid-cols-2">
              <UploadBox
                label={translate("admin.pm.f.icon")}
                url={editor.icon_url}
                uploading={uploading === "icon"}
                inputRef={iconInput}
                onPick={(f) => upload(f, "icon")}
                onClear={() => set("icon_url", "")}
                icon={<ImageIcon className="h-5 w-5" />}
              />
              <UploadBox
                label={translate("admin.pm.f.qr")}
                url={editor.qr_image_url}
                uploading={uploading === "qr"}
                inputRef={qrInput}
                onPick={(f) => upload(f, "qr")}
                onClear={() => set("qr_image_url", "")}
                icon={<QrCode className="h-5 w-5" />}
              />
            </div>
          </Section>

          {/* Payment info */}
          <Section title={translate("admin.pm.section.payment")} icon={<CreditCard className="h-3.5 w-3.5" />}>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={translate("admin.pm.f.accountLabel")}>
                <input value={editor.account_label} onChange={(e) => set("account_label", e.target.value)}
                  placeholder="Wallet 1 / Main Account" className={inputCls} />
              </Field>
              <Field label={translate("admin.pm.f.accountValue")}>
                <input value={editor.account_value} onChange={(e) => set("account_value", e.target.value)}
                  placeholder="01093897979 / 0x8A72…" className={`${inputCls} font-mono`} dir="ltr" />
              </Field>
            </div>
          </Section>

          {/* Instruction blocks builder */}
          <Section title={translate("admin.pm.section.instructions")} icon={<Check className="h-3.5 w-3.5" />}>
            <div className="space-y-2">
              {editor.instruction_blocks.length === 0 && (
                <p className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-4 text-center text-xs text-zinc-600">
                  {translate("admin.pm.noSteps")}
                </p>
              )}
              {editor.instruction_blocks.map((block, i) => {
                const usesUrl = block.type === "qr" || block.type === "image" || block.type === "video" || block.type === "link";
                return (
                  <div key={i} className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-2.5">
                    <div className="mb-2 flex items-center gap-2">
                      <span className="grid h-6 w-6 shrink-0 place-items-center rounded-md bg-purple-500/15 text-[11px] font-black text-purple-300">{i + 1}</span>
                      <select value={block.type} onChange={(e) => updateBlock(i, { type: e.target.value as InstructionBlockType })}
                        className="rounded-lg border border-white/[0.08] bg-white/[0.04] px-2 py-1 text-xs font-bold text-white focus:outline-none">
                        {INSTRUCTION_BLOCK_TYPES.map((t) => (
                          <option key={t} value={t}>{translate(`admin.pm.block.${t}`)}</option>
                        ))}
                      </select>
                      <div className="flex-1" />
                      <button onClick={() => moveBlock(i, -1)} disabled={i === 0} className="grid h-6 w-6 place-items-center rounded-md text-zinc-600 hover:text-white disabled:opacity-20"><ArrowUp className="h-3 w-3" /></button>
                      <button onClick={() => moveBlock(i, 1)} disabled={i === editor.instruction_blocks.length - 1} className="grid h-6 w-6 place-items-center rounded-md text-zinc-600 hover:text-white disabled:opacity-20"><ArrowDown className="h-3 w-3" /></button>
                      <button onClick={() => removeBlock(i)} className="grid h-6 w-6 place-items-center rounded-md text-zinc-600 hover:text-red-400"><Trash2 className="h-3 w-3" /></button>
                    </div>
                    <input
                      value={block.content}
                      onChange={(e) => updateBlock(i, { content: e.target.value })}
                      placeholder={usesUrl ? translate("admin.pm.block.urlPlaceholder") : translate("admin.pm.block.textPlaceholder")}
                      className={`w-full rounded-lg border border-white/[0.08] bg-white/[0.04] px-3 py-2 text-sm text-white placeholder-zinc-700 focus:border-purple-400/50 focus:outline-none ${usesUrl ? "font-mono" : ""}`}
                      dir={usesUrl ? "ltr" : undefined}
                    />
                    {(block.type === "link" || block.type === "video" || block.type === "image") && (
                      <input
                        value={block.label ?? ""}
                        onChange={(e) => updateBlock(i, { label: e.target.value })}
                        placeholder={translate("admin.pm.block.labelPlaceholder")}
                        className="mt-1.5 w-full rounded-lg border border-white/[0.08] bg-white/[0.04] px-3 py-2 text-xs text-white placeholder-zinc-700 focus:border-purple-400/50 focus:outline-none"
                      />
                    )}
                  </div>
                );
              })}
              <button onClick={addBlock}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-purple-400/30 bg-purple-500/[0.04] py-2.5 text-xs font-bold text-purple-300 transition hover:bg-purple-500/10">
                <Plus className="h-3.5 w-3.5" /> {translate("admin.pm.addBlock")}
              </button>
            </div>
          </Section>

          {/* Wallet accounts & rotation */}
          <Section title={translate("admin.pm.section.accounts")} icon={<Wallet2 className="h-3.5 w-3.5" />}>
            <div>
              <label className="mb-1.5 block text-[10px] font-bold uppercase tracking-wider text-zinc-500">{translate("admin.pm.rotation.mode")}</label>
              <div className="grid grid-cols-2 gap-2">
                {ROTATION_MODES.map((rm) => (
                  <button key={rm} type="button" onClick={() => set("rotation_mode", rm)}
                    className={`rounded-xl border px-3 py-2 text-xs font-bold transition ${
                      editor.rotation_mode === rm
                        ? "border-purple-400/40 bg-purple-500/15 text-purple-200"
                        : "border-white/[0.08] text-zinc-500 hover:text-zinc-300"
                    }`}>
                    {translate(`admin.pm.rotation.${rm}`)}
                  </button>
                ))}
              </div>
            </div>
            {editor.id ? (
              <AccountsManager
                methodId={editor.id}
                accessToken={accessToken}
                translate={translate}
                themeColor={editor.theme_color}
                rotationMode={editor.rotation_mode}
                activeAccountId={editor.active_account_id}
                onSetActive={(aid) => set("active_account_id", aid)}
              />
            ) : (
              <p className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-3 text-center text-xs text-zinc-600">
                {translate("admin.pm.accounts.saveFirst")}
              </p>
            )}
          </Section>

          {/* Settings */}
          <Section title={translate("admin.pm.section.settings")} icon={<Power className="h-3.5 w-3.5" />}>
            <div className="space-y-2">
              <Toggle label={translate("admin.pm.f.active")} desc={translate("admin.pm.f.activeDesc")}
                checked={editor.is_active} onChange={(v) => set("is_active", v)} />
              <Toggle label={translate("admin.pm.f.featured")} desc={translate("admin.pm.f.featuredDesc")}
                checked={editor.is_featured} onChange={(v) => set("is_featured", v)} />
              <Toggle label={translate("admin.pm.f.requiresReceipt")} desc={translate("admin.pm.f.requiresReceiptDesc")}
                checked={editor.requires_receipt} onChange={(v) => set("requires_receipt", v)} />
            </div>
          </Section>
        </div>
      </motion.div>
    </motion.div>
  );
}

// ─── Accounts manager (multi-wallet) ──────────────────────────────────────────
function AccountsManager({
  methodId, accessToken, translate, themeColor, rotationMode, activeAccountId, onSetActive,
}: {
  methodId: string;
  accessToken: string | null;
  translate: (k: string) => string;
  themeColor: string;
  rotationMode: RotationMode;
  activeAccountId: string | null;
  onSetActive: (id: string | null) => void;
}) {
  const [accounts, setAccounts] = useState<PaymentMethodAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [newLabel, setNewLabel] = useState("");
  const [newValue, setNewValue] = useState("");

  const hdr = () => ({ "Content-Type": "application/json", Authorization: `Bearer ${accessToken ?? ""}` });

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/admin/payment-methods/${methodId}/accounts`, { headers: { Authorization: `Bearer ${accessToken ?? ""}` } });
      const json = await res.json();
      if (json.success) setAccounts(json.data ?? []);
    } catch { /* ignore */ } finally { setLoading(false); }
  }, [methodId, accessToken]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/admin/payment-methods/${methodId}/accounts`, { headers: { Authorization: `Bearer ${accessToken ?? ""}` } });
        const json = await res.json();
        if (!cancelled && json.success) setAccounts(json.data ?? []);
      } catch { /* ignore */ } finally { if (!cancelled) setLoading(false); }
    })();
    return () => { cancelled = true; };
  }, [methodId, accessToken]);

  async function addAccount() {
    if (!newValue.trim()) return;
    setBusy("new");
    try {
      const res = await fetch(`/api/admin/payment-methods/${methodId}/accounts`, {
        method: "POST", headers: hdr(),
        body: JSON.stringify({ label: newLabel.trim() || `Account ${accounts.length + 1}`, account_value: newValue.trim() }),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error);
      setNewLabel(""); setNewValue(""); setAdding(false);
      await load();
    } catch (e) { alert(e instanceof Error ? e.message : "Failed"); } finally { setBusy(null); }
  }

  async function patchAccount(id: string, body: Record<string, unknown>) {
    setBusy(id);
    try {
      await fetch(`/api/admin/payment-methods/${methodId}/accounts/${id}`, { method: "PATCH", headers: hdr(), body: JSON.stringify(body) });
      await load();
    } catch { /* ignore */ } finally { setBusy(null); }
  }

  async function deleteAccount(id: string) {
    setBusy(id);
    try {
      await fetch(`/api/admin/payment-methods/${methodId}/accounts/${id}`, { method: "DELETE", headers: { Authorization: `Bearer ${accessToken ?? ""}` } });
      if (activeAccountId === id) onSetActive(null);
      await load();
    } catch { /* ignore */ } finally { setBusy(null); }
  }

  async function moveAccount(i: number, dir: -1 | 1) {
    const a = accounts[i]; const b = accounts[i + dir];
    if (!a || !b) return;
    setBusy(a.id);
    try {
      await Promise.all([
        fetch(`/api/admin/payment-methods/${methodId}/accounts/${a.id}`, { method: "PATCH", headers: hdr(), body: JSON.stringify({ sort_order: b.sort_order }) }),
        fetch(`/api/admin/payment-methods/${methodId}/accounts/${b.id}`, { method: "PATCH", headers: hdr(), body: JSON.stringify({ sort_order: a.sort_order }) }),
      ]);
      await load();
    } catch { /* ignore */ } finally { setBusy(null); }
  }

  if (loading) return <div className="flex justify-center py-4"><LoaderCircle className="h-4 w-4 animate-spin text-purple-400" /></div>;

  return (
    <div className="space-y-2">
      {accounts.length === 0 && !adding && (
        <p className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-3 text-center text-xs text-zinc-600">{translate("admin.pm.accounts.empty")}</p>
      )}
      {accounts.map((a, i) => (
        <div key={a.id} className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3">
          <div className="flex items-center gap-2">
            <div className="flex flex-col gap-0.5">
              <button onClick={() => moveAccount(i, -1)} disabled={i === 0 || busy === a.id} className="grid h-5 w-5 place-items-center rounded text-zinc-600 hover:text-white disabled:opacity-20"><ArrowUp className="h-3 w-3" /></button>
              <button onClick={() => moveAccount(i, 1)} disabled={i === accounts.length - 1 || busy === a.id} className="grid h-5 w-5 place-items-center rounded text-zinc-600 hover:text-white disabled:opacity-20"><ArrowDown className="h-3 w-3" /></button>
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <p className="truncate text-sm font-bold text-white">{a.label}</p>
                {!a.is_active && <span className="rounded border border-zinc-600/40 bg-zinc-700/20 px-1 text-[8px] font-bold uppercase text-zinc-500">{translate("admin.pm.disabled")}</span>}
                {rotationMode === "manual" && activeAccountId === a.id && (
                  <span className="rounded border border-amber-400/30 bg-amber-500/15 px-1 text-[8px] font-bold uppercase text-amber-300">{translate("admin.pm.accounts.activeBadge")}</span>
                )}
              </div>
              <p className="truncate font-mono text-[11px] text-zinc-500" dir="ltr">{a.account_value}</p>
              <p className="mt-0.5 text-[10px] text-zinc-600">
                {a.orders_count} {translate("admin.pm.accounts.orders")} · {a.total_received.toLocaleString()} EGP
              </p>
            </div>
            <div className="flex items-center gap-1">
              {rotationMode === "manual" && (
                <button onClick={() => onSetActive(activeAccountId === a.id ? null : a.id)} title="Set active"
                  className={`grid h-7 w-7 place-items-center rounded-lg border transition ${activeAccountId === a.id ? "border-amber-400/40 bg-amber-500/15 text-amber-300" : "border-white/[0.08] text-zinc-500 hover:text-amber-300"}`}>
                  <Star className="h-3.5 w-3.5" />
                </button>
              )}
              <button onClick={() => patchAccount(a.id, { is_active: !a.is_active })} disabled={busy === a.id}
                className={`grid h-7 w-7 place-items-center rounded-lg border transition disabled:opacity-40 ${a.is_active ? "border-emerald-400/20 bg-emerald-500/10 text-emerald-300" : "border-white/[0.08] text-zinc-500"}`}>
                {busy === a.id ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <Power className="h-3.5 w-3.5" />}
              </button>
              <button onClick={() => deleteAccount(a.id)} className="grid h-7 w-7 place-items-center rounded-lg border border-white/[0.06] text-zinc-600 transition hover:border-red-400/20 hover:text-red-400"><Trash2 className="h-3.5 w-3.5" /></button>
            </div>
          </div>
        </div>
      ))}

      {adding ? (
        <div className="space-y-2 rounded-xl border border-purple-400/20 bg-purple-500/[0.04] p-3">
          <input value={newLabel} onChange={(e) => setNewLabel(e.target.value)} placeholder={translate("admin.pm.accounts.label")} className={inputCls} />
          <input value={newValue} onChange={(e) => setNewValue(e.target.value)} placeholder={translate("admin.pm.accounts.value")} className={`${inputCls} font-mono`} dir="ltr" />
          <div className="flex gap-2">
            <button onClick={() => { setAdding(false); setNewLabel(""); setNewValue(""); }} className="flex-1 rounded-xl border border-white/[0.08] py-2 text-xs font-semibold text-zinc-400 hover:text-white">{translate("admin.pm.cancel")}</button>
            <button onClick={addAccount} disabled={!newValue.trim() || busy === "new"}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-purple-400/30 bg-purple-500/15 py-2 text-xs font-bold text-purple-200 disabled:opacity-50">
              {busy === "new" ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />} {translate("admin.pm.accounts.add")}
            </button>
          </div>
        </div>
      ) : (
        <button onClick={() => setAdding(true)} type="button"
          className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed py-2.5 text-xs font-bold transition"
          style={{ borderColor: `${themeColor}40`, color: themeColor }}>
          <Plus className="h-3.5 w-3.5" /> {translate("admin.pm.accounts.add")}
        </button>
      )}
    </div>
  );
}

// ─── Small building blocks ────────────────────────────────────────────────────
const inputCls =
  "w-full rounded-xl border border-white/[0.08] bg-white/[0.04] px-3 py-2.5 text-sm text-white placeholder-zinc-700 focus:border-purple-400/50 focus:outline-none";

function Section({ title, icon, children }: { title: string; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <div>
      <div className="mb-3 flex items-center gap-2">
        <span className="grid h-6 w-6 place-items-center rounded-lg border border-purple-400/20 bg-purple-500/10 text-purple-300">{icon}</span>
        <p className="text-[11px] font-black uppercase tracking-widest text-zinc-500">{title}</p>
      </div>
      <div className="space-y-3">{children}</div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-zinc-500">{label}</label>
      {children}
    </div>
  );
}

function Toggle({ label, desc, checked, onChange }: { label: string; desc: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <button type="button" onClick={() => onChange(!checked)}
      className="flex w-full items-center justify-between rounded-xl border border-white/[0.07] bg-white/[0.02] px-4 py-3 text-left transition hover:border-white/[0.12]">
      <div className="min-w-0">
        <p className="text-sm font-bold text-white">{label}</p>
        <p className="text-[11px] text-zinc-600">{desc}</p>
      </div>
      <span className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${checked ? "bg-purple-500" : "bg-zinc-700"}`}>
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all ${checked ? "left-[22px]" : "left-0.5"}`} />
      </span>
    </button>
  );
}

function UploadBox({
  label, url, uploading, inputRef, onPick, onClear, icon,
}: {
  label: string;
  url: string;
  uploading: boolean;
  inputRef: React.RefObject<HTMLInputElement | null>;
  onPick: (f: File) => void;
  onClear: () => void;
  icon: React.ReactNode;
}) {
  return (
    <div>
      <label className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-zinc-500">{label}</label>
      <input ref={inputRef} type="file" accept="image/*" className="hidden"
        onChange={(e) => { const f = e.target.files?.[0]; if (f) onPick(f); e.target.value = ""; }} />
      {url ? (
        <div className="relative overflow-hidden rounded-xl border border-white/[0.08] bg-white/[0.02]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={url} alt={label} className="h-28 w-full bg-white object-contain p-2" />
          <div className="flex items-center justify-between border-t border-white/[0.05] px-3 py-2">
            <button onClick={() => inputRef.current?.click()} className="text-[11px] font-bold text-zinc-400 hover:text-purple-300">Replace</button>
            <button onClick={onClear} className="text-[11px] font-bold text-red-400/80 hover:text-red-300">Remove</button>
          </div>
        </div>
      ) : (
        <button type="button" onClick={() => inputRef.current?.click()} disabled={uploading}
          className="flex h-28 w-full flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-white/[0.1] bg-white/[0.02] text-zinc-500 transition hover:border-purple-400/40 hover:text-purple-300 disabled:opacity-50">
          {uploading ? <LoaderCircle className="h-5 w-5 animate-spin" /> : icon}
          <span className="text-[11px] font-bold">{uploading ? "Uploading…" : "Click to upload"}</span>
        </button>
      )}
    </div>
  );
}
