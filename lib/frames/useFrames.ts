"use client";

/**
 * lib/frames/useFrames.ts
 *
 * Shared, module-level cache for the (small) rule-based frame_assignments
 * dataset. Every <UserAvatar/> on a page subscribes to ONE fetch of
 * /api/frames, so the whole app makes a single request regardless of how many
 * avatars are rendered (mirrors useAvatarAssignments).
 */

import { useEffect, useState } from "react";
import type { FrameRule } from "./pickFrame";

let cache: FrameRule[] | null = null;
let inflight: Promise<FrameRule[]> | null = null;
const subscribers = new Set<(r: FrameRule[]) => void>();

function fetchOnce(): Promise<FrameRule[]> {
  if (cache) return Promise.resolve(cache);
  if (inflight) return inflight;

  inflight = fetch("/api/frames")
    .then((r) => r.json())
    .then((j: { success?: boolean; data?: FrameRule[] }) => {
      cache = (j?.success ? j.data : []) ?? [];
      inflight = null;
      subscribers.forEach((cb) => cb(cache!));
      return cache;
    })
    .catch(() => {
      cache = [];
      inflight = null;
      return cache;
    });

  return inflight;
}

export function useFrames(): FrameRule[] {
  const [data, setData] = useState<FrameRule[]>(cache ?? []);

  useEffect(() => {
    let active = true;
    const cb = (r: FrameRule[]) => { if (active) setData(r); };
    subscribers.add(cb);
    if (cache) cb(cache);
    else void fetchOnce();
    return () => { active = false; subscribers.delete(cb); };
  }, []);

  return data;
}
