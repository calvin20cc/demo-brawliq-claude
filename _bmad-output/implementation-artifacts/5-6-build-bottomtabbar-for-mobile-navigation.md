# Story 5.6: Build BottomTabBar for Mobile Navigation

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As an **authenticated user on mobile**,
I want **a persistent bottom tab bar with Home, Explore, Follows, and Account**,
so that **I can navigate the four main surfaces without scrolling to the top** (UX-DR37).

## Acceptance Criteria

AC1–AC5 are the epic's. AC6–AC12 are the guardrails this repo needs to make them work end-to-end (see "Open Questions" — AC3/AC6/AC7 encode the recommended defaults for ambiguities in the epic; Calvin confirmed all five on 2026-12-15).

1. **Four tabs, mobile.** Below the breakpoint (see AC3) every page renders a `BottomTabBar` with four tabs in this order: **Home** (`/home`), **Explore** (`/ufc/fighter`), **Follows** (`/follows`), **Account** (`/account`). Each has an icon (lucide-react) **and** a visible text label.
2. **Active tab.** The active tab gets a **gold underline above the icon** (`brand-gold`) and `aria-current="page"`. Active-tab rule (single pure function, unit-tested): `/home` → Home; `/follows` → Follows; `/account` and `/account/*` → Account; **everything else** (incl. `/`, `/ufc/...`, `/compare`, `/search`) → Explore.
3. **Breakpoint.** The bar is visible **below `lg`** (`lg:hidden`) and the desktop secondary nav (AC8) is visible from `lg` up (`hidden lg:flex`), so there is never a viewport with neither. _The epic text says "below the `md` breakpoint" for the bar and "≥`lg`" for the replacement row, which leaves 768–1023px with no nav at all; the UX spec says tablet is "enlarged mobile" and the secondary row appears on `lg+`. Recommended default: switch at `lg`. See Open Question 2._
4. **Tap targets ≥44px (NFR-A2).** Each tab is ≥44px tall and fills an equal quarter of the bar width (the whole tab is the link, not just the icon).
5. **Keyboard + screen readers.** The bar is a `<nav aria-label="Primary">` (distinct from TopNav's "Main navigation") containing a list of real links; visible focus ring on each; icons are `aria-hidden`; link text is the accessible name; passes `vitest-axe` in both active and inactive states.
6. **Shown to everyone, not only signed-in users.** The bar is rendered by the root layout with no cookie read (so it adds no dynamic bailout). A signed-out visitor who taps Home/Follows/Account is sent through the existing proxy redirect to `/auth/signin?next=…` and lands back on the tab after sign-in. _Epic says "authenticated user" but also "any page"; rendering unconditionally keeps the shell static and matches the UX spec ("permanent on mobile"). See Open Question 3._
7. **Destinations must exist (no 404 tabs).** `/follows` and `/account` don't exist yet. Add **minimal** server-rendered pages so the tabs work (details in Task 4): `/follows` lists the caller's follows grouped by type with an unfollow control and a warm empty state; `/account` shows the signed-in email and a Sign out button. Both: `noindex`, in `PROTECTED_PREFIXES` (`/follows` added; `/account` already there), disallowed in `robots.ts`. **Out of scope:** data export (5.8), account deletion (5.9), orphan cleanup UI, any account settings. See Open Question 1.
8. **Desktop secondary nav (≥`lg`).** A `SecondaryNav` row renders directly under the TopNav with the **same four destinations** and the same active rule (text links, no icons, active = gold underline + `aria-current`). Same `<nav>` landmark rules as AC5 (`aria-label="Secondary"`). _UX spec words this as "direct browse-tab access"; recommended default is the same four tabs so mobile and desktop share one source of truth. See Open Question 4._
9. **Content is never hidden behind the bar.** Add bottom padding to the page shell equal to the bar height + `env(safe-area-inset-bottom)` below `lg` (e.g. on the `children` wrapper in `app/layout.tsx`), so the last card/footer is fully reachable. The bar itself is `fixed inset-x-0 bottom-0`, `z-40` (same layer as TopNav), `pb-[env(safe-area-inset-bottom)]`, solid `bg-surface` with `border-t border-border`.
10. **Toasts clear the bar.** The sonner `<Toaster position="bottom-center">` must not render underneath the bar on mobile — offset it (sonner `mobileOffset`/`offset` prop; verify the prop name in the installed version) by the bar height. Desktop offset unchanged.
11. **No layout shift / hydration safety.** Active state derives from `usePathname()` in a client component; the bar sits inside `<Suspense fallback={<BottomTabBarFallback/>}>` (the fallback renders the same four tabs with none active, so layout is stable). See the `cacheComponents` note in Dev Notes.
12. **Tests + gate.** Unit tests for the active-tab function, the bar, the secondary nav, both new pages and the follows query; axe for every new UI state; typecheck, lint, prettier, full suite green; `next build` once at the end.

## Tasks / Subtasks

- [x] Task 1: Shared nav config + active-tab function (AC: 1, 2, 3, 8)
  - [x] 1a. `app/lib/nav/primaryNav.ts` (pure, no React/Next imports): `PRIMARY_NAV` = `[{ key, label, href }]` for Home/Explore/Follows/Account, and `getActiveNavKey(pathname: string)` implementing AC2. Explore href uses `DEFAULT_LEAGUE_SLUG` from `app/lib/follows/constants.ts` (`/${DEFAULT_LEAGUE_SLUG}/fighter`) — do not hard-code `ufc`. Normalise the pathname like `isProtectedPath` does (decode, collapse slashes) so `/%68ome` and `//home` resolve the same as the router.
  - [x] 1b. `primaryNav.test.ts`: every AC2 mapping, trailing slash, query-less only (pathname has no search), `/account/data-export` → Account, `/homepage` is **not** Home (exact match / `startsWith(prefix + "/")`, not a bare prefix), `/follows-foo` is not Follows, encoded/double-slash variants.
- [x] Task 2: `BottomTabBar` (AC: 1, 2, 4, 5, 9, 11)
  - [x] 2a. `app/components/nav/BottomTabBar.tsx` — `"use client"`; `usePathname()` → `getActiveNavKey`; `<nav aria-label="Primary">` > `<ul>` > 4 `<li><Link>`; icons `Home`, `Compass`, `Star`, `User` from `lucide-react` (`aria-hidden`); active: gold bar above the icon (an absolutely-positioned 2px `bg-brand-gold` span at the top edge of the tab, `aria-hidden`) + `text-brand-gold`, inactive `text-text-muted hover:text-text`; `min-h-[44px]` (aim for ~56px incl. label), `flex-1`, `focus-visible` ring using the existing ring token (match TopNav/Button usage). `lg:hidden`. Honour `prefers-reduced-motion` (no animation needed — colour change only).
  - [x] 2b. `BottomTabBarFallback` (same markup, no active tab) exported from the same file or a sibling, for the `<Suspense>`.
  - [x] 2c. `BottomTabBar.test.tsx`: renders 4 links with the right hrefs/labels in order; the active tab has `aria-current="page"` and the others don't (mock `next/navigation`'s `usePathname` per case); landmark has the accessible name; no tab is active-by-default in the fallback; axe passes (inactive + each active state is overkill — cover Home-active and Explore-active).
