# Story 5.5: Build HomeViewTemplate and /home Route

Status: done

## Story

As an **authenticated user returning to BrawlIQ**,
I want **a home view that surfaces my followed fighters' upcoming bouts and recent results first**,
so that **the site feels personal and worth returning to** (FR32, Journey 4: returning fan loop).

## Acceptance Criteria

AC1–AC5 are the epic's. AC6–AC11 are the guardrails this repo needs to make them work end-to-end.

1. **Three sections, in this order (UX-DR35).** Signed-in user with ≥1 follow at `/home` sees: (1) followed fighters' **upcoming bouts**, (2) **recent results** for followed fighters, (3) **this week's events**. Order is the retention contract (user-journey-flows.md): your fighters first, generic content last.
2. **Empty state.** With zero follows the page shows warm copy exactly: "You're not following anyone yet. Tap the star on any fighter to start." plus a CTA link to browse fighters (`/ufc/fighter` — see Dev Notes for the league slug). No empty section headings, no blank page, no error.
3. **Signed-out access.** An unauthenticated visit to `/home` never renders personalized content. **Resolution of an epic-vs-implementation conflict:** the epic says "redirect to `/`", but Story 5.2's proxy already redirects protected paths to `/auth/signin?next=/home` (better: lands the user back on `/home` after Google sign-in) and `/home` is already in `PROTECTED_PREFIXES`. **Keep the proxy behavior.** The page additionally guards itself (defense in depth — see Task 3).
4. **Server-rendered + streaming.** The page is a Server Component; each of the three sections is wrapped in its own `<Suspense>` with a skeleton fallback so they stream independently (the follows read is a single fast indexed query awaited first).
5. **Post-sign-in lands on `/home`.** Flip `DEFAULT_POST_SIGNIN_PATH` from `"/"` to `"/home"` (Story 5.2's own note: "Story 5.5 flips `DEFAULT_POST_SIGNIN_PATH`") and update everything that encodes the old default.
6. **Data scope.** "Followed fighters' bouts" = scheduled fights where fighter A **or** B is a followed fighter, **plus** followed fights themselves. Followed **events** surface in section 3 (they are not expanded into their whole card). Orphan follow rows (target deleted — `follows.target_id` has no FK) are silently ignored (inner joins / missing-row skips); never an error.
7. **Cards reuse existing components.** Bouts and results render with `FightCard` (with the same prediction/result prop mapping the event page uses); events with `EventCard`. No new visual treatment, no gambling-style odds (project rule).
8. **Per-user data never enters a cached function.** The home queries are plain async functions — **no `"use cache"`**, no `cacheTag` — because the output depends on the caller. Follows are read via `withUserContext` (RLS); the *public* fight/fighter/event/prediction reads use the module `db` **outside** the `withUserContext` callback.
9. **Follow/unfollow keeps `/home` fresh.** The 5.4 Server Actions call `revalidatePath("/home")` on success (client Router Cache would otherwise show a stale `/home` after you unfollow someone). This is the carry-forward noted in `app/actions/follows.ts`.
10. **Private page hygiene.** `/home` is `noindex` (metadata `robots: { index: false, follow: false }`), not in the sitemap, and disallowed in `robots.ts` if that file lists disallows (verify; add `/home` if missing).
11. **Accessibility.** One `<h1>`, section headings as `<h2>`, lists as real lists, cards keep their existing ≥44px targets; all states (full, empty, section-empty, skeleton) pass `vitest-axe`.

## Tasks / Subtasks

- [x] Task 1: Shared enrichment helpers — extract, don't copy (AC: 7, 8)
  - [x] 1a. Extract the "latest prediction per fight + outcomes for completed fights" batch logic from `app/lib/db/queries/events.ts` (steps 5–6) into a reusable helper (e.g. `app/lib/db/queries/fight-enrichment.ts`: `loadPredictionsAndOutcomes(fightRows)` returning the two Maps / enriched `PredictionData`/`PredictionOutcomeData`). `events.ts` must call it. **`events.test.ts` must pass unmodified** (it is the regression guard).
  - [x] 1b. Extract the `FightCard` prop mapping (`resultProp` + `predictionProp` incl. `favoredWon` via `isPredictionGraded`/`deriveFavoredWon`) from `EventPageTemplate.tsx` into a pure util (e.g. `app/lib/utils/fightCardProps.ts`) used by both templates. **`EventPageTemplate.test.tsx` must pass unmodified.**
- [x] Task 2: Home data layer (AC: 6, 8)
  - [x] 2a. Create `app/lib/db/queries/home.ts` (`import "server-only"`, **no** `"use cache"`). `getFollowedTargets(userId)`: `withUserContext(userId, tx => select targetType,targetId from follows where user_id = userId order by created_at desc, { ensureUser: false })` → `{ fighterIds, fightIds, eventIds }` (Sets/arrays). Wrap per-request with React `cache()` so the three sections share one read.
  - [x] 2b. `getUpcomingBouts(targets)`: fights `status = 'scheduled'` joined to `events` where upcoming = `eventDate IS NULL OR eventDate >= now` (the existing definition in `events-directory.ts`), and `(fighterAId IN F OR fighterBId IN F OR fights.id IN fightIds)`; order by `events.eventDate asc nulls last, boutOrder asc`; `limit UPCOMING_LIMIT` (20). Batch-fetch the fighters, events and predictions (Task 1a) — no N+1.
  - [x] 2c. `getRecentResults(targets)`: fights `status = 'completed'` with the same participant predicate, ordered by `events.eventDate desc`, `limit RESULTS_LIMIT` (10); include outcomes (Task 1a).
  - [x] 2d. `getThisWeekEvents(targets)`: events with `eventDate` in `[now, now + 7d]` (the same window `EventCard`'s `this-week` state uses) **union** followed events with `eventDate >= now` (or null); de-duplicate, order by date asc, `limit EVENTS_LIMIT` (6); also return `leagueSlug` per event (join `leagues`) for hrefs.
  - [x] 2e. **Never call `inArray(col, [])`** (invalid/odd in Drizzle): skip the query (return `[]`) when the id set is empty. Skip fights with missing fighter rows (same guard as `events.ts`).
  - [x] 2f. Named exported constants for the limits. Tests mock `db`/`withUserContext` like `follows.test.ts`; assert: empty target sets issue no query; fighter-follow + fight-follow both match; orphans ignored; limits applied; `ensureUser:false` passed on the follows read.
- [x] Task 3: `/home` route (AC: 1–4, 10)
  - [x] 3a. Create `app/home/page.tsx` (architecture: `app/home/page.tsx`). Static shell (`<main>`, `<h1>`) + `<Suspense>` around the async `HomeContent` (reads cookies → must be inside Suspense under `cacheComponents`). `HomeContent`: `getCurrentUserId()`; **if null → `redirect("/auth/signin?next=%2Fhome")`** (the proxy normally handles this first; this is the safety net). Then `getFollowedTargets`; zero follows → empty state; else render `HomeViewTemplate` with the three section slots.
  - [x] 3b. `export const metadata` with title "Your home — BrawlIQ" and `robots: { index: false, follow: false }`.
  - [x] 3c. `app/home/loading.tsx` using `HomeViewTemplateSkeleton`.
  - [x] 3d. Three small async server components (e.g. `app/home/sections.tsx`): `UpcomingBoutsSection`, `RecentResultsSection`, `ThisWeekSection` — each calls its query and renders cards; each is wrapped in its own `<Suspense fallback={<SectionSkeleton />}>` by the template/page.
- [x] Task 4: `HomeViewTemplate` (AC: 1, 2, 7, 11)
  - [x] 4a. Create `app/components/templates/HomeViewTemplate.tsx` (+ `HomeViewTemplateSkeleton`): pure presentational (props = the three section nodes, or the section data — pick data-props if simpler to test; sections order fixed: upcoming → results → this week). Section `<h2>`s: "Upcoming for your fighters", "Recent results", "This week". Per-section empty copy when the user has follows but a section is empty (e.g. "No upcoming bouts for the fighters you follow.", "No recent results yet.", "No events this week.").
  - [x] 4b. Empty-state component (zero follows): exact copy from AC2 + a "Browse fighters" CTA (`Button`-styled link to `/ufc/fighter`).
  - [x] 4c. Each upcoming/result item = `FightCard` (props from Task 1b) + a "View fight →" link, like `EventPageTemplate`; each event = `EventCard`.
- [x] Task 5: Auth plumbing (AC: 3, 5, 9)
  - [x] 5a. `app/lib/auth/paths.ts`: `DEFAULT_POST_SIGNIN_PATH = "/home"`; update its comment. Fix every test/doc that hardcodes the old default (`paths.test.ts` uses the constant — confirm; callback/signin tests, `docs/auth.md` "Default post-sign-in path" bullet and the manual checklist that says "→ `/`").
  - [x] 5b. `app/actions/follows.ts`: `revalidatePath("/home")` after a successful follow **and** unfollow (only on `ok: true`); remove the "Story 5.5 must revalidate" comment; extend `follows.test.ts` (mock `next/cache`; assert called on success, **not** on failure/invalid/unauthenticated).
  - [x] 5c. `robots.ts`: add `/home` to disallow if it enumerates disallows (+ test). Confirm `/home` is not emitted by `sitemap.ts`.
- [x] Task 6: Tests (AC: all)
  - [x] 6a. `HomeViewTemplate.test.tsx`: section order (headings in DOM order); empty-state copy + CTA href; per-section empty copy; each state axe-clean; skeleton axe-clean.
  - [x] 6b. Page/section tests: `HomeContent` redirects when signed out; empty vs populated branch (mock queries, like `AuthControls.test.tsx` — `render(await Component())`).
  - [x] 6c. Queries tests per Task 2f; regression: full suite incl. unmodified `events.test.ts` / `EventPageTemplate.test.tsx`.
- [x] Task 7: Docs + verification (AC: all)
  - [x] 7a. `docs/auth.md`: "Home (Story 5.5)" section — data scope rules, no-cache rule, `revalidatePath("/home")`, manual checklist (sign in → lands on `/home`; follow a fighter on a fighter page → `/home` shows their next bout; unfollow → disappears without a hard refresh; zero follows → empty state; signed out `/home` → sign-in → back on `/home`).
  - [x] 7b. Gate: `npm run typecheck`, `npm run lint`, `npx prettier --check app docs`, `npm test`. Run `next build` **once, at the end** (Supabase connection slots: see caution) and confirm `/home` is not statically prerendered with user data (expect `◐` or `ƒ`, never `○`).
  - [x] 7c. If you want a live check of the home queries against Supabase, **ask Calvin first** (read-only queries are fine to propose; anything that writes needs approval; the sandbox may block reading `.env.local` — Calvin ran a rolled-back smoke script for 5.4 by adding a permission rule himself).

### Review Findings

- [x] [Review][Patch] Event-day visibility (resolved: start-of-UTC-day cutoff + (`live` not in fight_status enum — dropped)) — `getUpcomingBouts`/`getThisWeekEvents` filter `eventDate >= now`, so in-progress bouts and same-day events vanish [app/lib/db/queries/home.ts]
- [x] [Review][Patch] Event-only / orphan-only follows (resolved: show empty state unless a fighter or fight is followed) — currently skips the empty state and shows misleading section copy [app/home/HomeContent.tsx, app/lib/db/queries/home.ts]
- [x] [Review][Patch] Recent results unbounded (resolved: 90-day window constant) [app/lib/db/queries/home.ts getRecentResults]
- [x] [Review][Patch] `getFollowedTargets` is unguarded in `HomeContent`; a DB/RLS failure takes down the whole page (no `app/home/error.tsx`), contradicting the per-section isolation design. Catch it (JSX outside try) and render an error line, or add `app/home/error.tsx` [app/home/HomeContent.tsx:16]
- [x] [Review][Patch] "This week" `limit(6)` ordered purely by date can drop followed upcoming events when ≥6 events fall in the window — order followed events first [app/lib/db/queries/home.ts getThisWeekEvents]
- [x] [Review][Patch] `getRecentResults` tiebreak is `fights.id` (UUID) so same-card results come back in arbitrary order — add `boutOrder` before id [app/lib/db/queries/home.ts getRecentResults]
- [x] [Review][Patch] `loadPredictionsAndOutcomes` calls `inArray(col, [])` on empty input (invalid SQL); only callers guard — add an early return in the helper + a test [app/lib/db/queries/fight-enrichment.ts:17]
- [x] [Review][Patch] AC11 gap: `HomeSectionEmpty` (section-empty / error line) has no `vitest-axe` test [app/components/templates/HomeViewTemplate.test.tsx, app/home/sections.test.tsx]
- [x] [Review][Patch] `getFollowedTargets` test never exercises where/orderBy (stub `tx` ignores them) and orphan targets are untested [app/lib/db/queries/home.test.ts]
- [x] [Review][Patch] Empty-state CTA hand-rolls Button classes on a `Link` instead of reusing the `Button` component (Task 4b) [app/components/templates/HomeViewTemplate.tsx HomeEmptyState]
- [x] [Review][Defer] Section lists silently truncate at 20/10/6 with no "view all" — deferred, UX follow-up (5.6 follows list)
- [x] [Review][Defer] `settle()` catches Next prerender/dynamic signals (needs `unstable_rethrow`) — deferred, pre-existing (already flagged in sprint-status for getCurrentUserId/AuthControls)
- [x] [Review][Defer] Sequential awaits in `enrichFights` (fighters ‖ predictions could be parallel); possible index for OR-of-IN fight lookups — deferred, perf, no measured problem
- [x] [Review][Defer] Deleted/banned user with valid JWT sees "not following anyone" instead of being signed out — deferred, pre-existing (5.3 deferral)

## Dev Notes

### Scope boundaries (do not expand)

- In: `/home` route, `HomeViewTemplate`, home queries, the extractions in Task 1, the default-post-sign-in flip, `revalidatePath("/home")`, robots/noindex.
- Out: `BottomTabBar` and a "Follows" list/tab (5.6 — this is also where orphaned follows get cleaned up; the 5.4 deferral "orphans count toward the cap" stays deferred); a nav "Home" link; stars on cards (still deferred); personalization beyond follows (recommendations are Growth G6); any schema/migration change (none needed — `follows` and its index `idx_follows_user_id_created_at` already exist from 5.3).
- **Flagged, not this story:** `app/page.tsx` (`/`) is still the stock create-next-app template. Signed-out visitors and the TopNav wordmark land there. A real landing page is not in Epic 5's story list — raise with Calvin; do not build one here.

### The two traps

1. **Caching.** Existing queries (`events.ts`, `fighters.ts`, …) are `"use cache"` + `cacheTag`. The home queries depend on the caller, so they must **not** be. Reading cookies (session) must sit inside `<Suspense>` under `cacheComponents: true` — same pattern as `AuthControls` / `FollowButtonSlot`. Do not call cached query functions with a `userId` argument.
2. **RLS boundary.** The module `db` bypasses RLS; `withUserContext` applies it. Rule for this story: the **follows** read goes through `withUserContext(userId, fn, { ensureUser: false })` (read-only → no users upsert); the public data reads use `db` **after** that callback has returned (never inside it, and never `db` inside the callback). `userId` comes only from `getCurrentUserId()`.

### Existing code to reuse (don't reinvent)

| Need | Use |
| --- | --- |
| Verified user id | `getCurrentUserId()` — `app/lib/auth/user.ts` |
| RLS-scoped read | `withUserContext(..., { ensureUser: false })` — `app/lib/db/with-user-context.ts` (5.4 added the option) |
| Follows table / types | `follows`, `Follow`, `FollowTargetType` — `app/lib/db/schema.ts`, `types.ts`; constants in `app/lib/follows/constants.ts` |
| Fight cards | `FightCard` — `app/components/composite/FightCard.tsx` (props: `fighterA/B {name,slug}`, `league`, `weightClass`, `eventDate`, `status`, `result`, `prediction`) |
| Event cards | `EventCard` — `app/components/composite/EventCard.tsx` (`name, slug, league, eventDate, location`); its `this-week` state = next 7 days |
| Prediction mapping | `deriveFavoredFighter`, `deriveFavoredWon`, `isPredictionGraded` — `app/lib/utils/deriveFavoredFighter.ts` |
| Batch fetch pattern | `events.ts` (fighters via `inArray`, latest prediction per fight ordered `generatedAt desc, id desc`, outcomes only for completed fights) |
| Upcoming/past definition | `events-directory.ts` (`eventDate IS NULL OR >= now`) |
| Skeleton convention | `*Skeleton` exports + `loading.tsx` (see `app/[league]/event/loading.tsx`) |
| Async-slot-in-Suspense | `app/components/nav/AuthControls.tsx`, `app/components/composite/FollowButtonSlot.tsx` |
| Redirect target safety | sign-in URL built from a constant path; `safeNextPath` already guards `next` server-side |
| Tokens/classes | `bg-surface`, `text-text-muted`, `font-display text-h2/h3`, `text-body-sm`, `brand-gold` (`app/globals.css`) |

### Data notes

- `fights` has `eventId`, `fighterAId/BId`, `status` (`scheduled|completed|cancelled`), `weightClass`, `boutOrder`, `winnerId`, `method`, `endRound`; `events` has `slug`, `name`, `eventDate` (nullable), `location`, and (via fact columns) `leagueId` → `leagues.slug`. Fight page URL: `/${league}/fight/${event.slug}/${fighterA.slug}-vs-${fighterB.slug}`; event: `/${league}/event/${event.slug}`.
- Multi-league: hrefs need the league slug per row — join `leagues`. Only UFC exists today, so the CTA `"/ufc/fighter"` is hardcoded; use a single named constant (grep for an existing default-league constant before inventing one).
- "Recent" = completed fights ordered by `events.eventDate desc`. Cancelled fights appear in neither section.

### Previous story intelligence (5.4, 5.3, 5.2)

- 5.4: follow state/data must stay out of cached queries; actions return result objects and never throw; `FollowButtonSlot` falls back to an inert star on read failure — apply the same "don't guess" philosophy: if a home section's query throws, render that section's calm error/empty line and `console.error("[home] …")` rather than failing the whole page (each section is isolated by its own Suspense; add a try/catch in the section component).
- 5.4 review: tests must assert behavior (e.g. where-clause scoping, call order), not just "was called". The `PgDialect().sqlToQuery(...)` approach in `follows.test.ts` renders a Drizzle where-clause to SQL + params for assertions.
- 5.3: never use module `db` inside a `withUserContext` callback; `ensureUser: false` is for read-only callers.
- 5.2: protected-path redirect is `/auth/signin?next=<path>` (307/303); `PROTECTED_PREFIXES` already has `/home`; the proxy matcher covers page routes (so `/home` is covered).
- `AGENTS.md`: this is a non-standard Next 16 — read `node_modules/next/dist/docs/01-app/` (caching, `cacheComponents`, `Suspense`/streaming, `loading.js`) before writing the route.

### Build / environment cautions

- Repeated `next build` runs have exhausted Supabase connection slots (`53300`). Run it once at the end.
- Repo is npm. CI has no database — tests must mock the db.
- Windows/OneDrive working dir. Sandbox may block live DB scripts; ask Calvin (he can add a Bash permission rule).
- Nothing is committed automatically; the last pushed commit is `9e048a0` on `dev`.

### Project Structure Notes

- Route: `app/home/page.tsx` (+ `loading.tsx`, `sections.tsx`) — not under `[league]`. Template: `app/components/templates/HomeViewTemplate.tsx` (architecture lists it there). Queries: `app/lib/db/queries/home.ts`. Co-locate `*.test.ts(x)`; `// @vitest-environment node` for non-DOM tests.

### References

- [Source: _bmad-output/planning-artifacts/epics.md#Story 5.5] ACs; UX-DR35; FR32; Journey 4
- [Source: _bmad-output/planning-artifacts/ux-design-specification/user-journey-flows.md] section order is the retention contract; home must feel "yours" within one viewport
- [Source: _bmad-output/planning-artifacts/architecture/project-structure-boundaries.md] `app/home/page.tsx` + `HomeViewTemplate`
- [Source: _bmad-output/implementation-artifacts/5-4-build-followbutton-follow-unfollow-server-actions.md] follow actions, caching rule, review findings
- [Source: _bmad-output/implementation-artifacts/deferred-work.md] orphan follows; 5.5 revalidation carry-forward
- [Source: app/lib/auth/paths.ts] `DEFAULT_POST_SIGNIN_PATH` flip note; `PROTECTED_PREFIXES`
- [Source: app/lib/auth/proxy.ts] protected-path redirect behavior
- [Source: app/lib/db/queries/events.ts, events-directory.ts] batch-fetch + upcoming definitions
- [Source: app/components/templates/EventPageTemplate.tsx] FightCard prop mapping to extract

## Dev Agent Record

### Agent Model Used

Claude Sonnet 5.5 (claude-sonnet-5-5)

### Debug Log References

- The bash tool failed to parse commands whose heredocs contained apostrophes (e.g. "You're"); files with such text were created with the Write tool instead.
- eslint `react-hooks/error-boundaries` rejects JSX inside try/catch → `app/home/sections.tsx` captures the query result with a small `settle()` helper and renders after.
- `next build` (run twice, no connection-slot errors): green; `/home` is `◐ Partial Prerender` (static shell + streamed per-user content), never `○`. The first build logged `[auth] getCurrentUserId failed: … During prerendering, cookies() rejects when the prerender is complete … route "/home"`; the second build did not.

### Completion Notes List

- Task 1: extracted `loadPredictionsAndOutcomes` (`fight-enrichment.ts`) from `events.ts` and `buildFightCardProps` (`app/lib/utils/fightCardProps.ts`) from `EventPageTemplate`; **`events.test.ts` and `EventPageTemplate.test.tsx` pass unmodified**.
- Task 2: `app/lib/db/queries/home.ts` — no `"use cache"`; follows via `withUserContext(..., { ensureUser: false })` wrapped in React `cache()`; public reads via `db` after it returns; empty id sets issue no query; limits 20 / 10 / 6; missing fighter rows skipped.
- Tasks 3–4: `app/home/{page,loading,HomeContent,sections}`, `HomeViewTemplate` (+ list/empty/skeleton pieces). Three sections in fixed order, each in its own Suspense and each failing in isolation; zero follows → exact empty-state copy + `/ufc/fighter` CTA (`DEFAULT_LEAGUE_SLUG` constant added to `app/lib/follows/constants.ts`); page is `noindex`.
- Task 5: `DEFAULT_POST_SIGNIN_PATH` → `"/home"` (signin/callback route tests now reference the constant); follow/unfollow actions call `revalidatePath("/home")` only on success (a revalidate failure is logged, not surfaced); `robots.ts` disallows `/home` and `/account`; sitemap never listed `/home`.
- Verification: typecheck, eslint, prettier (app+docs) clean; 1003/1003 tests (+~50 new); `next build` green.
- 7c (live DB check of the home queries) **not run** — it was optional ("if you want…") and any live run needs Calvin's approval (and a Bash permission rule for `.env.local` access).
- **Not verified:** browser end-to-end (Google round-trip, visuals, the follow → `/home` flow). Run the "Home manual checklist" in `docs/auth.md`.
- **Flag (pre-existing, not changed here):** `getCurrentUserId()` (5.3) and `AuthControls` (5.2) catch every error, including Next's internal prerender/dynamic signals; that produced the one-off `cookies() rejects when the prerender is complete` build log above. Next's documented fix is calling `unstable_rethrow(err)` first in the catch block (a no-op for ordinary errors). Worth a small follow-up; I did not touch those files because they are outside this story's tasks.
- **Flag (product):** `app/page.tsx` (`/`) is still the stock create-next-app template — not addressed here (no story covers it in Epic 5).

### File List

- app/lib/db/queries/fight-enrichment.ts (+ .test.ts) (new)
- app/lib/db/queries/home.ts (+ .test.ts) (new)
- app/lib/db/queries/events.ts (modified — uses the shared helper)
- app/lib/utils/fightCardProps.ts (+ .test.ts) (new)
- app/components/templates/EventPageTemplate.tsx (modified — uses buildFightCardProps)
- app/components/templates/HomeViewTemplate.tsx (+ .test.tsx) (new)
- app/home/page.tsx, loading.tsx, HomeContent.tsx (+ .test.tsx), sections.tsx (+ .test.tsx) (new)
- app/lib/follows/constants.ts (modified — DEFAULT_LEAGUE_SLUG)
- app/lib/auth/paths.ts (modified — default post-sign-in path)
- app/auth/signin/route.test.ts, app/auth/callback/route.test.ts (modified — use the constant)
- app/actions/follows.ts (+ follows.test.ts) (modified — revalidatePath("/home"))
- app/robots.ts (+ robots.test.ts) (modified)
- docs/auth.md (modified)

### Change Log

- 2026-12-07: Implemented the /home route, HomeViewTemplate and home queries; extracted shared prediction/card helpers; flipped the default post-sign-in path to /home; follow actions revalidate /home; /home noindex + robots. 1003/1003 tests, typecheck/lint/prettier clean, next build green. Live DB check and browser E2E not run.
