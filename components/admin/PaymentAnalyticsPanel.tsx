"use client";

import { useCallback, useEffect, useState } from "react";
import { motion } from "framer-motion";
import {
  BarChart3,
  ChevronDown,
  CreditCard,
  Layers,
  LoaderCircle,
  RefreshCw,
  ShoppingCart,
  TrendingUp,
  Wallet2,
} from "lucide-react";
import { useAuth } from "../auth/AuthProvider";
import { useLanguage } from "../../lib/i18n/LanguageProvider";
import type { PaymentAnalytics } from "../../app/api/admin/payment-analytics/route";

function egp(n: number) {
  return `${Math.round(n).toLocaleString("en")} EGP`;
}

/* SVG conversion ring (dependency-free) */
function Ring({ pct, color = "#a855f7" }: { pct: number; color?: string }) {
  const r = 26;
  const c = 2 * Math.PI * r;
  const off = c - (Math.min(100, Math.max(0, pct)) / 100) * c;
  return (
    <svg viewBox="0 0 64 64" className="h-16 w-16 -rotate-90">
      <circle cx="32" cy="32" r={r} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="6" />
      <motion.circle
        cx="32" cy="32" r={r} fill="none" stroke={color} strokeWidth="6" strokeLinecap="round"
        strokeDasharray={c}
        initial={{ strokeDashoffset: c }}
        animate={{ strokeDashoffset: off }}
        transition={{ duration: 0.9, ease: "easeOut" }}
      />
    </svg>
  );
}

function StatCard({ icon, label, value, accent }: { icon: React.ReactNode; label: string; value: string; accent: string }) {
  return (
    <div className="rounded-2xl border border-white/[0.07] bg-zinc-950/50 p-4">
      <div className="mb-2 flex items-center gap-2">
        <span className="grid h-7 w-7 place-items-center rounded-lg" style={{ background: `${accent}1a`, color: accent }}>{icon}</span>
        <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">{label}</span>
      </div>
      <p className="text-2xl font-black tabular-nums text-white">{value}</p>
    </div>
  );
}

/* Animated horizontal bar */
function Bar({ label, sub, value, max, color, delay }: { label: string; sub?: string; value: number; max: number; color: string; delay: number }) {
  const pct = max > 0 ? (value / max) * 100 : 0;
  return (
    <div>
      <div className="mb-1 flex items-center justify-between gap-2">
        <span className="truncate text-xs font-bold text-zinc-300">{label}</span>
        {sub && <span className="shrink-0 text-[11px] font-bold tabular-nums text-zinc-500">{sub}</span>}
      </div>
      <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/[0.05]">
        <motion.div
          className="h-full rounded-full"
          style={{ background: `linear-gradient(90deg, ${color}, ${color}aa)` }}
          initial={{ width: 0 }}
          animate={{ width: `${Math.max(pct, value > 0 ? 4 : 0)}%` }}
          transition={{ duration: 0.8, ease: "easeOut", delay }}
        />
      </div>
    </div>
  );
}

