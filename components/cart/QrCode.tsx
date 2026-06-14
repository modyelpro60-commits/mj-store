"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";

/* ═══════════════════════════════════════════════════════════════
   QrCode
   - Generates a QR data-URL fully client-side / offline (no network).
   - Used as a reliable fallback when no admin-uploaded QR image exists.
   - Error-correction level "M" balances density vs. scan reliability.
═══════════════════════════════════════════════════════════════ */
export default function QrCode({
  value,
  size = 220,
  className = "",
}: {
  value: string;
  size?: number;
  className?: string;
}) {
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    if (!value) {
      setSrc(null);
      return;
    }
    QRCode.toDataURL(value, {
      margin: 1,
      // Render at 2× for crispness on retina screens
      width: size * 2,
      errorCorrectionLevel: "M",
      color: { dark: "#0b0b18", light: "#ffffff" },
    })
      .then((url) => {
        if (active) {
          setSrc(url);
          setFailed(false);
        }
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [value, size]);

  if (failed) return null;

  if (!src) {
    // Loading skeleton — keeps the QR slot reserved (no layout shift)
    return (
      <div
        className={`animate-pulse rounded-2xl bg-white/[0.06] ${className}`}
        style={{ width: size, height: size }}
        aria-hidden
      />
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt="Payment QR code"
      width={size}
      height={size}
      className={className}
      style={{ width: size, height: size }}
    />
  );
}
