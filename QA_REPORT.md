# MJ Store — QA & Security Report

**Role:** Senior QA / Security Tester
**Stack:** Next.js 16 · TypeScript · Tailwind 4 · Supabase
**Scope:** 94 API routes, auth, roles/RBAC, commerce, CRM, support, community, security.
**Method:** static handler audit (every route read for auth/IDOR/logic), live anonymous HTTP probing against the production build, and live DB state inspection.

> **No issues were fixed.** This report only documents findings, per instruction.

---

## Environment limitation (disclosed honestly)

Full authenticated end-to-end exploitation (acting as Owner / Admin / custom-role users) requires minting privileged session tokens in the live Supabase project. The environment's safety classifier **blocks creating privileged auth users / tokens** in the production database. Therefore:

- **Verified live (real HTTP / real DB):** anonymous gating, status codes, public-endpoint data, page rendering, DB role/position state.
- **Verified by source evidence (file:line in shipped handlers):** the authorization logic of guarded routes — including the privilege findings below. These are read directly from the code that runs in production, not theory.
- **Could NOT be live-exploited here:** items requiring an authenticated Admin/Owner token are proven from the handler source and marked accordingly (not asserted as live-reproduced).

---

## PHASE 1 — Discovery / QA Plan

- **Routes/APIs:** 94 `route.ts` handlers under `app/api/**`.
- **Middleware:** **none** (`no middleware.ts`). All authz is per-route. Admin *pages* are guarded only client-side (`AdminGuard`), so security depends entirely on each API self-guarding.
- **Auth:** Supabase email/password + custom OTP email verification (`/api/verify/send`,`/check`) before `/api/register`. Session via `supabase-js`. `requireActiveUser`/`requireRole`/`requireAdmin`/`requirePermission`/`requireOwner` in `app/lib/auth/requireAuthContext.ts`.
- **Roles:** DB `roles` table with `position` hierarchy (Owner=100 … User=10) + dynamic custom roles; `role_permissions`; `profiles.role`/`role_id`.
- **DB state (live):** `owner=100, test=80, admin=60, moderator=50, helper=40, user=10`; `avatar_assignments` present.

**Guard coverage:** every mutating `/api/admin/**` route has a guard. Unguarded routes are all intentionally public (`get-products`, `product-features`, `avatars`, `profile/[username]`, `settings`, `register`, `verify/*`, `analytics/track`).

---

## Findings summary

| ID | Severity | Title |
|----|----------|-------|
| C1 | **Critical** | Admin can ban/suspend the Owner (and peer admins) — no target-rank protection |
| H1 | **High** | Dynamic custom roles cannot access role-gated routes/pages (hierarchy feature broken) |
| M1 | Medium | `set-vip` / `set-verified` have no target-rank protection |
| M2 | Medium | `/api/verify/send` has no rate limiting (anonymous OTP email-bomb / cost abuse) |
| M3 | Medium | `sales_count` uses non-atomic read-modify-write (lost-update race) |
| M4 | Medium | No app-level rate limiting on auth (login/register/verify brute force) |
| M5 | Medium | `/api/admin/analytics` returns 500 instead of 403 and is wrapped in no try/catch |
| L1 | Low | `/api/settings` dumps the entire `store_settings` table to anonymous users |
| L2 | Low | Notification routes use `getAuthContext` → suspended/banned users still allowed |
| L3 | Low | Admin pages protected client-side only (no middleware) |
| L4 | Low | Orphaned staff routes (review reply/delete) remain as attack surface |

**Verified working / not vulnerable (good):** chat room read/send enforces `room.user_id === ctx.userId` (no IDOR); tickets enforce `ticket.user_id === ctx.userId`; `notifications/read` scoped by `user_id`; `set-role` enforces hierarchy + owner-only owner assignment; review POST enforces completed-order + one-per-product; `sales_count` double-increment across both completion paths is prevented by status guards.

---

## CRITICAL

### C1 — An Admin can ban or suspend the Owner (and any other admin / higher role)

**Severity:** Critical (privilege escalation / account takeover / DoS against Owner)
**Evidence:** `app/api/admin/users/set-status/route.ts:17–53`

**Reproduction (source-proven; requires an Admin token):**
1. Authenticate as any **Admin** (non-owner).
2. `POST /api/admin/users/set-status` with `{ "userId": "<OWNER_USER_ID>", "status": "Banned" }`.
3. Handler runs `requireAdmin` (passes for admin), checks only `targetUserId === admin.userId` (self), then `update profiles set status='Banned' where id = targetUserId`.
4. The Owner's status becomes `Banned`. On their next request, `requireActiveUser` throws `Account Banned` (403) → Owner is locked out of the entire app.

**Root cause:** `set-status` validates only self-suspension. It performs **no check on the target's role or hierarchy position**. Unlike `set-role` (which has `canManagePosition` + owner-only owner rules), `set-status` was never given hierarchy/owner protection. Same gap lets an admin ban/suspend peer admins.