- [x] Task 3: `SecondaryNav` + layout wiring (AC: 3, 8, 9, 10, 11)
  - [x] 3a. `app/components/nav/SecondaryNav.tsx` — client, `hidden lg:flex`, `<nav aria-label="Secondary">`, same `PRIMARY_NAV` + `getActiveNavKey`, text links, `min-h-[44px]`, active = gold underline + `aria-current="page"`. Sits in a `border-b border-border` row under the TopNav, aligned to the TopNav's `max-w-screen-xl px-4` container. Not sticky (TopNav stays the only sticky element — avoids two stacked sticky bars).
  - [x] 3b. `app/layout.tsx`: render `<SecondaryNav/>` right after `<TopNav/>` and `<BottomTabBar/>` after the content wrapper, each in its own `<Suspense fallback={…}>`. Add bottom padding to the content wrapper below `lg` (AC9; e.g. `pb-[calc(3.5rem+env(safe-area-inset-bottom))] lg:pb-0` — match the final bar height). Offset the `<Toaster>` (AC10).
  - [x] 3c. Tests: `SecondaryNav.test.tsx` (links, `aria-current`, axe). Layout has no test file today and importing `next/font` in vitest is painful — don't add one; cover wiring by the component tests + the manual checklist (Task 6).
- [x] Task 4: Minimal `/follows` and `/account` pages (AC: 7)
  - [x] 4a. **Query** `app/lib/db/queries/follows-list.ts` (`server-only`, **no `"use cache"`** — per-user): `getFollowsList(userId)` reads the caller's follows via `withUserContext(userId, fn, { ensureUser: false })` ordered `createdAt desc`, then — **outside** the callback, using module `db` — resolves display data for each target: fighters (`fullName`, `slug`), events (`name`, `slug`, `eventDate`, league slug via join), fights (fighter A/B names + slugs + event slug + league slug). Batch with `inArray` (no N+1; guard empty arrays — `inArray(col, [])` is invalid SQL). **Orphan follows (target row missing) are returned separately as a count, not rendered as rows** (cleanup UI stays deferred; the 5.4 deferral "orphans count toward the 500 cap" remains open — but surface the count so the page can say "N follows point to items that no longer exist"). Reuse `getFollowedTargets` if it fits; otherwise note why not.
  - [x] 4b. **`/follows` page** `app/follows/page.tsx` (+ `FollowsContent.tsx`, `loading.tsx`): Server Component; `metadata.robots = { index: false, follow: false }`; one `<h1>`, three `<h2>` groups (Fighters / Fights / Events) — **omit empty groups**; each row = link to the target page + the existing `FollowButton` in its "following" state so it can be unfollowed (reuse `FollowButton`/`FollowButtonSlot` from 5.4 — do not write a second follow control; check its props/initial-state API first and pass the known state so no per-row read happens). Zero follows → the same warm copy and CTA as `/home`'s empty state (extract `HomeEmptyState`'s copy into a shared constant/component rather than duplicating the string). Signed-out safety net: `getCurrentUserId()` → `redirect("/auth/signin?next=%2Ffollows")` (same pattern as `HomeContent`). Per-user read sits inside `<Suspense>` (cacheComponents). `follow`/`unfollow` Server Actions must also `revalidatePath("/follows")` (extend the `revalidateHome` helper in `app/actions/follows.ts` — it currently revalidates `/home` only; keep the existing try/catch-and-log behaviour).
  - [x] 4c. **`/account` page** `app/account/page.tsx`: Server Component, `noindex`; shows the signed-in email (from `getClaims`, same source as `AuthControls`) and a **Sign out** `<form action={signOut}>` button (reuse `signOut` from `app/actions/auth` and the `Button` component). Signed-out safety net as above (`next=%2Faccount`). No other content — placeholders for export/delete belong to 5.8/5.9 and must not link to routes that don't exist.
  - [x] 4d. `app/lib/auth/paths.ts`: add `"/follows"` to `PROTECTED_PREFIXES`; extend `paths.test.ts`. `app/robots.ts`: add `"/follows"` to `disallow`; extend `robots.test.ts`. Confirm neither page is in `sitemap.ts` (it should never list them).
  - [x] 4e. Tests: `follows-list.test.ts` (mock db like `home.test.ts`: where-clause scoped to the user via `PgDialect().sqlToQuery`, grouping, empty-array guards issue no query, orphan targets counted not rendered), `FollowsContent` (empty state, grouped lists, orphan notice, redirect when signed out, calm error line when the read throws — same pattern as `HomeContent`), account page (email shown, sign-out form present, redirect when signed out). Axe on each state. Extend `follows.test.ts` for the second `revalidatePath("/follows")`.
