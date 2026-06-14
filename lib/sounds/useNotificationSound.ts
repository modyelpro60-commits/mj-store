"use client";

/**
 * useNotificationSound
 * ─────────────────────
 * Web Audio API notification sounds (no external files).
 *
 *  • playNotification() — chime for orders/payments/tickets/etc.
 *  • playMessage()      — soft ping for chat/support replies
 *  • playTest()         — preview the chosen sound (ignores enabled + debounce)
 *  • processNotifications(list) — id-seeded; seeds silently on first call,
 *    then plays once per genuinely-new notification id.
 *
 * Settings (enabled / volume / sound) are persisted to localStorage and read
 * FRESH at play time, so changing them in one place applies everywhere live.
 */

import { useCallback, useEffect, useRef, useState } from "react";

/* ─── Storage keys ──────────────────────────────────────── */
const KEY_ENABLED = "mj_notification_sounds";
const KEY_VOLUME  = "mj_notification_volume";
const KEY_SOUND   = "mj_notification_sound";

const MESSAGE_TYPES = new Set(["new_message", "support_reply", "review_reply"]);

export type NotificationSoundChoice = "chime" | "ding" | "soft" | "pulse";

export const NOTIFICATION_SOUND_CHOICES: { key: NotificationSoundChoice; label: string }[] = [
  { key: "chime", label: "Chime" },
  { key: "ding",  label: "Ding" },
  { key: "soft",  label: "Soft" },
  { key: "pulse", label: "Pulse" },
];

type Note = { freq: number; startOffset: number; attack: number; decay: number; vol: number };

const SOUND_PRESETS: Record<NotificationSoundChoice, Note[]> = {
  chime: [
    { freq: 880,  startOffset: 0,    attack: 6, decay: 360, vol: 0.15 },
    { freq: 1109, startOffset: 0.13, attack: 6, decay: 420, vol: 0.12 },
  ],
  ding: [
    { freq: 988, startOffset: 0, attack: 5, decay: 320, vol: 0.16 },
  ],
  soft: [
    { freq: 740, startOffset: 0,    attack: 8, decay: 380, vol: 0.13 },
    { freq: 587, startOffset: 0.12, attack: 8, decay: 440, vol: 0.11 },
  ],
  pulse: [
    { freq: 660, startOffset: 0,    attack: 4, decay: 140, vol: 0.14 },
    { freq: 660, startOffset: 0.16, attack: 4, decay: 170, vol: 0.12 },
  ],
};

type ACtx = AudioContext;

function bell(ctx: ACtx, startTime: number, vol: number, attackMs: number, decayMs: number): GainNode {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, startTime);
  g.gain.linearRampToValueAtTime(vol, startTime + attackMs / 1000);
  g.gain.exponentialRampToValueAtTime(0.0001, startTime + (attackMs + decayMs) / 1000);
  return g;
}

function glassFilter(ctx: ACtx): BiquadFilterNode {
  const f = ctx.createBiquadFilter();
  f.type = "highshelf";
  f.frequency.value = 2200;
  f.gain.value = 5;
  return f;
}

/* ─── Persistence helpers (read fresh at play time) ─────── */
function readEnabled(): boolean {
  try { return localStorage.getItem(KEY_ENABLED) !== "false"; } catch { return true; }
}
function readVolume(): number {
  try {
    const raw = parseFloat(localStorage.getItem(KEY_VOLUME) ?? "");
    return Number.isFinite(raw) ? Math.min(1, Math.max(0, raw)) : 0.7;
  } catch { return 0.7; }
}
function readSound(): NotificationSoundChoice {
  try {
    const raw = localStorage.getItem(KEY_SOUND);
    return raw && raw in SOUND_PRESETS ? (raw as NotificationSoundChoice) : "chime";
  } catch { return "chime"; }
}

export interface SoundNotification { id: number; type: string; }

