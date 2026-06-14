import { getLevelDef } from "../../lib/loyalty/levels";

/* Loyalty tier badge — universal (no hooks, works in server or client trees). */
export default function CustomerLevelBadge({
  level,
  size = "sm",
  showLabel = true,
  className = "",
}: {
  level: string | null | undefined;
  size?: "xs" | "sm" | "md";
  showLabel?: boolean;
  className?: string;
}) {
  const def = getLevelDef(level);
  const sz =
    size === "md" ? "px-3 py-1 text-xs"
    : size === "xs" ? "px-1.5 py-0.5 text-[9px]"
    : "px-2 py-0.5 text-[10px]";

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border font-bold uppercase tracking-wide ${sz} ${className}`}
      style={{ borderColor: `${def.color}55`, background: `${def.color}1a`, color: def.color }}
      title={`${def.label} tier`}
    >
      <span aria-hidden>{def.emoji}</span>
      {showLabel && def.label}
    </span>
  );
}
