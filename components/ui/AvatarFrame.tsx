"use client";

/* ═══════════════════════════════════════════════════════════════════
 *  AvatarFrame — decorative ring rendered AROUND a <UserAvatar/>.
 *
 *  Two modes:
 *   1. IMAGE  — when an uploaded frame image_url is provided, it is
 *               rendered as a transparent-center overlay surrounding
 *               the avatar (PNG / WEBP / GIF / APNG from the frames bucket).
 *   2. BUILT-IN — when a known slug is provided, a crisp CSS/SVG ring is
 *               rendered (no upload needed). Animated for higher rarities.
 *
 *  Renders nothing when neither resolves → zero visual change until an
 *  admin assigns a frame, so it is safe to mount everywhere.
 * ═══════════════════════════════════════════════════════════════════ */

import React from "react";

type Rarity = "common" | "rare" | "epic" | "legendary";

type FrameDef = {
  rarity: Rarity;
  /** CSS background painted as the ring band. */
  background: string;
  /** Rotate the ring (used for epic/legendary). */
  spin?: boolean;
  /** Soft glow colour (drop-shadow). */
  glow?: string;
  /** Ring thickness as a % of the enlarged box radius. */
  thickness?: number;
  /** Rotation duration in seconds. */
  speed?: number;
};

const C = {
  bronze: "#b45309", silver: "#cbd5e1", gold: "#f59e0b",
  platinum: "#22d3ee", diamond: "#60a5fa", elite: "#a855f7",
  amber: "#f59e0b", pink: "#ec4899", cyan: "#22d3ee", purple: "#a855f7",
};

/* Built-in frames — available by slug with no image upload required. */
export const BUILTIN_FRAMES: Record<string, FrameDef> = {
  "bronze-ring":   { rarity: "common", background: `linear-gradient(135deg,#fcd34d,${C.bronze},#7c2d12)` },
  "silver-ring":   { rarity: "common", background: `linear-gradient(135deg,#f8fafc,${C.silver},#64748b)` },
  "gold-ring":     { rarity: "rare",   background: `linear-gradient(135deg,#fde68a,${C.gold},#b45309)`, glow: C.gold },
  "platinum-ring": { rarity: "epic",   background: `conic-gradient(from 0deg,#a5f3fc,${C.platinum},#0e7490,${C.platinum},#a5f3fc)`, glow: C.platinum, spin: true, speed: 7 },
  "diamond-ring":  { rarity: "epic",   background: `conic-gradient(from 0deg,#bfdbfe,${C.diamond},#1d4ed8,${C.diamond},#bfdbfe)`, glow: C.diamond, spin: true, speed: 7 },
  "elite-aura":    { rarity: "legendary", background: `conic-gradient(from 0deg,transparent,${C.elite},#e9d5ff,${C.elite},transparent 55%,${C.elite},transparent)`, glow: C.elite, spin: true, thickness: 11, speed: 5 },
  "vip-aura":      { rarity: "legendary", background: `conic-gradient(from 0deg,transparent,${C.amber},#fef3c7,${C.amber},transparent 55%,${C.amber},transparent)`, glow: C.amber, spin: true, thickness: 11, speed: 5 },
  "neon-pulse":    { rarity: "epic",   background: `conic-gradient(from 0deg,${C.pink},${C.cyan},${C.purple},${C.pink})`, glow: C.pink, spin: true, speed: 4 },
  "glow":          { rarity: "common", background: `linear-gradient(135deg,#d8b4fe,${C.purple},#6b21a8)`, glow: C.purple },
};

export function isBuiltinFrame(slug: string | null | undefined): boolean {
  return !!slug && slug in BUILTIN_FRAMES;
}

export default function AvatarFrame({
  slug, imageUrl, className = "",
}: { slug?: string | null; imageUrl?: string | null; className?: string }) {
  // 1) Uploaded image frame (transparent center surrounds the avatar)
  if (imageUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={imageUrl}
        alt=""
        aria-hidden
        className={`pointer-events-none absolute z-[2] max-w-none object-contain ${className}`}
        style={{ inset: "-16%", width: "132%", height: "132%" }}
      />
    );
  }

  // 2) Built-in CSS/SVG frame
  const def = slug ? BUILTIN_FRAMES[slug] : null;
  if (!def) return null;

  const t = def.thickness ?? 9;          // ring band thickness (%)
  const innerStop = 100 - t * 2;         // where the transparent hole ends
  const mask = `radial-gradient(farthest-side, transparent ${innerStop - 2}%, #000 ${innerStop}%)`;

  return (
    <div
      aria-hidden
      className={`pointer-events-none absolute z-[2] ${className}`}
      style={{
        inset: "-9%",
        borderRadius: "9999px",
        background: def.background,
        WebkitMaskImage: mask,
        maskImage: mask,
        filter: def.glow ? `drop-shadow(0 0 5px ${def.glow})` : undefined,
        animation: def.spin ? `mj-frame-spin ${def.speed ?? 6}s linear infinite` : undefined,
      }}
    />
  );
}
