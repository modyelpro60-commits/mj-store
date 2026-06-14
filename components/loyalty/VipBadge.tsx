import { getVipDef } from "../../lib/loyalty/vip";

/* VIP tier badge — universal (no hooks). Renders nothing when no tier. */
export default function VipBadge({
  tier,
  size = "sm",
  className = "",
}: {
  tier: string | null | undefined;
  size?: "xs" | "sm" | "md";
  className?: string;
}) {
  const def = getVipDef(tier);
  if (!def) return null;

  const sz =
    size === "md" ? "px-3 py-1 text-xs"
    : size === "xs" ? "px-1.5 py-0.5 text-[9px]"
    : "px-2 py-0.5 text-[10px]";

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border font-bold uppercase tracking-wide ${sz} ${className}`}
      style={{
        borderColor: `${def.color}66`,
        background: `linear-gradient(90deg, ${def.color}1f, ${def.color}33, ${def.color}1f)`,
        color: def.color,
      }}
      title={`${def.label}`}
    >
      <span aria-hidden>{def.emoji}</span>
      {def.label}
    </span>
  );
}