- [x] Task 5: Docs (AC: all)
  - [x] 5a. `docs/auth.md`: short "Navigation (Story 5.6)" section — tab destinations, active-tab rule, `lg` switch, why the bar is unconditional, `/follows` + `/account` scope, manual checklist (mobile viewport: bar visible on `/`, `/ufc/fighter`, a fight page; tabs navigate; active underline moves; content not hidden behind the bar at the bottom; toast not covered; signed out → tap Follows → sign-in → lands on `/follows`; ≥1024px: bar gone, secondary row present).
- [x] Task 6: Verification (AC: 12)
  - [x] 6a. Gate: `npm run typecheck`, `npm run lint`, `npx prettier --check app docs`, `npm test`. `next build` **once, at the end** (Supabase connection slots — see caution). `/follows` and `/account` must not be fully static (`◐`/`ƒ`, never `○` with user data).
  - [x] 6b. Visual check at 360px, 768px and 1024px if a browser is available; otherwise list it under "NOT done" in Completion Notes (do not claim it).

### Review Findings

- [x] [Review][Patch] Unfollow on `/follows` loses its inline Undo (resolved: stop revalidating `/follows` from the actions; `/home` unchanged) — `revalidatePath("/follows")` refreshes the page so the row (and FollowButton's 5s Undo) unmounts immediately; unfollowing the last row swaps the list for the empty state. Options: (a) stop revalidating `/follows` from the actions (no `staleTimes` is configured, so dynamic pages aren't client-cached and `/follows` is fresh on every visit anyway), (b) keep as is, (c) skip revalidation only on unfollow. [app/actions/follows.ts, FollowsViewTemplate] (auditor+blind+edge)
- [x] [Review][Patch] Active-tab fallthrough (resolved: Explore only on an explicit list — `/`, `/{league}/…`, `/compare/…`, `/search` — no active tab elsewhere; update AC2 note + tests) marks Explore current on `/auth/*`, 404s and error pages (false `aria-current`), and the bars render there too. AC2 says "everything else → Explore". Options: (a) Explore only on an explicit list (`/`, `/{league}/…`, `/compare/…`, `/search`), no active tab elsewhere, (b) keep the spec rule. [app/lib/nav/primaryNav.ts] (blind+edge)
- [x] [Review][Patch] Add `viewportFit: "cover"` viewport export (resolved: add it) — currently missing, so `env(safe-area-inset-bottom)` resolves to 0 on notched iPhones and the home indicator overlaps the tab bar. Adding it is site-wide (content may extend under the notch in landscape). Options: (a) add `export const viewport = { viewportFit: "cover" }`, (b) leave as is. [app/layout.tsx] (edge)
- [x] [Review][Patch] One CSS variable for the bar height: define `--bottom-tab-bar-h` in `globals.css` and use it for the bar, the page padding and the Toaster offset (replaces three hand-synced `3.5rem`/`4.5rem` values and the unused `BOTTOM_TAB_BAR_HEIGHT` export). Add `scroll-padding-bottom` below `lg` so focused elements and anchors don't land under the bar (WCAG 2.4.11). Restore the desktop Toaster offset at `lg` with a media-query override (AC10) [app/layout.tsx, app/globals.css, app/components/nav/BottomTabBar.tsx] (blind+edge+auditor)
- [x] [Review][Patch] Orphan-only users get the bare empty state and never see the orphan notice — keep the empty state but also show the notice (Task 4a) [app/follows/FollowsContent.tsx]
- [x] [Review][Patch] `/account` treats an empty-string email as signed out (redirect loop) and renders the literal "Account" as the email — separate "signed in" from the display label and omit the address when absent [app/account/AccountContent.tsx]
- [x] [Review][Patch] Share one path normaliser: `primaryNav.normalise` duplicates `isProtectedPath`'s decode/collapse logic — export one helper from `paths.ts` and use it in both [app/lib/auth/paths.ts, app/lib/nav/primaryNav.ts]
- [x] [Review][Patch] `revalidateHome()` now revalidates two paths — rename (e.g. `revalidateFollowPages`) [app/actions/follows.ts]
- [x] [Review][Defer] Orphan follows can't be removed from the UI and count toward the 500 cap — deferred, already tracked from 5.4 (needs a cleanup action)
- [x] [Review][Defer] `redirect()` inside a streamed Suspense child can't change the 200 status — deferred, same pattern as 5.5 `HomeContent`; proxy covers the normal case
- [x] [Review][Defer] `getFollowsList` awaits fighters/events/fights sequentially; fight/event URLs are built inline instead of via a shared helper (also in HomeViewTemplate) — deferred, perf/cleanup
- [x] [Review][Defer] Nav fallbacks render with no active tab until hydration on dynamic routes (brief flash) — deferred, inherent to `usePathname` under `cacheComponents`

