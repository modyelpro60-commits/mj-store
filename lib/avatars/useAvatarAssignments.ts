"use client";

/**
 * lib/avatars/useAvatarAssignments.ts
 *
 * Shared, module-level cache for the (small) avatar_assignments dataset.
 * Every <UserAvatar/> on a page subscribes to ONE fetch of /api/avatars,
 * so the whole app makes a single request regardless of how many avatars
 * are rendered.
 */

import { useEffect, useState } from "react";
import type { AvatarAssignment } from "./resolveAvatar";

let cache: AvatarAssignment[] | null = null;
let inflight: Promise<AvatarAssignment[]> | null = null;
const subscribers = new Set<(a: AvatarAssignment[]) => void>();

function fetchOnce(): Promise<AvatarAssignment[]> {
  if (cache) return Promise.resolve(cache);
  if (inflight) return inflight;

  inflight = fetch("/api/avatars")
    .then((r) => r.json())
    .then((j: { success?: boolean; data?: AvatarAssignment[] }) => {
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

export function useAvatarAssignments(): AvatarAssignment[] {
  const [data, setData] = useState<AvatarAssignment[]>(cache ?? []);

  useEffect(() => {
    if (cache) {
      setData(cache);
      return;
    }
    let active = true;
    const cb = (a: AvatarAssignment[]) => { if (active) setData(a); };
    subscribers.add(cb);
    void fetchOnce();
    return () => { active = false; subscribers.delete(cb); };
  }, []);

  return data;
}
