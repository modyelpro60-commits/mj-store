"use client";

import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { ChevronDown, Crown, ExternalLink, LoaderCircle, Trophy } from "lucide-react";
import Link from "next/link";
import { useAuth } from "../auth/AuthProvider";
import { useLanguage } from "../../lib/i18n/LanguageProvider";
import UserAvatar from "../ui/UserAvatar";
import CustomerLevelBadge from "../loyalty/CustomerLevelBadge";
import VipBadge from "../loyalty/VipBadge";
import type { LeaderboardEntry } from "../../app/api/admin/customers/leaderboard/route";

type RangeKey = "all" | "month" | "30d";
type MetricKey = "revenue" | "orders";

function egp(n: number) {
  return `${Math.round(n).toLocaleString("en")} EGP`;
}

const RANK_ACCENT = ["#f59e0b", "#94a3b8", "#b45309"]; // gold / silver / bronze for top 3

export default function TopCustomersPanel() {
  const { accessToken } = useAuth();
  const { translate } = useLanguage();

  const [range, setRange] = useState<RangeKey>("all");
  const [metric, setMetric] = useState<MetricKey>("revenue");
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(true);

  useEffect(() => {
    if (!accessToken) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/admin/customers/leaderboard?range=${range}&metric=${metric}`, {
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        const json = await res.json();
        if (!cancelled) setEntries(json.success ? (json.data ?? []) : []);
      } catch {
        if (!cancelled) setEntries([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [range, metric, accessToken]);

  const maxValue = Math.max(1, ...entries.map((e) => (metric === "orders" ? e.orders : e.total_spent)));

  const tabCls = (active: boolean) =>
    `rounded-lg px-3 py-1.5 text-xs font-bold transition ${
      active ? "bg-purple-500/20 text-purple-200" : "text-zinc-500 hover:text-zinc-300"
    }`;

  return (
    <section className="overflow-hidden rounded-3xl border border-white/[0.08] bg-zinc-950/60">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between border-b border-white/[0.06] px-5 py-3.5 text-left"
      >
        <div className="flex items-center gap-2">
          <span className="grid h-7 w-7 place-items-center rounded-lg border border-amber-400/20 bg-amber-500/10 text-amber-300"><Trophy className="h-3.5 w-3.5" /></span>
          <p className="text-sm font-black text-white">{translate("admin.leaderboard.title")}</p>
        </div>
        <ChevronDown className={`h-4 w-4 text-zinc-500 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div className="p-5">
          {/* Tabs */}
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1 rounded-xl border border-white/[0.06] bg-white/[0.02] p-1">
              <button type="button" onClick={() => { setLoading(true); setRange("all"); }} className={tabCls(range === "all")}>{translate("admin.leaderboard.allTime")}</button>
              <button type="button" onClick={() => { setLoading(true); setRange("month"); }} className={tabCls(range === "month")}>{translate("admin.leaderboard.monthly")}</button>
              <button type="button" onClick={() => { setLoading(true); setRange("30d"); }} className={tabCls(range === "30d")}>{translate("admin.leaderboard.last30")}</button>
            </div>
            <div className="flex items-center gap-1 rounded-xl border border-white/[0.06] bg-white/[0.02] p-1">
              <button type="button" onClick={() => { setLoading(true); setMetric("revenue"); }} className={tabCls(metric === "revenue")}>{translate("admin.leaderboard.byRevenue")}</button>
              <button type="button" onClick={() => { setLoading(true); setMetric("orders"); }} className={tabCls(metric === "orders")}>{translate("admin.leaderboard.byOrders")}</button>
            </div>
          </div>

          {loading ? (
            <div className="flex justify-center py-8"><LoaderCircle className="h-5 w-5 animate-spin text-purple-400" /></div>
          ) : entries.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-8 text-center">
              <Trophy className="h-8 w-8 text-zinc-700" />
              <p className="mt-2 text-sm font-semibold text-zinc-500">{translate("admin.leaderboard.empty")}</p>
            </div>
          ) : (
            <div className="space-y-2">
              {entries.map((e, i) => {
                const value = metric === "orders" ? e.orders : e.total_spent;
                const pct = (value / maxValue) * 100;
                const rankColor = i < 3 ? RANK_ACCENT[i] : "#3f3f46";
                return (
                  <motion.div
                    key={e.user_id}
                    initial={{ opacity: 0, x: -8 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: Math.min(i * 0.03, 0.4) }}
                    className="flex items-center gap-3 rounded-2xl border border-white/[0.06] bg-white/[0.02] px-3 py-2.5"
                  >
                    {/* Rank */}
                    <div className="grid h-8 w-8 shrink-0 place-items-center rounded-xl text-xs font-black"
                      style={{ background: `${rankColor}1f`, color: rankColor, border: `1px solid ${rankColor}40` }}>
                      {i < 3 ? <Crown className="h-4 w-4" /> : i + 1}
                    </div>
                    {/* Avatar */}
                    <UserAvatar role={null} vipTier={e.vip_tier} loyaltyLevel={e.level} size="sm" className="shrink-0" />
                    {/* Identity */}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="truncate text-sm font-bold text-white">{e.name}</p>
                        {e.username && (
                          <span className="truncate text-[10px] text-zinc-600">@{e.username}</span>
                        )}
                        <CustomerLevelBadge level={e.level} size="xs" showLabel={false} />
                        <VipBadge tier={e.vip_tier} size="xs" />
                      </div>
                      {/* Metric bar */}
                      <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.05]">
                        <motion.div className="h-full rounded-full"
                          style={{ background: `linear-gradient(90deg, ${rankColor}, ${rankColor}aa)` }}
                          initial={{ width: 0 }} animate={{ width: `${Math.max(pct, 4)}%` }}
                          transition={{ duration: 0.7, ease: "easeOut" }} />
                      </div>
                    </div>
                    {/* Orders + Spent */}
                    <div className="hidden shrink-0 text-right sm:block">
                      <p className="text-xs font-black tabular-nums text-white">{e.orders}</p>
                      <p className="text-[9px] uppercase tracking-wide text-zinc-600">{translate("admin.leaderboard.orders")}</p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="text-sm font-black tabular-nums" style={{ color: metric === "revenue" ? rankColor : "#fff" }}>{egp(e.total_spent)}</p>
                      <p className="text-[9px] uppercase tracking-wide text-zinc-600">{translate("admin.leaderboard.spent")}</p>
                    </div>
                    {/* Public profile link */}
                    {e.username && (
                      <Link
                        href={`/profile/${e.username}`}
                        target="_blank"
                        title={`View @${e.username}'s public profile`}
                        className="shrink-0 flex h-7 w-7 items-center justify-center rounded-xl border border-white/[0.07] bg-white/[0.03] text-zinc-600 transition hover:border-purple-500/25 hover:text-purple-400"
                        onClick={(ev) => ev.stopPropagation()}
                      >
                        <ExternalLink className="h-3 w-3" />
                      </Link>
                    )}
                  </motion.div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