## Dev Notes

### Scope boundaries (do not expand)

- In: `BottomTabBar`, `SecondaryNav`, `primaryNav` config + active rule, layout wiring (padding + toaster offset), **minimal** `/follows` and `/account` pages, `/follows` in `PROTECTED_PREFIXES`/robots, the `revalidatePath("/follows")` addition, docs.
- Out: CookieConsent (5.7 — it will also be a bottom-sheet; leave a comment in the layout about stacking order, don't build it), data export (5.8), account deletion (5.9), orphan-follow cleanup UI/endpoint, a nav "Home" link in TopNav, stars on cards, a real landing page for `/` (still the create-next-app template — flagged in 5.5; Explore is `/ufc/fighter` partly because of that), search-in-tab-bar, a league picker, notification badges.

### What exists today (read these before editing)

- `app/layout.tsx` — `TopNav` (client, sticky `top-0 z-40`, `h-14`) with `authSlot` in a Suspense; `<Toaster position="bottom-center" theme="dark" />`; content in `<div className="flex-1 flex flex-col">{children}</div>`. **Preserve** the auth slot, `AuthErrorToast`, ThemeProvider, fonts.
- `app/components/nav/TopNav.tsx` — landmark is `aria-label="Main navigation"`. Don't rename it (TopNav tests rely on it); the new landmarks use different names ("Primary", "Secondary") so screen-reader landmark lists stay distinguishable.
- `app/components/nav/AuthControls.tsx` — pattern for reading claims (`createClient().auth.getClaims()`); the account page should reuse that source, wrapped in the same try/catch ("unreadable session = signed out").
- `app/lib/auth/paths.ts` — `PROTECTED_PREFIXES = ["/home", "/account"]`, `isProtectedPath` (decodes + collapses slashes), `DEFAULT_POST_SIGNIN_PATH = "/home"`. Proxy matcher covers page routes, so new protected pages are gated with no proxy change.
- `app/home/{page,HomeContent}.tsx`, `app/components/templates/HomeViewTemplate.tsx`, `app/lib/db/queries/home.ts` — the pattern to copy for per-user pages: uncached queries, follows via `withUserContext(..., { ensureUser: false })`, public reads via `db` **outside** the callback, `getCurrentUserId()` + defensive redirect, guarded follows read (try/catch outside JSX), `noindex`, `loading.tsx`.
- `app/actions/follows.ts` — `followTarget`/`unfollowTarget`, `revalidateHome()` (try/catch + log, only on success). `FOLLOW_TARGET_TYPES`, `MAX_FOLLOWS_PER_USER`, `DEFAULT_LEAGUE_SLUG` in `app/lib/follows/constants.ts`.
- `app/components/atomic/FollowButton.tsx`, `composite/FollowButtonSlot.tsx` — reuse for unfollow on `/follows`. `Button.tsx` exports `buttonClasses()` (added in 5.5 review) for link-styled buttons; `Button` itself is a `<button>`.
- Tokens: `bg-surface`, `bg-surface-2`, `border-border`, `text-text`, `text-text-muted`, `text-body-sm`, `brand-gold`, `font-display` (`app/globals.css`). Check `globals.css` for a focus-ring token before inventing one.

### The traps

1. **`usePathname` + `cacheComponents`.** Next 16 docs (`use-pathname.md`): with `cacheComponents` enabled, `usePathname` _may require a `Suspense` boundary_ on routes with dynamic params (all of `app/[league]/…`). The bar and secondary nav are in the **root layout**, so they sit over every route — wrap each in `<Suspense fallback={…}>` with a same-shape fallback (AC11) and confirm `next build` doesn't report a missing-Suspense / blocking-route error. Read `node_modules/next/dist/docs/01-app/03-api-reference/04-functions/use-pathname.md` and the `cacheComponents` guide before writing it (AGENTS.md: this isn't the Next.js you know). Do **not** read cookies in the bar — that would make every page dynamic.
2. **Fixed bar overlapping content/toasts/safe area.** `fixed bottom-0` removes the bar from flow: without padding on the content wrapper the footer/last card is unreachable; sonner's bottom-centre toasts render under it; iOS home-indicator needs `env(safe-area-inset-bottom)` (and the viewport meta must allow it — check whether `viewportFit: "cover"` is set in `app/layout.tsx`'s metadata/viewport export; if not, `env()` resolves to 0 and that's acceptable, but don't add `viewportFit` without checking it doesn't change TopNav/other layouts).
3. **Active-tab prefix bugs.** A naive `pathname.startsWith("/home")` also matches `/homepage`; `/account` must also cover `/account/data-export` (5.8). Use exact-or-`prefix/` matching on the normalised path. "Explore" is the fallthrough, so it must stay the _default_ branch, not a positive match list that new routes silently miss.
4. **Per-user data must not enter cached functions.** `getFollowsList` is plain async (no `"use cache"`, no `cacheTag`); follows through `withUserContext`, public data via `db` after the callback returns. Never use `db` inside the `withUserContext` callback.
5. **`inArray([])`** is invalid SQL (bit 5.5 twice) — guard every batch lookup.
6. **Duplicate/competing landmarks.** Two `<nav>`s are visible at different breakpoints only because of CSS `hidden`; `display:none` removes them from the accessibility tree, which is what we want — don't use `sr-only`/`opacity-0` to hide either.

