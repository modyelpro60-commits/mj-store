import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

/* ── GET /api/frames ─────────────────────────────────────────────────────────
   Public, unauthenticated. Returns the rule-based frame assignments
   (Role / VIP / Loyalty) flattened with their frame slug/image so the client
   can resolve a user's avatar frame the same way base avatars are resolved.

   Per-user overrides (user_frames) are intentionally NOT exposed here — they
   are resolved server-side per profile. This endpoint only powers the global
   <UserAvatar/> rule-based rendering.

   Non-sensitive data (slugs + public image URLs). Degrades to an empty list
   if the frames migration hasn't been applied.
   ─────────────────────────────────────────────────────────────────────────── */
export async function GET() {
  const db = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );

  const [{ data: assigns, error: aErr }, { data: frames, error: fErr }] = await Promise.all([
    db.from("frame_assignments").select("assignment_type, assignment_key, frame_id"),
    db.from("frames").select("id, slug, image_url, rarity, frame_type, is_active"),
  ]);

  if (aErr || fErr || !assigns || !frames) {
    return NextResponse.json({ success: true, data: [] });
  }

  const frameById = new Map<number, { slug: string; image_url: string | null; rarity: string; frame_type: string; is_active: boolean }>();
  for (const f of frames as Array<{ id: number; slug: string; image_url: string | null; rarity: string; frame_type: string; is_active: boolean }>) {
    frameById.set(f.id, f);
  }

  const data = (assigns as Array<{ assignment_type: string; assignment_key: string; frame_id: number }>)
    .map((a) => {
      const f = frameById.get(a.frame_id);
      if (!f || !f.is_active) return null;
      return {
        assignment_type: a.assignment_type,
        assignment_key:  a.assignment_key,
        slug:            f.slug,
        image_url:       f.image_url,
        rarity:          f.rarity,
        frame_type:      f.frame_type,
      };
    })
    .filter(Boolean);

  return NextResponse.json({ success: true, data });
}
