"use client";

import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { ChevronDown, LoaderCircle, Save, SlidersHorizontal } from "lucide-react";
import { useAuth } from "../auth/AuthProvider";
import { useLanguage } from "../../lib/i18n/LanguageProvider";

type LevelRow = {
  key: string;
  label: string;
  emoji: string;
  color: string;
  min_completed_orders: number;
};

export default function LoyaltyThresholdsPanel() {
  const { accessToken } = useAuth();
  const { translate } = useLanguage();
  const [levels, setLevels] = useState<LevelRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!accessToken) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/admin/loyalty/thresholds", { headers: { Authorization: `Bearer ${accessToken}` } });
        const json = await res.json();
        if (!cancelled && json.success) setLevels(json.data ?? []);
      } catch {
        /* non-fatal */
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [accessToken]);

  function setThreshold(key: string, value: number) {
    setLevels((prev) => prev.map((l) => (l.key === key ? { ...l, min_completed_orders: value } : l)));
    setSaved(false);
  }

  async function save() {
    setSaving(true);
    try {
      const thresholds: Record<string, number> = {};
      for (const l of levels) thresholds[l.key] = l.min_completed_orders;
      const res = await fetch("/api/admin/loyalty/thresholds", {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken ?? ""}` },
        body: JSON.stringify({ thresholds }),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error);
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } catch (err) {
      alert(err instanceof Error ? err.message : "Save failed");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="overflow-hidden rounded-3xl border border-white/[0.08] bg-zinc-950/60">
      <button type="button" onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between border-b border-white/[0.06] px-5 py-3.5 text-left">
        <div className="flex items-center gap-2">
          <span className="grid h-7 w-7 place-items-center rounded-lg border border-purple-400/20 bg-purple-500/10 text-purple-300"><SlidersHorizontal className="h-3.5 w-3.5" /></span>
          <p className="text-sm font-black text-white">{translate("admin.loyalty.title")}</p>
        </div>
        <ChevronDown className={`h-4 w-4 text-zinc-500 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div className="p-5">
          <p className="mb-4 text-xs text-zinc-500">{translate("admin.loyalty.desc")}</p>
          {loading ? (
            <div className="flex justify-center py-6"><LoaderCircle className="h-5 w-5 animate-spin text-purple-400" /></div>
          ) : (
            <>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {levels.map((l) => {
                  const locked = l.key === "bronze";
                  return (
                    <div key={l.key} className="rounded-2xl border p-3" style={{ borderColor: `${l.color}33`, background: `${l.color}0d` }}>
                      <div className="mb-2 flex items-center gap-2">
                        <span className="text-base" aria-hidden>{l.emoji}</span>
                        <span className="text-sm font-black" style={{ color: l.color }}>{l.label}</span>
                      </div>
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                        {translate("admin.loyalty.minOrders")}
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={l.min_completed_orders}
                        disabled={locked}
                        onChange={(e) => setThreshold(l.key, Math.max(0, Math.floor(Number(e.target.value) || 0)))}
                        className="mt-1 w-full rounded-xl border border-white/[0.08] bg-white/[0.04] px-3 py-2 text-sm font-bold text-white focus:border-purple-400/50 focus:outline-none disabled:opacity-50"
                      />
                      {locked && <p className="mt-1 text-[9px] text-zinc-600">{translate("admin.loyalty.baseTier")}</p>}
                    </div>
                  );
                })}
              </div>
              <div className="mt-4 flex items-center justify-end gap-3">
                <p className="text-[11px] text-zinc-600">{translate("admin.loyalty.completedOnly")}</p>
                <motion.button whileHover={{ scale: 1.03 }} whileTap={{ scale: 0.97 }} onClick={save} disabled={saving}
                  className={`flex items-center gap-2 rounded-xl border px-5 py-2 text-sm font-bold transition disabled:opacity-50 ${
                    saved ? "border-emerald-400/30 bg-emerald-500/15 text-emerald-200" : "border-purple-400/30 bg-purple-500/15 text-purple-200 hover:bg-purple-500/25"
                  }`}>
                  {saving ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                  {saved ? translate("admin.loyalty.saved") : translate("admin.loyalty.save")}
                </motion.button>
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
}
