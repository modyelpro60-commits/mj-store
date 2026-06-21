# Security Hardening Report

Scope: the 4 launch-critical issues, in priority order — **C1 Owner Protection**, **M2 OTP Rate Limiting**, **M4 Auth Rate Limiting**, **H1 Dynamic Role Guards**. No unrelated refactors, no payment cleanup, no UI redesign, no new features.

`npx tsc --noEmit` → **exit 0** · `npm run build` → **Compiled successfully**.

---

## 1. What was fixed

### C1 — Owner Protection (CRITICAL) ✅
The Owner account is now protected across **every** user-mutation API.
- New shared guard `app/lib/auth/userTargetGuard.ts`:
  - `loadTargetRank(db, userId)` → target `{slug, position, isOwner}` (DB position, legacy fallback).
  - `guardTargetModification(actor, target)` → blocks non-owners from touching the Owner, and blocks any actor from modifying a user **at or above** their own rank (hierarchy preserved).
- Applied to `set-status`, `set-vip`, `set-verified`, `set-role`, plus route-specific absolutes:
  - **set-status:** Owner can **never** be suspended/banned (by anyone, including Owner); self-suspension blocked.
  - **set-role:** Owner can **never** be demoted (`current=owner → next≠owner` is rejected); only Owner may assign/alter the Owner role (existing) — now also the absolute demotion block.
  - **set-vip / set-verified:** previously had **no** target check at all → now run the owner+hierarchy guard.
- These routes were moved from `requireAdmin` (role-name gate) to **permission gates** (`ban_users` / `edit_users` / `verify_users` / change_user_roles), which also gives the actor's hierarchy `position` and makes them custom-role-aware (H1 alignment). Built-in access is unchanged (Admin+Owner).

### M2 — OTP Rate Limiting ✅
`POST /api/verify/send` (`app/api/verify/send/route.ts`) now enforces, via the DB-backed limiter:
- **Per-IP:** 10 sends / hour.
- **Per-email:** 60-second cooldown **and** 5 sends / hour.
- Clear `429` responses with `Retry-After` header + `retryAfter` seconds in the body.

### M4 — Authentication Rate Limiting ✅
- **Verification attempts:** `POST /api/verify/check` now limits 30/10min per IP, 10/10min per email (on top of the existing per-code attempt cap).
- **Login:** new `POST /api/auth/login` proxy (`app/api/auth/login/route.ts`) — rate-limits (20 failed/10min per IP, 8 failed/10min per email; **only failures count**), signs in server-side, returns session tokens. Generic `Invalid email or password.` (no user enumeration). Login page now calls it and `setSession()`s the result (UX unchanged).
- **Password reset:** new `POST /api/auth/reset` proxy — rate-limits (10/hr per IP, 3/hr per email), always returns generic success (no enumeration). Login page "Forgot password" now calls it.
- Shared limiter `app/lib/security/rateLimit.ts` (`rateLimit`, `peekRateLimit`, `recordRateHit`, `getClientIp`, `tooManyRequests`) backed by table `rate_limit_events` (migration `20260641`). **Fails open** if the table is absent, so it never breaks auth before the migration is applied.

### H1 — Dynamic Role Guards ✅
Authorization no longer relies on hardcoded role-name lists.
- `app/lib/auth/requireAuthContext.ts`:
  - `requireRole` / `requireActiveUser(allowedRoles)` are now **position-aware**: a request passes if the role is Owner, an exact legacy match, **or** the user's hierarchy `position` is ≥ the lowest allowed role's position. This makes **every** `requireRole(...)` / `requireAdmin` call site work for custom roles by rank — **without** removing any existing access.
  - New `isStaff(ctx)` (Owner or position ≥ helper baseline) and `isAdminLevel(ctx)` (Owner or position ≥ admin baseline).
- Replaced the hardcoded `STAFF_ROLES.includes(ctx.role)` in all 7 chat/ticket routes with `isStaff(ctx)`, and `ctx.role === "admin" || "owner"` with `isAdminLevel(ctx)`. Custom roles (e.g. a "Queen" above Admin) now get staff/admin access by position — Owner/Admin/Moderator/Helper unchanged.

