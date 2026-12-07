# Story 5.4: Build FollowButton + Follow/Unfollow Server Actions

Status: done

## Story

As an **authenticated user**,
I want **to follow a fighter, fight, or event with a single tap**,
so that **the entity will appear on my home view going forward** (FR30, FR31).

## Acceptance Criteria

Epic ACs (verbatim intent) are AC1–AC5; AC6–AC10 are the guardrails this repo's architecture requires to make them work end-to-end.

1. **Optimistic toggle (UX-DR15).** Given the `follows` table exists with RLS (5.3), when a signed-in user taps the star on a fighter, fight, or event, the `FollowButton` flips to its filled-gold "Followed" state immediately (before the server responds).
2. **Server write.** A Server Action writes (or deletes) the `follows` row in the background, scoped to the verified caller via `getCurrentUserId()` + `withUserContext()` (RLS applies). Following is **idempotent** (double-tap / two tabs never errors on the unique index); unfollowing a non-followed target is a no-op success.
3. **Failure reverts.** If the action fails (error result or thrown), the button reverts to its previous state and a `sonner` Toast surfaces a calm error (UX-DR42). The button never gets stuck in the "Toggling" state.
4. **Inline undo (UX-DR42).** After a successful toggle, an inline "Undo" affordance is shown next to the star for ~5 seconds, then disappears. Activating it performs the inverse action (optimistically, same failure handling). Applies to both follow and unfollow.
5. **Signed-out tap.** For a signed-out visitor the control is a link to `/auth/signin?next=<currentPath>` (existing GET route from 5.2) so they land back on the same page after Google sign-in. No Server Action is called, nothing is written.
6. **Accessibility.** `<button aria-pressed>` with accessible name "Follow {name}" / "Unfollow {name}" (name = fighter name / fight title / event name — passed as a prop); ≥44×44px target; visible gold focus ring (global style already exists); the undo control is keyboard-reachable and announced via a polite live region; passes `vitest-axe` in every state (Unfollowed, Followed, Toggling, Error, Undo-visible, Signed-out).
7. **Server Action hardening.** Each action: validates input with zod (`targetType` ∈ `fighter|fight|event`, `targetId` UUID) — never trusts the client; derives the user from the verified session only (never from an argument); returns a discriminated result `{ ok: true } | { ok: false, error: "unauthenticated" | "invalid" | "not-found" | "limit" | "failed" }` and **never throws to the client**; logs unexpected errors with `console.error("[follows] …")` (5.2 precedent).
8. **Target must exist; per-user cap.** (Closes 5.3 deferred items.) Before inserting, verify the target row exists in `fighters` / `fights` / `events` (so users can't follow random UUIDs and orphans aren't created by the app), and cap follows per user (**500**, a named constant) — over the cap returns `{ ok: false, error: "limit" }` and the UI toast says so. A follow whose FK to `public.users` fails (deleted/banned user with a still-valid JWT, a 5.3 deferred item) maps to `unauthenticated`, not an opaque error.
9. **Initial state is per-user and must not break caching.** Fighter/fight/event pages use `"use cache"` queries under `cacheComponents: true`. The user's followed state is **never** put in a cached query or the cached page data; it is read in a small async server component (`FollowButtonSlot`) rendered inside `<Suspense>` with a neutral fallback, so pages stay `◐ Partial Prerender` (verify with `next build` once — see Dev Notes build caution).
10. **Placement.** The button appears in the header of the fighter page, the fight page, and the event page (the three targets). It is **not** added to directory cards / FighterCard / FightCard in this story (see Scope).

## Tasks / Subtasks