### Previous story intelligence (5.5, 5.4, 5.3, 5.2)

- 5.5 review lessons to apply up front: guard the follows read so a DB failure shows a calm line instead of crashing the page; event-day/date filters use start-of-UTC-day, not `now`; reuse `buttonClasses` rather than hand-rolling button styles on a `Link`; add axe tests for _every_ state including the section-empty/error line; assert where-clause scoping in query tests by rendering SQL (`PgDialect().sqlToQuery`) — don't just assert "was called"; orphan targets must be tested; no `inArray([])`.
- 5.4: actions return result objects and never throw; `FollowButton` keeps per-user state out of cached pages; the follows cap is 500 and orphans still count toward it (deferred).
- 5.3: `ensureUser:false` for read-only follows reads; never `db` inside `withUserContext`.
- 5.2: protected-path redirect is `/auth/signin?next=<path>`; `/account` is already protected; `safeNextPath` guards `next`.
- Review findings deferred from 5.5 that touch this story: truncation without "view all" (the `/follows` page is the natural "view all" destination — consider linking "See all follows" from `/home` only if trivially small; otherwise leave); deleted/banned user with valid JWT still sees "not following anyone" (pre-existing).

### Git intelligence

Last commits: `133e10c` (5.5 + review patches), `9e048a0` (5.4), `1e4e0bd`/`864164e` (5.3). Conventions: one commit per story phase, `feat(5.x): …` messages, test files colocated (`*.test.ts(x)`), prettier-formatted, lefthook pre-commit runs lint + format. Recent patterns worth copying: `app/home/*` (per-user page structure), `app/lib/db/queries/home.ts` (+ its mock-db test harness), `Button.buttonClasses`.

