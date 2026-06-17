"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { LoaderCircle, Search, UserSearch } from "lucide-react";
import { useAuth } from "../../../components/auth/AuthProvider";
import UserAvatar from "../../../components/ui/UserAvatar";
import CustomerLevelBadge from "../../../components/loyalty/CustomerLevelBadge";
import VipBadge from "../../../components/loyalty/VipBadge";

type Row = {
  id: string;
  full_name: string | null;
  email: string | null;
  role: string | null;
  status: string;
  created_at: string | null;
  orders_count: number;
  total_spent?: number;
  level?: string;
  vip_tier?: string | null;
  verified?: boolean;
};

function fmtMoney(v: number | string | undefined) {
  return v != null ? `$${Number(v).toFixed(2)}` : "—";
}
function fmtDate(v: string | null) {
  if (!v) return "—";
  return new Date(v).toLocaleDateString(undefined, { year: "numeric", month: "short" });
}
const STATUS_CLZ: Record<string, string> = {
  Active:    "border-emerald-500/25 bg-emerald-500/10 text-emerald-300",
  Suspended: "border-yellow-500/25 bg-yellow-500/10 text-yellow-300",
  Banned:    "border-red-500/25 bg-red-500/10 text-red-300",
};

export default function CustomersPage() {
  const { accessToken } = useAuth();
  const [rows,    setRows]    = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [search,  setSearch]  = useState("");

  useEffect(() => {
    if (!accessToken) return;
    setLoading(true);
    fetch(`/api/admin/users?role=user&limit=100`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    })
      .then((r) => r.json())
      .then((j: { success: boolean; data?: Row[] }) => {
        if (j.success) setRows(j.data ?? []);
      })
      .catch(() => { /* silent */ })
      .finally(() => setLoading(false));
  }, [accessToken]);

  const filtered = rows.filter((r) => {
    if (!search) return true;
    const q = search.toLowerCase();
    return (
      r.full_name?.toLowerCase().includes(q) ||
      r.email?.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-5">
      {/* Header */}
      <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }}>
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl border border-purple-500/25 bg-purple-500/10">
              <UserSearch className="h-5 w-5 text-purple-300" />
            </div>
            <div>
              <h1 className="text-lg font-black">Customer CRM</h1>
              <p className="text-[11px] text-zinc-600">Click any customer to open their full profile.</p>
            </div>
          </div>

          {/* Search */}
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-700" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name or email…"
              className="h-9 w-64 rounded-xl border border-white/[0.08] bg-white/[0.04] pl-9 pr-3 text-sm text-white/70 placeholder-white/20 outline-none transition focus:border-purple-500/35 focus:bg-purple-500/[0.05]"
            />
          </div>
        </div>
      </motion.div>

      {/* Table */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.05 }}
        className="overflow-hidden rounded-3xl border border-white/[0.07] bg-zinc-950/60"
      >
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-16 text-white/20">
            <LoaderCircle className="h-5 w-5 animate-spin" />
            <span className="text-sm">Loading customers…</span>
          </div>
        ) : filtered.length === 0 ? (
          <p className="py-16 text-center text-sm text-white/20">No customers found.</p>
        ) : (
          <table className="w-full text-left">
            <thead>
              <tr className="border-b border-white/[0.05]">
                {["Customer","Status","Level","Orders","Revenue","Joined",""].map((h) => (
                  <th key={h} className="px-4 py-3 text-[10px] font-black uppercase tracking-widest text-zinc-600">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.03]">
              {filtered.map((r) => (
                <tr key={r.id} className="group hover:bg-white/[0.02] transition-colors">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <UserAvatar role={r.role} verified={r.verified} vipTier={r.vip_tier} loyaltyLevel={r.level} size="sm" />
                      <div>
                        <p className="text-[13px] font-bold text-white/80 leading-none mb-0.5">{r.full_name ?? "—"}</p>
                        <p className="text-[11px] text-zinc-600">{r.email ?? "—"}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${STATUS_CLZ[r.status] ?? "border-white/10 text-zinc-500"}`}>
                      {r.status}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-col gap-1">
                      {r.level && <CustomerLevelBadge level={r.level} size="xs" />}
                      {r.vip_tier && <VipBadge tier={r.vip_tier} />}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-[12px] font-semibold text-white/55 tabular-nums">{r.orders_count}</td>
                  <td className="px-4 py-3 text-[12px] font-semibold text-white/55 tabular-nums">{fmtMoney(r.total_spent)}</td>
                  <td className="px-4 py-3 text-[11px] text-zinc-600">{fmtDate(r.created_at)}</td>
                  <td className="px-4 py-3">
                    <Link
                      href={`/admin/customers/${r.id}`}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.07] bg-white/[0.03] px-3 py-1.5 text-[11px] font-bold text-white/40 transition hover:border-purple-500/30 hover:bg-purple-500/[0.08] hover:text-purple-300"
                    >
                      View CRM →
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </motion.div>
    </div>
  );
}