export default function PaymentAnalyticsPanel() {
  const { accessToken } = useAuth();
  const { translate } = useLanguage();
  const [data, setData] = useState<PaymentAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const fetchData = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/payment-analytics", {
        headers: { Authorization: `Bearer ${accessToken ?? ""}` },
      });
      const json = await res.json();
      if (json.success) setData(json.data);
    } catch {
      /* non-fatal */
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [accessToken]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/admin/payment-analytics", { headers: { Authorization: `Bearer ${accessToken ?? ""}` } });
        const json = await res.json();
        if (!cancelled && json.success) setData(json.data);
      } catch { /* ignore */ } finally { if (!cancelled) setLoading(false); }
    })();
    return () => { cancelled = true; };
  }, [accessToken]);

  const hasData = data && data.totals.orders > 0;
  const maxRevenue = data ? Math.max(1, ...data.top_methods.map((m) => m.revenue)) : 1;
  const maxCatRevenue = data ? Math.max(1, ...data.categories.map((c) => c.revenue)) : 1;

  return (
    <section className="overflow-hidden rounded-3xl border border-white/[0.08] bg-zinc-950/60">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between border-b border-white/[0.06] px-5 py-3.5 text-left"
      >
        <div className="flex items-center gap-2">
          <span className="grid h-7 w-7 place-items-center rounded-lg border border-purple-400/20 bg-purple-500/10 text-purple-300"><BarChart3 className="h-3.5 w-3.5" /></span>
          <p className="text-sm font-black text-white">{translate("admin.pm.analytics.title")}</p>
        </div>
        <div className="flex items-center gap-2">
          <span
            role="button"
            tabIndex={0}
            onClick={(e) => { e.stopPropagation(); setRefreshing(true); void fetchData(); }}
            onKeyDown={(e) => { if (e.key === "Enter") { e.stopPropagation(); setRefreshing(true); void fetchData(); } }}
            className="grid h-7 w-7 cursor-pointer place-items-center rounded-lg border border-white/[0.07] text-zinc-400 transition hover:text-purple-300"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
          </span>
          <ChevronDown className={`h-4 w-4 text-zinc-500 transition-transform ${open ? "rotate-180" : ""}`} />
        </div>
      </button>

      {open && (
        <div className="p-5">
          {loading ? (
            <div className="flex justify-center py-8"><LoaderCircle className="h-5 w-5 animate-spin text-purple-400" /></div>
          ) : !hasData ? (
            <div className="flex flex-col items-center justify-center py-8 text-center">
              <TrendingUp className="h-8 w-8 text-zinc-700" />
              <p className="mt-2 text-sm font-semibold text-zinc-500">{translate("admin.pm.analytics.empty")}</p>
            </div>
          ) : (
            <div className="space-y-6">
              {/* Summary */}
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <StatCard icon={<ShoppingCart className="h-4 w-4" />} label={translate("admin.pm.analytics.orders")} value={data!.totals.orders.toLocaleString()} accent="#3b82f6" />
                <StatCard icon={<CreditCard className="h-4 w-4" />} label={translate("admin.pm.analytics.completed")} value={data!.totals.completed.toLocaleString()} accent="#10b981" />
                <StatCard icon={<Wallet2 className="h-4 w-4" />} label={translate("admin.pm.analytics.revenue")} value={egp(data!.totals.revenue)} accent="#f59e0b" />
                <div className="flex items-center gap-3 rounded-2xl border border-white/[0.07] bg-zinc-950/50 p-4">
                  <div className="relative grid place-items-center">
                    <Ring pct={data!.totals.conversion_rate} />
                    <span className="absolute text-xs font-black text-white">{data!.totals.conversion_rate}%</span>
                  </div>
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">{translate("admin.pm.analytics.conversion")}</p>
                    <p className="text-sm font-bold text-zinc-300">{data!.totals.completed}/{data!.totals.orders}</p>
                  </div>
                </div>
              </div>

              <div className="grid gap-6 lg:grid-cols-2">
                {/* Top methods by revenue */}
                <div>
                  <p className="mb-3 flex items-center gap-2 text-[11px] font-black uppercase tracking-widest text-zinc-500">
                    <TrendingUp className="h-3.5 w-3.5 text-purple-300" /> {translate("admin.pm.analytics.topMethods")}
                  </p>
                  <div className="space-y-3">
                    {data!.top_methods.filter((m) => m.orders > 0 || m.revenue > 0).map((m, i) => (
                      <Bar key={m.method_id} label={m.name} sub={`${egp(m.revenue)} · ${m.usage_pct}%`} value={m.revenue} max={maxRevenue} color={m.theme_color} delay={i * 0.08} />
                    ))}
                    {data!.top_methods.every((m) => m.orders === 0) && (
                      <p className="text-xs text-zinc-600">{translate("admin.pm.analytics.empty")}</p>
                    )}
                  </div>
                </div>

                {/* Revenue by category */}
                <div>
                  <p className="mb-3 flex items-center gap-2 text-[11px] font-black uppercase tracking-widest text-zinc-500">
                    <Layers className="h-3.5 w-3.5 text-purple-300" /> {translate("admin.pm.analytics.byCategory")}
                  </p>
                  <div className="space-y-3">
                    {data!.categories.map((c, i) => (
                      <Bar key={c.category_id} label={c.name} sub={`${egp(c.revenue)} · ${c.conversion_rate}%`} value={c.revenue} max={maxCatRevenue} color={c.color} delay={i * 0.08} />
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