### Testing standards

Vitest 4 + Testing Library 16 + `vitest-axe`; component tests are jsdom, query tests use `// @vitest-environment node` with a chainable mock `db`; mock `next/navigation` (`usePathname`, `redirect`), `server-only`, `@/app/lib/auth/user`, `@/app/lib/db/with-user-context`. The repo is npm; CI has no database — all tests mock the db. Baseline before this story: **1011 tests passing**; none may be modified except to extend (`paths.test.ts`, `robots.test.ts`, `follows.test.ts`).

### Build / environment cautions

- Repeated `next build` runs exhausted Supabase connection slots (`53300`) before — run it **once**, at the end.
- Windows/OneDrive working dir; the sandbox may block live-DB scripts — **ask Calvin** before any live check (read-only is fine to propose; nothing here needs a migration — `follows` and `idx_follows_user_id_created_at` already exist).
- Nothing is committed automatically.

### Latest tech notes

- Next 16.2.6, React 19.2.4, `lucide-react` ^1.23 (already a dependency — verify the exact icon export names `Home`, `Compass`, `Star`, `User` in the installed version before using them; some lucide releases rename icons, e.g. `Home` → `House`).
- Sonner: confirm the installed version's offset props (`offset`, `mobileOffset`) in `node_modules/sonner` types before relying on them.
- Tailwind v4 arbitrary values (`pb-[calc(3.5rem+env(safe-area-inset-bottom))]`) work as-is; check `globals.css` for the theme setup rather than assuming a `tailwind.config`.