- [x] Task 1: Follow queries + Server Actions (AC: 2, 7, 8)
  - [x] 1a. Create `app/lib/db/queries/follows.ts` (server-only, **not** `"use cache"`): `getFollowState(userId, targetType, targetId): Promise<boolean>` via `withUserContext`; `countFollows(tx)`; `targetExists(tx, targetType, targetId)` (select 1 from the right table by id). All take/return plain data; callers pass the `tx`.
  - [x] 1b. Create `app/actions/follows.ts` (`"use server"`) exporting `followTarget(input)` and `unfollowTarget(input)`. Flow: zod-parse → `getCurrentUserId()` (null → `unauthenticated`) → `withUserContext(userId, async (tx) => …)`: follow = exists check → cap check (count) → `insert … onConflictDoNothing()`; unfollow = `delete where user_id = $uid and target_type/target_id`. Catch Postgres `23503` (FK) → `unauthenticated`; everything else → log + `failed`.
  - [x] 1c. Inside the `withUserContext` callback use **only `tx`** (never module-level `db`) — see 5.3 docs.
  - [x] 1d. Do **not** `revalidatePath`/`revalidateTag` for fighter/fight/event pages (follow state isn't in cached data). Add a one-line comment that Story 5.5 must revalidate `/home` when it exists.
- [x] Task 2: `FollowButton` client component (AC: 1, 3, 4, 5, 6)
  - [x] 2a. Create `app/components/atomic/FollowButton.tsx` (`"use client"`). Props: `targetType`, `targetId`, `name`, `initialFollowing: boolean`, `isSignedIn: boolean`, `nextPath: string`, `className?`. Use `useOptimistic` + `useTransition`; ignore taps while a toggle is pending (no double-fire).
  - [x] 2b. States per UX-DR15: Unfollowed (outline star), Followed (gold-filled star — `lucide-react` `Star` with `fill="currentColor"` + `text-brand-gold`), Toggling (optimistic, `aria-busy`), Error (revert + toast).
  - [x] 2c. Undo: after a successful toggle show an inline "Undo" text button (`variant="tertiary"` styling) for 5000 ms (clear the timer on unmount/new toggle); a `role="status"` `aria-live="polite"` region announces "Following {name}" / "Unfollowed {name}".
  - [x] 2d. Signed-out variant: render `<a href={`/auth/signin?next=${encodeURIComponent(nextPath)}`}>` styled as the same star control (accessible name "Sign in to follow {name}"). Use a plain anchor (route handler, not a page) or `next/link` with `prefetch={false}` — prefetching an OAuth-starting route is wrong.
  - [x] 2e. Failure: `toast.error(...)` with a stable id per target; copy: "Couldn't update your follows. Please try again." (limit: "You've reached the 500-follow limit.").
- [x] Task 3: `FollowButtonSlot` server component (AC: 9)
  - [x] 3a. Create `app/components/composite/FollowButtonSlot.tsx` (async server component): `getCurrentUserId()`; if null → render `FollowButton` with `isSignedIn={false}`; else `getFollowState(...)` → `initialFollowing`. Wrap read failures: treat as `initialFollowing=false`, log, don't break the page.
  - [x] 3b. Export a `FollowButtonFallback` (same footprint, unfollowed look, `aria-hidden`/disabled) used as the `<Suspense>` fallback so there is no layout shift.
- [x] Task 4: Wire into the three templates (AC: 9, 10)
  - [x] 4a. Fighter page: in the profile header of `FighterPageTemplate` (`data.fighter.id`, `data.fighter.fullName`, `nextPath` = `/${league}/fighter/${fighterSlug}`).
  - [x] 4b. Event page: in the "Event details" header of `EventPageTemplate` (`data.event.id`, `event.name`, `/${league}/event/${event.slug}` — confirm the slug field name).
  - [x] 4c. Fight page: in the fight header area of `FightPageTemplate` (fight id, "{A} vs {B}" name, matchup path `/${league}/fight/${eventSlug}/${matchupSlug}`). Read the template first; the `<h1>` is `sr-only`, so place the button with the visible kicker/hero, not beside the h1.
  - [x] 4d. Each use is `<Suspense fallback={<FollowButtonFallback />}><FollowButtonSlot … /></Suspense>`. Existing template tests render these synchronously: mock `FollowButtonSlot` (like `AuthControls` tests do) rather than rendering an async server component in RTL.
- [x] Task 5: Tests (AC: all)
  - [x] 5a. `app/actions/follows.test.ts`: signed-out → `unauthenticated` (no DB call); invalid UUID / bad `targetType` → `invalid`; follow happy path inserts with `onConflictDoNothing`; duplicate follow → `ok`; unfollow deletes + no-op success; missing target → `not-found`; at cap → `limit`; FK `23503` → `unauthenticated`; unexpected throw → `failed` + `console.error`; the user id used for the write comes from `getCurrentUserId`, never from input.
  - [x] 5b. `FollowButton.test.tsx`: optimistic flip before the action resolves; revert + toast on `{ok:false}` and on throw; undo visible ~5s (fake timers) then gone; undo performs inverse action; taps ignored while pending; `aria-pressed` / names; signed-out renders the sign-in link with encoded `next`; `vitest-axe` in each state.
  - [x] 5c. Update `FighterPageTemplate/EventPageTemplate/FightPageTemplate` tests for the new slot (mocked); existing assertions must still pass unmodified otherwise.
  - [x] 5d. Add `FollowButton` to the `/styleguide` showcase (precedent: story 1.5 components) with each static state.
- [x] Task 6: Docs + verification (AC: all)
  - [x] 6a. Add a short "Follows" section to `docs/auth.md`: action contract, "don't put follow state in cached queries", cap constant, and a manual checklist (sign out → tap star → lands back signed-in → star filled after refresh; unfollow + undo; two-tab idempotency; second user can't see/affect the first user's follow).
  - [x] 6b. Gate: `npm run typecheck`, `npm run lint`, `npx prettier --check .`, `npm test`. Run `next build` **at most once at the end** (see caution).
  - [x] 6c. Live smoke check against Supabase (the ensure-user upsert from 5.3 review was only mock-tested): **HALT and ask Calvin before running anything that writes to the live DB.**

## Dev Notes

### Scope boundaries (do not expand)

- In: `FollowButton`, two Server Actions, `FollowButtonSlot`, wiring on fighter/fight/event pages.
- Out: `FighterCard`/`FightCard`/directory/search-result stars (each would need a batched per-user follow lookup — belongs with 5.5's follow-graph reads); `/home` and the follows list (5.5); `BottomTabBar` (5.6); account export/delete (5.8/5.9); any schema/migration change (5.3 shipped the table — no 0012 needed).
- Resolved by the story author (not in the epic): "inline undo" is an inline "Undo" button beside the star for 5s, **not** a Sonner toast action — UX spec says inline; Sonner is used only for errors. Cap = 500.

### The caching trap (read first)

`getFighterPageData` / event / fight queries are `"use cache"` + `cacheTag`, and `cacheComponents: true` is on. Anything that reads cookies (session) in the page body without `<Suspense>` makes Next bail out of prerender or error at build. `AuthControls` is the pattern: async server component, reads `getClaims()`, rendered inside `<Suspense fallback=…>`. `FollowButtonSlot` follows exactly that pattern. Never add `userId`/follow state to a cached function's args or return value — it would either leak one user's state to everyone or fragment the cache.

### RLS reality from 5.3 (must obey)

- The plain `db` client is `postgres` and **bypasses RLS**. Use `withUserContext(userId, (tx) => …)` and only `tx` inside (`app/lib/db/with-user-context.ts`). It now also upserts the caller's `public.users` row before switching role, so `follows.user_id` FK should hold; still map `23503` defensively.
- `follows` policies: SELECT/INSERT/UPDATE/DELETE all `to authenticated` with `(select auth.uid()) = user_id`. The app should still filter by `user_id` explicitly (RLS is the backstop).
- Unique index `idx_follows_user_id_target_type_target_id` makes follow idempotent: use Drizzle `.onConflictDoNothing()`.
- `target_id` has **no FK** by design, so the action's existence check (AC8) is the only integrity guard. Verify the `authenticated` role can `SELECT` from `fighters`/`fights`/`events` inside `withUserContext` (they are public-read tables; if a role/RLS issue appears, run the existence check **before** entering `withUserContext` using `db`, which is safe because it reads public data only and uses no user input beyond the already-validated UUID).
- Drizzle types already exist: `Follow`, `NewFollow`, `FollowTargetType` in `app/lib/db/types.ts`; table `follows`, enum `followTargetType` in `schema.ts`.

### Existing code to reuse (don't reinvent)

| Need | Use |
| --- | --- |
| Verified user id | `getCurrentUserId()` — `app/lib/auth/user.ts` (logs failures, returns `null` when signed out) |
| RLS-scoped DB access | `withUserContext` — `app/lib/db/with-user-context.ts` |
| Sign-in link | `GET /auth/signin?next=` — `app/auth/signin/route.ts`; `next` goes through `safeNextPath` server-side, but still build it from a known internal path, URL-encoded |
| Toasts | `sonner` (`<Toaster>` already mounted in `app/layout.tsx`); stable `id` to dedupe like `AuthErrorToast` |
| Async-slot-in-Suspense pattern | `app/components/nav/AuthControls.tsx` + its test |
| Button styling | `app/components/atomic/Button.tsx` (`tertiary` variant for Undo), `cn` from `app/lib/utils/cn` |
| Icons | `lucide-react` (already a dependency) |
| Validation | `zod` v4 (already a dependency); UUID check also available as `isUuid` (`app/lib/utils/isUuid.ts`) |
| Tokens | `--color-brand-gold`, `text-text-muted`, `danger` — `app/globals.css`; global 2px gold focus ring already applied |

### Server Action conventions in this repo

`app/actions/auth.ts` is the precedent: `"use server"` at top, fail-safe behavior, `console.error("[auth] …")` logging. Follow that with a `[follows]` prefix. Server Actions are public POST endpoints — treat every argument as hostile (zod), and remember the proxy only refreshes sessions; it does not authorize actions.

### Previous story intelligence (5.3 + 5.2)

- 5.3 review: swallowed-trigger failure → add self-heal (done in `withUserContext`); weak negative tests were tightened — keep tests behavior-asserting, not vacuous (e.g. assert `getSession` absent, assert no DB call on signed-out).
- 5.3 deferred items assigned to this story: target-existence validation, per-user cap, deleted/banned-user JWT → FK error mapping. All are in AC8.
- 5.2 review: `safeNextPath` is the open-redirect guard; auth routes must never be a `next` target; session cookies are `HttpOnly`, so **no client-side Supabase session reads** — the signed-in flag must come from the server slot as a prop.
- `proxy.ts` protects `/home` and `/account` only; fighter/fight/event pages stay public, which is why the signed-out state must be handled in the component, not by a redirect.

### Build / environment cautions (from sprint-status history)

- Repeated local `next build` runs have exhausted Supabase connection slots (`53300`) before. Run build once, at the end.
- Repo is **npm**, not pnpm. CI has no database; tests must not need one.
- This is Next 16 (`middleware` → `proxy`); read the relevant guide in `node_modules/next/dist/docs/` for Server Actions + `cacheComponents` before writing code, per `AGENTS.md`.
- Windows/OneDrive working dir: if mypy/venv instability appears it is unrelated (Python side).

### Project Structure Notes

- Architecture lists `FollowButton.tsx` under `app/components/atomic/` — matches. Server component slot goes in `composite/`. Actions in `app/actions/` (sibling of `auth.ts`). Queries in `app/lib/db/queries/` (sibling files use the same naming and a co-located `*.test.ts`).
- Co-locate tests next to files (repo convention); `// @vitest-environment node` header for non-DOM tests.

### References

- [Source: _bmad-output/planning-artifacts/epics.md#Story 5.4] ACs; UX-DR15 (FollowButton states), UX-DR42 (feedback patterns), Journey 1 mechanics
- [Source: _bmad-output/planning-artifacts/ux-design-specification/component-strategy.md#FollowButton] anatomy, states, `aria-pressed`, label
- [Source: _bmad-output/planning-artifacts/ux-design-specification/ux-consistency-patterns.md] inline state change + 5s undo
- [Source: _bmad-output/implementation-artifacts/5-3-create-users-follows-tables-rls-policies.md] RLS, `withUserContext`, review findings
- [Source: _bmad-output/implementation-artifacts/deferred-work.md] 5.3 items routed to 5.4
- [Source: docs/auth.md#User data & row-level security (Story 5.3)]
- [Source: app/components/nav/AuthControls.tsx] async-slot-in-Suspense pattern
- [Source: app/actions/auth.ts] Server Action precedent

## Dev Agent Record

### Agent Model Used

Claude Sonnet 5.5 (claude-sonnet-5-5)

### Debug Log References

- Template tests initially failed with `DATABASE_URL is not set`: the templates imported `FollowButtonFallback` from `FollowButton.tsx`, which imports the Server Actions → db client. Fixed by moving the fallback (and shared star/class) into `FollowButtonFallback.tsx` (no action import), and stubbing `FollowButtonSlot` in template tests.
- `next build` run once: green; fighter/fight/event routes remain `◐ Partial Prerender` (AC9).

### Completion Notes List

- All tasks done. 6c (live Supabase smoke check, Calvin-approved) PASSED: one transaction, always rolled back (public.users still 2 rows afterwards). Verified live: deleting a users row then running withUserContext's ensure-user SQL restores it; the `authenticated` role can read fighters/fights/events (existence check works); follow is idempotent (double insert → 1 row); unfollow removes it. The Server Actions themselves were not driven end-to-end (needs a browser session).
- Actions: `followTarget`/`unfollowTarget` (zod → session user → `withUserContext`/`tx` only; existence check, 500 cap, `onConflictDoNothing`, FK 23503 → unauthenticated, never throw). Queries in `app/lib/db/queries/follows.ts` (not cached).
- UI: `FollowButton` uses plain state + ref guard (not `useOptimistic`) for deterministic revert/undo; inline Undo for 5000 ms (exported `UNDO_WINDOW_MS`); polite live region; signed-out is a plain `<a href="/auth/signin?next=…">`.
- Placement: fighter hero, event header (beside h1), fight header (beside the event back-link, since the h1 is sr-only). Directory/card stars intentionally out of scope.
- Verification: typecheck, eslint, prettier (app+docs) clean; 942/942 tests (+~60 new); `next build` green.
- Not verified: browser end-to-end (Google round-trip, visual gold-fill/undo) — follow the new checklist in `docs/auth.md`.

### File List

- app/actions/follows.ts (+ .test.ts) (new)
- app/lib/db/queries/follows.ts (+ .test.ts) (new)
- app/components/atomic/FollowButton.tsx (+ .test.tsx) (new)
- app/components/atomic/FollowButtonFallback.tsx (new)
- app/components/composite/FollowButtonSlot.tsx (+ .test.tsx) (new)
- app/components/templates/FighterPageTemplate.tsx (+ .test.tsx) (modified)
- app/components/templates/EventPageTemplate.tsx (+ .test.tsx) (modified)
- app/components/templates/FightPageTemplate.tsx (+ .test.tsx) (modified)
- app/lib/follows/constants.ts (new — shared cap/types/FK name, review patch)
- app/lib/db/with-user-context.ts (+ .test.ts) (modified — `ensureUser` opt-out, review patch)
- app/styleguide/page.tsx (modified)
- docs/auth.md (modified)

### Change Log

- 2026-12-07: Implemented FollowButton, follow/unfollow Server Actions, FollowButtonSlot and page wiring; live smoke check (6c) passed (rolled-back transaction); story → review.

### Review Findings

Code review 2026-12-07 (Blind Hunter, Edge Case Hunter, Acceptance Auditor). Acceptance Auditor: no outright AC failures. 1 decision-needed, 14 patch, 2 defer, ~15 dismissed.

- [x] [Review][Decision→Patch, Calvin chose (a): opt-out for the read path] Every signed-in page view runs `withUserContext`, which now also upserts `public.users` (a write transaction) just to render a star. Options: (a) add an opt-out (`withUserContext(userId, fn, { ensureUser: false })`) used only by the read path `getFollowState` — writes keep the self-heal; (b) keep as is (simplest, matches 5.3 design); (c) cache nothing but dedupe per request. [app/lib/db/with-user-context.ts, app/lib/db/queries/follows.ts]
- [x] [Review][Patch] At-cap re-follow returns `limit` instead of idempotent success (AC2 vs AC8): check for an existing row first and return ok; run existence + cap checks only for a new follow [app/actions/follows.ts]
- [x] [Review][Patch] Cap check is racy (count then insert): take `pg_advisory_xact_lock` keyed on the user id before counting [app/actions/follows.ts]
- [x] [Review][Patch] Any 23503 maps to "unauthenticated": only map the `follows_user_id_users_id_fk` constraint, everything else → `failed` [app/actions/follows.ts]
- [x] [Review][Patch] A failed follow-state read renders "Follow" for a possible follower; Undo would then silently unfollow — render the inert fallback instead [app/components/composite/FollowButtonSlot.tsx]
- [x] [Review][Patch] `useState(initialFollowing)` never reconciles with a changed prop — sync when not in flight [app/components/atomic/FollowButton.tsx]
- [x] [Review][Patch] State set / new undo timer after unmount while a write is in flight — add a mounted guard [app/components/atomic/FollowButton.tsx]
- [x] [Review][Patch] Live-region text can repeat identically (no announcement) and stays stale after a failure — clear it at toggle start [app/components/atomic/FollowButton.tsx]
- [x] [Review][Patch] Focus is lost when the Undo button times out/unmounts while focused; give Undo a min width — move focus back to the star [app/components/atomic/FollowButton.tsx]
- [x] [Review][Patch] After an `unauthenticated` result the button stays in signed-in mode and retries fail forever — switch to the sign-in link [app/components/atomic/FollowButton.tsx]
- [x] [Review][Patch] "500" is hardcoded in the toast and the type/enum list is triplicated — share constants (no server-only) between action, query and button [app/lib/follows/constants.ts (new)]
- [x] [Review][Patch] Event header: h1 in a flex row without `min-w-0` can overflow on mobile with long names [app/components/templates/EventPageTemplate.tsx]
- [x] [Review][Patch] Styleguide: the new FollowButton section sits under the SearchCommandMenu comment — fix comment placement [app/styleguide/page.tsx]
- [x] [Review][Patch] Weak tests: unfollow/getFollowState don't assert the where clause scopes by userId/targetType/targetId; "clears timer on unmount" only asserts not.toThrow; add at-cap-re-follow and wrong-constraint cases [app/actions/follows.test.ts, app/lib/db/queries/follows.test.ts, app/components/atomic/FollowButton.test.tsx]
- [x] [Review][Defer] Orphaned follows (target deleted; `target_id` has no FK) still count toward the 500 cap and there is no UI to remove them — deferred, add a follows list/cleanup in 5.5
- [x] [Review][Defer] No test exercises real Postgres RLS / Drizzle query shapes (all tests mock `tx`) — deferred, CI has no database by design; the 5.4 rolled-back live smoke check covered the SQL once
- 2026-12-07: Code review — 15 patches applied (at-cap idempotent re-follow, advisory lock for the cap race, FK constraint-name mapping, inert fallback on a failed state read, prop sync / unmount guard / live-region reset / focus handling / session-expired link in FollowButton, shared constants, read-only `getFollowState` skips the users upsert, test hardening); 2 deferred. 955/955 tests, typecheck/lint/prettier clean. Not re-run after patches: `next build`, live smoke script. Not live-verified: `pg_advisory_xact_lock(hashtextextended(...))` as the `authenticated` role and the `ensureUser: false` read path.