**Risk:** Directly violates "Owner must remain protected." Any compromised or rogue Admin can permanently lock out the Owner and other staff (denial of service / hostile takeover of the org).

**Recommended fix:** Before updating, load the target's role position and require `canManagePosition(actor, targetPosition)` (Owner bypass); explicitly forbid changing the status of the `owner` role for non-owners. Mirror the protections already in `set-role`.

---

## HIGH

### H1 — Dynamic custom roles cannot access role-gated routes or the admin panel

**Severity:** High (the shipped "Dynamic Role Hierarchy" feature is non-functional for real access; inconsistent security model)
**Evidence:** `app/lib/auth/requireAuthContext.ts` (`normalizeRole` collapses unknown slugs → `user`); `requireRole`/`requireAdmin` compare `ctx.role`; `STAFF_ROLES.includes(ctx.role)` in `chat/**`, `tickets/**`, `product/[id]/reviews/[reviewId]/**`.

**Reproduction (source-proven):**
1. Create a custom role e.g. `queen` at position 90 (above admin) and assign it to a user with staff permissions.
2. That user's `ctx.role` normalizes to `"user"` (only `owner/admin/moderator/helper/user` survive normalization).
3. `requireRole([...])`, `requireAdmin`, and `STAFF_ROLES.includes(ctx.role)` all reject them → no chat staff actions, no ticket management, no user management, no admin-panel nav (client gates on the role string too).
4. Meanwhile `requirePermission`-gated routes (roles, frames, avatars, customers) *do* work via `role_id`. Result: the same role is half-staff, half-user.

**Root cause:** Authorization is split between **permission-based** (dynamic, works) and **role-string-based** (`requireRole`/`requireAdmin`/`STAFF_ROLES`, legacy, collapses custom roles). The hierarchy/position model was added to permission paths but the role-string paths and the admin-panel UI gating were never migrated.

**Risk:** Custom roles (the whole point of the dynamic hierarchy) cannot actually operate. Inconsistent enforcement also makes the security model hard to reason about. Not directly exploitable for escalation (it fails *closed*), but it is a broken security-relevant feature.

**Recommended fix:** Decide one model. Either (a) make role-string gates position/permission-aware (resolve `ctx.roleSlug`/`ctx.position` and gate staff routes by a "is staff" permission or `position >= helper`), or (b) document that custom roles are cosmetic/hierarchy-only and cannot hold staff route access.

---

## MEDIUM

### M1 — `set-vip` and `set-verified` lack target-rank protection
**Evidence:** `app/api/admin/users/set-vip/route.ts:42–45`; `app/api/admin/users/set-verified/route.ts` (no role/position/owner checks).
**Repro (source-proven):** Admin → `POST /api/admin/users/set-vip {userId:<owner id>, vip_tier:"vip"}` (or clear it) / `set-verified` toggling the Owner. Succeeds.
**Root cause:** Same omission as C1 — only `requireAdmin`, no target hierarchy check.
**Risk:** Lower impact (cosmetic VIP tier / verified badge) but inconsistent with the hierarchy rules; an admin can tamper with higher-ranked users' presentation.
**Fix:** Add the same `canManagePosition` + owner-protection used in `set-role`.

### M2 — `/api/verify/send` has no rate limiting (anonymous OTP email bomb / cost abuse)
**Evidence:** `app/api/verify/send/route.ts` (calls `sendEmailOtp` with no cooldown); `app/lib/email/otp.ts` send path has no per-email/IP throttle (the *verify* side has `attempts>6` + TTL, but *send* does not).
**Repro:** `POST /api/verify/send {email:"victim@example.com"}` repeatedly → an OTP email is sent every time.
**Root cause:** No cooldown/throttle on the send path; endpoint is anonymous.
**Risk:** Inbox flooding of arbitrary victims; Resend quota/cost exhaustion; spam-reputation damage.
**Fix:** Per-email + per-IP cooldown (e.g., 1 send / 60s, N / hour) stored alongside the OTP row; optional captcha.

### M3 — `sales_count` non-atomic increment (lost-update race)
**Evidence:** `app/api/update-order-status/route.ts:63–67` and `app/api/chat/rooms/[roomId]/deliver/route.ts:81–85` both do `select sales_count` → `update sales_count = currentSales + 1`.
**Repro:** Two orders for the same product completed concurrently: both read `N`, both write `N+1` → one sale lost.
**Root cause:** Read-modify-write instead of an atomic DB increment.
**Risk:** Under-counted `sales_count` (data integrity / analytics drift). Note: **duplicate-completion double-count is correctly prevented** by the `previousStatus !== "completed"` / `row.status !== "Completed"` guards — this finding is strictly the concurrency race.
**Fix:** Use an atomic increment (Postgres `update ... set sales_count = sales_count + 1`, an RPC, or a trigger).