### Open Questions — RESOLVED 2026-12-15: Calvin chose the recommended default for all five

1. **`/follows` and `/account` don't exist.** The epic has no stories for a follows list or an account hub (5.8/5.9 only add `/account/data-export` and `/account/delete`), yet the tab bar needs real destinations. Recommended: ship the _minimal_ pages in Task 4 (list + unfollow; email + sign out). Alternatives: (a) point Follows at `/home` and Account at `/account/data-export` once 5.8 lands (bad: wrong semantics, 404 until 5.8), (b) leave the tabs 404-ing (bad). 5.5's scope note assigned "a Follows list" to this story, which supports the recommendation.
2. **Breakpoint.** Epic: bar "below `md`", secondary nav "≥`lg`" → no nav at 768–1023px. Recommended: bar below `lg` (AC3). Alternative: keep the epic's literal `md` and add a tablet-width variant of the secondary row.
3. **Who sees the bar.** Epic says "authenticated user" but also "any page". Recommended: everyone (static shell, no cookie read); signed-out taps go through sign-in and return. Alternative: signed-in only (needs a cookie read in the layout → Suspense + flash of missing bar).
4. **Desktop secondary nav content.** UX spec says "direct browse-tab access" (suggesting Fighters/Events/Calibration); the epic says it _replaces_ the bar (same four tabs). Recommended: the same four tabs (one source of truth).
5. **Explore destination.** `/ufc/fighter` (fighter directory) vs `/ufc/event` (events directory) vs a future `/` landing page (still a stub). Recommended: `/ufc/fighter` — the highest-intent browse surface and the same CTA target the empty `/home` state uses.

## Dev Agent Record

### Agent Model Used

Claude Sonnet 5.5 (claude-sonnet-5-5)

### Debug Log References

- A multi-line bash heredoc containing an apostrophe failed to parse on this shell, so several files were written with the Write/Edit tools instead. No code impact.
- Tests: 1011 → 1074 passing (+63), typecheck / lint / prettier clean, `next build` green once at the end (`/follows`, `/account`, `/home` all `◐`, none `○`).