/* ─── Main hook ─────────────────────────────────────────── */
export function useNotificationSound() {
  const [enabled, setEnabledState] = useState(true);
  const [volume,  setVolumeState]  = useState(0.7);
  const [sound,   setSoundState]   = useState<NotificationSoundChoice>("chime");

  const ctxRef         = useRef<ACtx | null>(null);
  const seenIdsRef     = useRef<Set<number>>(new Set());
  const initializedRef = useRef(false);
  const lastPlayedAt   = useRef(0);

  /* Load prefs */
  useEffect(() => {
    setEnabledState(readEnabled());
    setVolumeState(readVolume());
    setSoundState(readSound());
  }, []);

  function setEnabled(val: boolean) {
    setEnabledState(val);
    try { localStorage.setItem(KEY_ENABLED, String(val)); } catch {}
  }
  function setVolume(val: number) {
    const v = Math.min(1, Math.max(0, val));
    setVolumeState(v);
    try { localStorage.setItem(KEY_VOLUME, String(v)); } catch {}
  }
  function setSound(val: NotificationSoundChoice) {
    setSoundState(val);
    try { localStorage.setItem(KEY_SOUND, val); } catch {}
  }

  const getCtx = useCallback((): ACtx | null => {
    if (typeof window === "undefined") return null;
    try {
      if (!ctxRef.current) {
        const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!Ctor) return null;
        ctxRef.current = new Ctor();
      }
      if (ctxRef.current.state === "suspended") void ctxRef.current.resume();
      return ctxRef.current;
    } catch { return null; }
  }, []);

  /* Warm up AudioContext on first interaction */
  useEffect(() => {
    const warmUp = () => getCtx();
    document.addEventListener("click", warmUp, { once: true });
    document.addEventListener("keydown", warmUp, { once: true });
    document.addEventListener("touchend", warmUp, { once: true });
    return () => {
      document.removeEventListener("click", warmUp);
      document.removeEventListener("keydown", warmUp);
      document.removeEventListener("touchend", warmUp);
    };
  }, [getCtx]);

  function canPlay(): boolean {
    const now = Date.now();
    if (now - lastPlayedAt.current < 600) return false;
    lastPlayedAt.current = now;
    return true;
  }

  /* Render a multi-note chime at the given master volume */
  const renderChime = useCallback((notes: Note[], master: number, ignoreCtxState = false) => {
    const ctx = getCtx();
    if (!ctx) return;
    if (!ignoreCtxState && ctx.state !== "running") return;
    const t = ctx.currentTime;
    notes.forEach(({ freq, startOffset, attack, decay, vol }) => {
      const v = vol * master;
      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const filt = glassFilter(ctx);
      const gain = bell(ctx, t + startOffset, v, attack, decay);
      const gain2 = bell(ctx, t + startOffset, v * 0.08, attack, decay);
      osc1.type = "sine"; osc1.frequency.value = freq;
      osc2.type = "sine"; osc2.frequency.value = freq * 2;
      osc1.connect(filt); osc2.connect(gain2); gain2.connect(ctx.destination);
      filt.connect(gain); gain.connect(ctx.destination);
      const stop = t + startOffset + (attack + decay) / 1000 + 0.05;
      osc1.start(t + startOffset); osc2.start(t + startOffset);
      osc1.stop(stop); osc2.stop(stop);
    });
  }, [getCtx]);

  const playNotification = useCallback(() => {
    if (!readEnabled()) return;
    if (!canPlay()) return;
    renderChime(SOUND_PRESETS[readSound()], readVolume());
  }, [renderChime]);

  const playMessage = useCallback(() => {
    if (!readEnabled()) return;
    if (!canPlay()) return;
    const ctx = getCtx();
    if (!ctx || ctx.state !== "running") return;
    const master = readVolume();
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const filt = glassFilter(ctx);
    const gain = bell(ctx, t, 0.11 * master, 4, 280);
    osc.type = "sine";
    osc.frequency.setValueAtTime(880, t);
    osc.frequency.exponentialRampToValueAtTime(698, t + 0.06);
    osc.connect(filt); filt.connect(gain); gain.connect(ctx.destination);
    osc.start(t); osc.stop(t + 0.34);
  }, [getCtx]);

  /* Test preview — plays the chosen sound regardless of enabled/debounce */
  const playTest = useCallback(() => {
    renderChime(SOUND_PRESETS[readSound()], readVolume(), true);
  }, [renderChime]);

  const processNotifications = useCallback(
    (list: SoundNotification[]) => {
      if (!initializedRef.current) {
        list.forEach((n) => seenIdsRef.current.add(n.id));
        initializedRef.current = true;
        return;
      }
      for (const n of list) {
        if (!seenIdsRef.current.has(n.id)) {
          seenIdsRef.current.add(n.id);
          if (MESSAGE_TYPES.has(n.type)) playMessage();
          else playNotification();
          break; // one sound per batch
        }
      }
    },
    [playMessage, playNotification]
  );

  return {
    enabled, setEnabled,
    volume, setVolume,
    sound, setSound,
    playNotification, playMessage, playTest,
    processNotifications,
  };
}