### M4 — No application-level rate limiting on authentication
**Evidence:** `app/login/page.tsx` (Supabase `signInWithPassword` with no throttle), `register`, `verify/*`.
**Risk:** Credential brute force / enumeration / automated abuse beyond Supabase's own limits.
**Fix:** Add per-IP/account throttling (middleware or edge) and lockout/backoff.

### M5 — `/api/admin/analytics` returns 500 (not 403) when unauthorized
**Evidence:** `app/api/admin/analytics/route.ts:11` — `await requireRole(req, ["admin","moderator"])` is **not** wrapped in try/catch, so the thrown `Response` becomes an uncaught error → 500. **Confirmed live:** anonymous `GET /api/admin/analytics → HTTP 500` (every other admin route → 403).
**Root cause:** Missing `try/catch` around the guard (and around the whole handler).
**Risk:** The gate still *denies* (no data leak — queries never run), but wrong status + unhandled-error path is fragile and inconsistent; any internal error also surfaces as a bare 500.
**Fix:** Wrap `requireRole` in try/catch returning 403 (pattern used by all other routes).

---

## LOW / INFORMATIONAL

### L1 — `/api/settings` publicly dumps the whole `store_settings` table
**Evidence:** `app/api/settings/route.ts:25–37` — `select key,value` from `store_settings`, returned to anonymous callers. **Confirmed live:** `GET /api/settings → 200` with payment fields.
**Risk:** Today it's payment display info (intended public). But it returns **every** row, so any future sensitive key stored in `store_settings` would leak publicly.
**Fix:** Return an explicit allowlist of public keys.

### L2 — Notification routes allow suspended/banned users
**Evidence:** `app/api/notifications/{route,read,read-all}/route.ts` use `getAuthContext` (no status check) instead of `requireActiveUser` (which rejects Suspended/Banned).
**Risk:** Minor — suspended/banned users can still read/clear their own notifications.
**Fix:** Use `requireActiveUser` for consistency.

### L3 — Admin pages are protected client-side only (no middleware)
**Evidence:** No `middleware.ts`; `app/admin/admin-guard.tsx` runs in `useEffect`.
**Risk:** Brief content flash before redirect; not a data leak because the data APIs are server-gated. Defense-in-depth gap.
**Fix:** Add Next middleware to gate `/admin/**` server-side.

### L4 — Orphaned staff review routes
**Evidence:** `app/api/product/[id]/reviews/[reviewId]/reply/route.ts` and `.../[reviewId]/route.ts` (DELETE) have no UI after Reviews V1. They remain `requireRole`-gated but are unused attack surface.
**Fix:** Remove if unused.

---

## Phase-by-phase results

- **P2 Auth:** Register requires OTP (`isEmailVerified`) ✓. Login → `/api/auth/me` 403 → suspended/banned redirect ✓. Forgot-password wired to Supabase reset ✓. **Gaps:** M2 (OTP send unthrottled), M4 (no auth rate limit).
- **P3 Roles:** `set-role` hierarchy + owner-only-owner ✓. **C1** (set-status bypass), **H1** (custom-role access broken), **M1** (vip/verified).
- **P4 Commerce:** product CRUD gated (`requireRole`/`requireAdmin`) ✓. Double-completion does **not** double-count ✓. **M3** (race).
- **P5 CRM:** `/admin/customers/**` all `requirePermission("view_users")`; notes/tags/timeline staff-only ✓. No customer-facing IDOR found.
- **P6 Support:** tickets/chat enforce ownership (`user_id === ctx.userId`), internal notes hidden from customers ✓. PATCH ticket requires staff ✓.
- **P7 Community:** review POST = completed-order + one-per-product (DB unique + app check) ✓. Frame priority (override→role→vip→loyalty) and avatar priority (role→vip→loyalty) match design ✓. Profile respects `profile_privacy` ✓.
- **P8 Security:** no IDOR found in chat/tickets/notifications/account; **C1/M1** are authorization gaps; **L1** is over-broad public read. Anonymous probes: all `/api/admin/**` → 403 except analytics → 500.
- **P9 Mobile:** not exercised on real devices in this pass (no device/browser automation available here); auth pages and admin shell use responsive `lg:`/`sm:` breakpoints and a mobile drawer (code-level), but **responsive behavior at 375/390/430/768 was not visually verified** — not marked pass.

---

## Top remediation priority
1. **C1** — add owner/hierarchy protection to `set-status` (and M1 to set-vip/set-verified). *(Highest — Owner takeover.)*
2. **M2 / M4** — rate-limit OTP send and auth.
3. **H1** — resolve the dual role-gating model so dynamic roles work (or document the limitation).
4. **M3** — atomic `sales_count`.
5. **M5 / L1 / L2 / L3** — hardening.
