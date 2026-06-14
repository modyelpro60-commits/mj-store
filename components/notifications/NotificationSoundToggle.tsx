"use client";

import { useCallback } from "react";
import { Bell, BellOff, Music2, Play, Volume2, VolumeX } from "lucide-react";
import { useNotificationSound, NOTIFICATION_SOUND_CHOICES } from "../../lib/sounds/useNotificationSound";

/**
 * NotificationSoundToggle
 * ────────────────────────
 * Renders an ON/OFF toggle for notification sounds plus a
 * "test sound" button. Designed to be embedded in user settings
 * pages or inside the NotificationBell dropdown footer.
 *
 * variant="card"   → full card with label, description, and test button
 * variant="inline" → compact toggle chip (for the bell dropdown footer)
 */
export default function NotificationSoundToggle({
  variant = "card",
}: {
  variant?: "card" | "inline";
}) {
  const {
    enabled, setEnabled,
    volume, setVolume,
    sound, setSound,
    playNotification, playMessage, playTest,
  } = useNotificationSound();

  /** Warm up the AudioContext then invoke `play` */
  function withWarmup(play: () => void) {
    if (typeof window === "undefined") return;
    try {
      const Ctor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (Ctor) {
        const tmp = new Ctor();
        void tmp.resume().then(() => tmp.close());
      }
    } catch {}
    play();
  }

  const testNotif   = useCallback(() => withWarmup(playNotification), [playNotification]);
  const testMessage = useCallback(() => withWarmup(playMessage),      [playMessage]);
  const testPreview = useCallback(() => withWarmup(playTest),         [playTest]);

  /* ── Inline variant (used inside NotificationBell footer) ── */
  if (variant === "inline") {
    return (
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setEnabled(!enabled)}
          className={[
            "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[10px] font-bold transition-all",
            enabled
              ? "border-purple-500/25 bg-purple-500/10 text-purple-300 hover:bg-purple-500/20"
              : "border-white/[0.06] bg-white/[0.03] text-white/25 hover:text-white/50",
          ].join(" ")}
          title={enabled ? "Mute notification sounds" : "Enable notification sounds"}
        >
          {enabled ? <Volume2 className="h-3 w-3" /> : <VolumeX className="h-3 w-3" />}
          {enabled ? "Sounds on" : "Sounds off"}
        </button>

        {enabled && (
          <button
            type="button"
            onClick={testNotif}
            title="Test sound"
            className="grid h-6 w-6 place-items-center rounded-lg border border-white/[0.06] bg-white/[0.03] text-white/20 hover:text-purple-300 hover:border-purple-500/20 transition-all"
          >
            <Play className="h-2.5 w-2.5" />
          </button>
        )}
      </div>
    );
  }

  /* ── Card variant (used on account / settings page) ── */
  return (
    <div className="rounded-3xl border border-white/[0.06] bg-zinc-900/40 p-5 space-y-5">

      {/* ── Header row: icon + title + master toggle ── */}
      <div className="flex items-center gap-3">
        <div className={[
          "grid h-9 w-9 place-items-center rounded-xl border transition-colors",
          enabled
            ? "border-purple-500/25 bg-purple-500/10 text-purple-300"
            : "border-white/[0.06] bg-zinc-800/60 text-zinc-600",
        ].join(" ")}>
          {enabled ? <Bell className="h-4 w-4" /> : <BellOff className="h-4 w-4" />}
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-black text-white">Notification Sounds</p>
          <p className="text-[11px] text-zinc-600 mt-0.5">
            {enabled ? "Playing sounds for new notifications" : "All notification sounds muted"}
          </p>
        </div>
        {/* Master on/off toggle switch */}
        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          onClick={() => setEnabled(!enabled)}
          className={[
            "relative h-6 w-10 flex-shrink-0 rounded-full border transition-all duration-200 focus:outline-none",
            enabled
              ? "border-purple-500/40 bg-purple-600"
              : "border-white/[0.08] bg-zinc-800",
          ].join(" ")}
        >
          <span
            className={[
              "absolute top-0.5 h-4 w-4 rounded-full bg-white shadow-md transition-all duration-200",
              enabled ? "left-[calc(100%-18px)]" : "left-0.5",
            ].join(" ")}
          />
        </button>
      </div>

      {/* ── Volume slider ── */}
      <div className={`space-y-2 transition-opacity duration-200 ${enabled ? "opacity-100" : "opacity-30 pointer-events-none"}`}>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            {volume === 0
              ? <VolumeX className="h-3.5 w-3.5 text-zinc-500" />
              : <Volume2 className="h-3.5 w-3.5 text-purple-400" />}
            <span className="text-[11px] font-bold text-zinc-400">Volume</span>
          </div>
          <span className="text-[11px] font-black text-zinc-500 tabular-nums">
            {Math.round(volume * 100)}%
          </span>
        </div>
        <div className="relative flex items-center">
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={volume}
            onChange={(e) => setVolume(parseFloat(e.target.value))}
            className="w-full h-1.5 appearance-none rounded-full bg-zinc-700 outline-none cursor-pointer
              [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:h-4 [&::-webkit-slider-thumb]:w-4
              [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-purple-500
              [&::-webkit-slider-thumb]:shadow-[0_0_8px_rgba(168,85,247,0.5)]
              [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-white/20
              [&::-moz-range-thumb]:h-4 [&::-moz-range-thumb]:w-4 [&::-moz-range-thumb]:rounded-full
              [&::-moz-range-thumb]:bg-purple-500 [&::-moz-range-thumb]:border-0"
            style={{
              background: `linear-gradient(to right, rgb(147,51,234) ${volume * 100}%, rgb(63,63,70) ${volume * 100}%)`,
            }}
          />
        </div>
      </div>

      {/* ── Sound selector ── */}
      <div className={`space-y-2 transition-opacity duration-200 ${enabled ? "opacity-100" : "opacity-30 pointer-events-none"}`}>
        <div className="flex items-center gap-2">
          <Music2 className="h-3.5 w-3.5 text-purple-400" />
          <span className="text-[11px] font-bold text-zinc-400">Sound Style</span>
        </div>
        <div className="grid grid-cols-4 gap-1.5">
          {NOTIFICATION_SOUND_CHOICES.map(({ key, label }) => (
            <button
              key={key}
              type="button"
              onClick={() => { setSound(key); testPreview(); }}
              className={[
                "rounded-xl border px-2 py-2 text-[11px] font-bold transition-all text-center",
                sound === key
                  ? "border-purple-500/50 bg-purple-500/15 text-purple-300 shadow-[0_0_10px_rgba(168,85,247,0.2)]"
                  : "border-white/[0.06] bg-zinc-800/50 text-zinc-500 hover:border-white/[0.12] hover:text-zinc-300",
              ].join(" ")}
            >
              {label}
            </button>
          ))}
        </div>
        <p className="text-[10px] text-zinc-700">Tap a style to preview it</p>
      </div>

      {/* ── Sound type test buttons ── */}
      <div className={`space-y-2 transition-opacity duration-200 ${enabled ? "opacity-100" : "opacity-30 pointer-events-none"}`}>
        <div className="flex items-center justify-between rounded-xl border border-white/[0.04] bg-zinc-950/40 px-3.5 py-2.5">
          <div className="flex items-center gap-2.5">
            <div className="h-6 w-6 grid place-items-center rounded-lg bg-amber-500/10 border border-amber-500/20">
              <Volume2 className="h-3 w-3 text-amber-400" />
            </div>
            <div>
              <p className="text-[11px] font-bold text-zinc-300">Notification chime</p>
              <p className="text-[10px] text-zinc-600">Orders, payments, status updates</p>
            </div>
          </div>
          <button
            type="button"
            onClick={testNotif}
            disabled={!enabled}
            className="inline-flex items-center gap-1 rounded-lg border border-white/[0.06] bg-white/[0.03] px-2 py-1 text-[10px] font-bold text-white/30 transition-all hover:text-white/60 hover:border-white/[0.10] disabled:opacity-30 disabled:cursor-not-allowed"
          >
            <Play className="h-2.5 w-2.5" />
            Test
          </button>
        </div>

        <div className="flex items-center justify-between rounded-xl border border-white/[0.04] bg-zinc-950/40 px-3.5 py-2.5">
          <div className="flex items-center gap-2.5">
            <div className="h-6 w-6 grid place-items-center rounded-lg bg-blue-500/10 border border-blue-500/20">
              <Volume2 className="h-3 w-3 text-blue-400" />
            </div>
            <div>
              <p className="text-[11px] font-bold text-zinc-300">Message ping</p>
              <p className="text-[10px] text-zinc-600">New chat messages & replies</p>
            </div>
          </div>
          <button
            type="button"
            onClick={testMessage}
            disabled={!enabled}
            className="inline-flex items-center gap-1 rounded-lg border border-white/[0.06] bg-white/[0.03] px-2 py-1 text-[10px] font-bold text-white/30 transition-all hover:text-white/60 hover:border-white/[0.10] disabled:opacity-30 disabled:cursor-not-allowed"
          >
            <Play className="h-2.5 w-2.5" />
            Test
          </button>
        </div>
      </div>

      <p className="text-[10px] text-zinc-700 leading-relaxed">
        Settings are saved in your browser. Sounds only play when a genuinely new notification
        arrives — never on page refresh, route change, or reconnect.
      </p>
    </div>
  );
}
