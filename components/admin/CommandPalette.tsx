"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { Command, Search } from "lucide-react";
import {
  NAV_GROUPS,
  filterGroupsByRole,
  type NavGroup,
  type NavItem,
} from "../../lib/admin/nav";
import { useAuth } from "../auth/AuthProvider";

// ─── Types ────────────────────────────────────────────────────────────────────

interface FlatItem {
  item: NavItem;
  group: NavGroup;
}

interface Props {
  open: boolean;
  onClose: () => void;
}

// ─── Group color dot ─────────────────────────────────────────────────────────

const DOT: Record<string, string> = {
  purple:  "bg-purple-400",
  fuchsia: "bg-fuchsia-400",
  blue:    "bg-blue-400",
  amber:   "bg-amber-400",
  violet:  "bg-violet-400",
  zinc:    "bg-zinc-500",
};

// ─── Component ────────────────────────────────────────────────────────────────

export function CommandPalette({ open, onClose }: Props) {
  const router = useRouter();
  const { role, isLoading } = useAuth();
  const [query,    setQuery]    = useState("");
  const [selected, setSelected] = useState(0);
  const inputRef  = useRef<HTMLInputElement>(null);
  const listRef   = useRef<HTMLDivElement>(null);

  // ── Visible items for the current role ──────────────────────────────────
  const visibleGroups = useMemo(
    () => filterGroupsByRole(NAV_GROUPS, role ?? null, isLoading),
    [role, isLoading]
  );

  const allItems: FlatItem[] = useMemo(
    () => visibleGroups.flatMap((g) => g.items.map((item) => ({ item, group: g }))),
    [visibleGroups]
  );

  // ── Filter by query ──────────────────────────────────────────────────────
  const results: FlatItem[] = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allItems;
    return allItems.filter(
      ({ item, group }) =>
        item.label.toLowerCase().includes(q) ||
        group.label.toLowerCase().includes(q)
    );
  }, [query, allItems]);

  // ── Reset selection when results change ──────────────────────────────────
  useEffect(() => { setSelected(0); }, [results]);

  // ── Focus + clear when opened ────────────────────────────────────────────
  useEffect(() => {
    if (open) {
      setQuery("");
      setTimeout(() => inputRef.current?.focus(), 60);
    }
  }, [open]);

  // ── Scroll selected item into view ───────────────────────────────────────
  useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>(`[data-idx="${selected}"]`);
    el?.scrollIntoView({ block: "nearest" });
  }, [selected]);

  // ── Keyboard: arrows, enter, escape ─────────────────────────────────────
  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setSelected((s) => Math.min(s + 1, results.length - 1));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setSelected((s) => Math.max(s - 1, 0));
      } else if (e.key === "Enter") {
        e.preventDefault();
        const hit = results[selected];
        if (hit) navigate(hit.item.href);
      } else if (e.key === "Escape") {
        onClose();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, results, selected]);

  function navigate(href: string) {
    router.push(href);
    onClose();
  }

  return (
    <AnimatePresence>
      {open && (
        /* ── Backdrop ── */
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          className="fixed inset-0 z-[200] flex items-start justify-center bg-black/65 pt-[12vh] px-4 backdrop-blur-sm"
          onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
        >
          {/* ── Modal ── */}
          <motion.div
            initial={{ scale: 0.95, opacity: 0, y: -8 }}
            animate={{ scale: 1,    opacity: 1, y: 0  }}
            exit={{    scale: 0.95, opacity: 0, y: -8  }}
            transition={{ duration: 0.16, ease: "easeOut" }}
            className="w-full max-w-[520px] overflow-hidden rounded-2xl border border-white/[0.13] bg-zinc-900/95 shadow-[0_32px_80px_rgba(0,0,0,0.7)] backdrop-blur-2xl"
          >
            {/* ── Search row ── */}
            <div className="flex items-center gap-3 border-b border-white/[0.08] px-4 py-3.5">
              <Search className="h-4 w-4 shrink-0 text-zinc-500" />
              <input
                ref={inputRef}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search pages…"
                spellCheck={false}
                className="min-w-0 flex-1 bg-transparent text-sm text-white placeholder-zinc-600 outline-none"
              />
              <kbd className="shrink-0 rounded border border-white/10 bg-white/[0.05] px-1.5 py-0.5 text-[10px] font-bold text-zinc-600">
                ESC
              </kbd>
            </div>

            {/* ── Results list ── */}
            <div ref={listRef} className="max-h-[56vh] overflow-y-auto py-1.5">
              {results.length === 0 ? (
                <p className="px-4 py-10 text-center text-sm text-zinc-600">
                  No pages match <span className="text-zinc-400">"{query}"</span>
                </p>
              ) : (
                results.map(({ item, group }, i) => {
                  const Icon      = item.icon;
                  const GroupIcon = group.icon;
                  const active    = i === selected;
                  return (
                    <button
                      key={item.href}
                      type="button"
                      data-idx={i}
                      onClick={() => navigate(item.href)}
                      onMouseEnter={() => setSelected(i)}
                      className={`flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors ${
                        active
                          ? "bg-purple-500/[0.18]"
                          : "hover:bg-white/[0.04]"
                      }`}
                    >
                      {/* Icon chip */}
                      <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border transition-all ${
                        active
                          ? "border-purple-400/35 bg-purple-500/20 text-purple-300"
                          : "border-white/[0.08] bg-white/[0.04] text-zinc-500"
                      }`}>
                        <Icon className="h-3.5 w-3.5" />
                      </span>

                      {/* Labels */}
                      <div className="min-w-0 flex-1">
                        <p className={`truncate text-sm font-semibold ${active ? "text-white" : "text-zinc-300"}`}>
                          {item.label}
                        </p>
                        <p className="flex items-center gap-1.5 text-[11px] text-zinc-600">
                          <span className={`inline-block h-1.5 w-1.5 rounded-full ${DOT[group.color] ?? "bg-zinc-500"}`} />
                          <GroupIcon className="h-2.5 w-2.5" />
                          {group.label}
                        </p>
                      </div>

                      {/* Enter hint */}
                      {active && (
                        <kbd className="shrink-0 rounded border border-purple-500/30 bg-purple-500/15 px-1.5 py-0.5 text-[10px] font-bold text-purple-400">
                          ↵
                        </kbd>
                      )}
                    </button>
                  );
                })
              )}
            </div>

            {/* ── Footer hints ── */}
            <div className="flex items-center justify-between border-t border-white/[0.06] px-4 py-2">
              <div className="flex items-center gap-4 text-[10px] text-zinc-700">
                <span><kbd className="font-mono">↑↓</kbd> navigate</span>
                <span><kbd className="font-mono">↵</kbd> open</span>
                <span><kbd className="font-mono">esc</kbd> close</span>
              </div>
              <div className="flex items-center gap-1 text-[10px] text-zinc-700">
                <Command className="h-2.5 w-2.5" />
                <span>K</span>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
