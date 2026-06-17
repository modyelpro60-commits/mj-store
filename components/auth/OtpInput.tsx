"use client";

import { useEffect, useRef } from "react";

/**
 * OtpInput — 6 separate digit boxes with full keyboard + paste support.
 * Controlled: `value` is the joined string (e.g. "1 2 3" → "123"); `onChange`
 * receives the updated joined string. Calls `onComplete` when all slots fill.
 */
export default function OtpInput({
  value,
  onChange,
  length = 6,
  disabled = false,
  hasError = false,
  onComplete,
  autoFocus = true,
}: {
  value: string;
  onChange: (v: string) => void;
  length?: number;
  disabled?: boolean;
  hasError?: boolean;
  onComplete?: (v: string) => void;
  autoFocus?: boolean;
}) {
  const refs = useRef<Array<HTMLInputElement | null>>([]);
  const digits = Array.from({ length }, (_, i) => value[i] ?? "");

  useEffect(() => {
    if (autoFocus) refs.current[0]?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function setAt(index: number, char: string) {
    const next = digits.slice();
    next[index] = char;
    const joined = next.join("").slice(0, length);
    onChange(joined);
    if (joined.length === length && !joined.includes("") && onComplete) onComplete(joined);
  }

  function handleChange(index: number, raw: string) {
    const char = raw.replace(/\D/g, "").slice(-1);
    if (!char) { setAt(index, ""); return; }
    setAt(index, char);
    if (index < length - 1) refs.current[index + 1]?.focus();
  }

  function handleKeyDown(index: number, e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Backspace") {
      if (digits[index]) { setAt(index, ""); return; }
      if (index > 0) { refs.current[index - 1]?.focus(); setAt(index - 1, ""); }
    } else if (e.key === "ArrowLeft" && index > 0) {
      refs.current[index - 1]?.focus();
    } else if (e.key === "ArrowRight" && index < length - 1) {
      refs.current[index + 1]?.focus();
    }
  }

  function handlePaste(e: React.ClipboardEvent) {
    e.preventDefault();
    const pasted = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, length);
    if (!pasted) return;
    onChange(pasted);
    const focusIdx = Math.min(pasted.length, length - 1);
    refs.current[focusIdx]?.focus();
    if (pasted.length === length && onComplete) onComplete(pasted);
  }

  return (
    <div className="flex items-center justify-center gap-2 sm:gap-2.5" dir="ltr" onPaste={handlePaste}>
      {digits.map((d, i) => (
        <input
          key={i}
          ref={(el) => { refs.current[i] = el; }}
          value={d}
          onChange={(e) => handleChange(i, e.target.value)}
          onKeyDown={(e) => handleKeyDown(i, e)}
          onFocus={(e) => e.target.select()}
          inputMode="numeric"
          autoComplete={i === 0 ? "one-time-code" : "off"}
          maxLength={1}
          disabled={disabled}
          aria-label={`Digit ${i + 1}`}
          className={[
            "h-13 w-11 sm:h-14 sm:w-12 rounded-2xl border bg-white/[0.03] text-center text-2xl font-black text-white outline-none transition-all duration-200",
            "focus:scale-[1.04] disabled:opacity-50",
            hasError
              ? "border-red-500/50 bg-red-500/[0.06] text-red-200"
              : d
                ? "border-purple-400/50 bg-purple-500/[0.08] shadow-[0_0_18px_rgba(168,85,247,0.18)]"
                : "border-white/10 focus:border-purple-400/60 focus:bg-purple-500/[0.05]",
          ].join(" ")}
        />
      ))}
    </div>
  );
}