### Completion Notes List

- Implemented as specced with the five resolved Open Questions: bar below `lg`, shown to everyone, same four tabs on the desktop `SecondaryNav`, Explore → `/ufc/fighter`, minimal `/follows` + `/account`.
- `PRIMARY_NAV` + `getActiveNavKey` (pure, in `app/lib/nav/primaryNav.ts`) is the single source for both bars; matching is exact-or-`prefix/` on the decoded path, Explore is the fallthrough.
- Both bars are client components using `usePathname()`, each wrapped in `<Suspense>` with a same-shaped fallback in the root layout; neither reads cookies.
- Layout (after review): one `--bottom-tab-bar-h` CSS variable in `app/globals.css` drives the bar height, the page padding, the Toaster offset and `scroll-padding-bottom`; from `lg` a media-query override restores sonner's default toast offsets (the earlier desktop-offset deviation is fixed, but not visually verified). `app/layout.tsx` also exports `viewportFit: "cover"`.
- `/follows`: `getFollowsList` reuses `getFollowedTargets` (uncached, `withUserContext` `ensureUser:false`; public lookups via `db` after the callback; `inArray([])` guarded; results in follow order). Orphans are counted, not listed. Zero follows or only orphans reuses `HomeEmptyState`. A failed read renders a calm error line.
- `/account`: email + Sign out only (reuses `signOut` and `Button`); no links to the not-yet-built export/delete routes.
- `/follows` added to `PROTECTED_PREFIXES` and `robots.ts`. Follow actions are unchanged (`/home` only): revalidating `/follows` was dropped in review because it removed the unfollowed row and its Undo immediately.
- Reused FollowButton on `/follows` with `initialFollowing` (no per-row read).
- Review fixes: active tab is `null` outside the public browse routes (no false aria-current on /auth/*, 404s); `normalizePathname` shared with `isProtectedPath`; orphan-only users see the empty state plus the orphan notice; `/account` separates signed-in from having an email.
- **NOT done:** visual check at 360/768/1024px and the docs/auth.md Navigation manual checklist (needs a browser + Google sign-in); no live-DB check of `getFollowsList` (mocked only).
- Task 4a text said "the existing FollowButton in its following state"; `FollowButtonSlot` was not used (it does a per-row read) — `FollowButton` is rendered directly.

### File List

New:
- app/lib/nav/primaryNav.ts
- app/lib/nav/primaryNav.test.ts
- app/components/nav/BottomTabBar.tsx
- app/components/nav/BottomTabBar.test.tsx
- app/components/nav/SecondaryNav.tsx
- app/components/nav/SecondaryNav.test.tsx
- app/components/templates/FollowsViewTemplate.tsx
- app/components/templates/FollowsViewTemplate.test.tsx
- app/lib/db/queries/follows-list.ts
- app/lib/db/queries/follows-list.test.ts
- app/follows/page.tsx
- app/follows/FollowsContent.tsx
- app/follows/FollowsContent.test.tsx
- app/follows/loading.tsx
- app/account/page.tsx
- app/account/AccountContent.tsx
- app/account/AccountContent.test.tsx

Modified:
- app/layout.tsx
- app/globals.css
- app/lib/auth/paths.ts
- app/lib/auth/paths.test.ts
- app/robots.ts
- app/robots.test.ts
- docs/auth.md
- _bmad-output/implementation-artifacts/5-6-build-bottomtabbar-for-mobile-navigation.md
- _bmad-output/implementation-artifacts/sprint-status.yaml

### Change Log

- 2026-12-15: Story 5.6 implemented — BottomTabBar (mobile), SecondaryNav (desktop), shared primaryNav config, minimal `/follows` and `/account` pages, `/follows` protected + robots, revalidate `/follows` on follow/unfollow, docs. Status → review.
- 2026-12-15: Code review — 3 decisions + 5 patches applied (see Review Findings); status → done.