---

## 2. Files changed

**New**
- `app/lib/auth/userTargetGuard.ts` — owner/hierarchy target guard.
- `app/lib/security/rateLimit.ts` — DB-backed sliding-window limiter.
- `app/api/auth/login/route.ts`, `app/api/auth/reset/route.ts` — rate-limited auth proxies.
- `supabase/migrations/20260641_security_rate_limits.sql` — `rate_limit_events` table (additive, manual apply).

**Modified**
- `app/api/admin/users/set-status/route.ts`, `set-vip/route.ts`, `set-verified/route.ts`, `set-role/route.ts` — owner protection + permission gates.
- `app/api/verify/send/route.ts`, `app/api/verify/check/route.ts` — rate limiting.
- `app/lib/auth/requireAuthContext.ts` — dynamic `requireRole`/`requireActiveUser`, `isStaff`/`isAdminLevel`.
- `app/api/chat/rooms/route.ts`, `chat/rooms/[roomId]/route.ts`, `chat/rooms/[roomId]/messages/route.ts`, `chat/unread/route.ts`, `tickets/route.ts`, `tickets/[id]/route.ts`, `tickets/[id]/messages/route.ts` — dynamic staff checks.
- `app/login/page.tsx` — login + reset go through the rate-limited proxies (UX identical).

---

## 3. Security impact
- **Owner takeover eliminated:** a rogue/compromised Admin can no longer suspend, ban, demote, or otherwise modify the Owner (or any peer/superior). The Owner is immutable for status/role downgrade even to itself.
- **OTP & auth abuse mitigated:** email-bomb, OTP/credential brute force, and reset-spam are bounded per-IP and per-account, with clear retry windows and no account enumeration.
- **Consistent dynamic authz:** staff/admin gates are hierarchy/permission driven, so custom roles work everywhere and no privilege gap exists between the permission model and the role-string model.

---

## 4. Remaining launch blockers
1. **Apply migration `20260641`** (manual SQL editor). Until applied, the rate limiter **fails open** (limits not enforced). Per-email OTP cooldown via `otp_verifications` also benefits from it. *This is the one action required to make M2/M4 fully active.*
2. **Analytics status code (out of scope here):** `GET /api/admin/analytics` still returns 500 instead of 403 when unauthorized (un-try/caught guard). Not in the four tasks; flagged only.
3. **Supabase native auth limits:** keep Supabase Auth's built-in rate limits enabled as defense-in-depth behind the new proxies.

---

## 5. Verification evidence

**Static / build**
- `tsc --noEmit` exit 0; `npm run build` success; `/api/auth/login` + `/api/auth/reset` registered.

**Live anonymous probes (real HTTP):**
```
POST /api/admin/users/set-status   -> 403   (gated)
POST /api/admin/users/set-role     -> 403   (gated)
POST /api/admin/users/set-vip      -> 403   (gated)
POST /api/admin/users/set-verified -> 403   (gated)
POST /api/auth/login  (bad creds)  -> 401  {"error":"Invalid email or password."}   (generic, no enumeration)
POST /api/auth/reset               -> 200  {"success":true}                          (generic, no enumeration)
POST /api/verify/check (junk)      -> 400                                            (no email sent)
```

**Attempted exploits**
- **Owner modification / privilege escalation:** requires an authenticated Admin/custom token. The environment's safety classifier **blocks minting privileged tokens**, so this was verified from the shipped handler source (the new `guardTargetModification` + owner absolutes run before any DB write) rather than live-exploited — stated honestly, not claimed as live-reproduced.
- **Custom-role access:** verified by code — `requireRole`/`isStaff`/`isAdminLevel` now grant by hierarchy position; no role-name lists remain in the converted guards.
- **OTP abuse / login brute force:** endpoints implemented and responding; the `429` enforcement activates once `rate_limit_events` exists (blocker #1). Pre-migration the limiter fails open by design, so the live probes above return normal codes (no false 429) — consistent with the documented behavior.

No deletions, no payment-system changes, no UI changes, no new features.
