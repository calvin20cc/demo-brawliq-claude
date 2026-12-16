# Story 5.10: Build /privacy and /terms Static Pages + Funnel Tracking

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a **visitor**,
I want **a privacy policy and terms of service accessible from every page**,
so that **I understand what BrawlIQ does with my data** (NFR-PR5).

## Acceptance Criteria

AC1–AC7 are the epic's. AC8–AC16 are the guardrails this repo needs to make them work end-to-end. **The epic assumes a "marketing route group" and funnel-event plumbing that don't exist, and the policy text needs facts only Calvin has (legal entity, contact, jurisdiction) — see "Open Questions" and get his call before `dev-story`.**

1. **Pages.** `/privacy` and `/terms` render the policy text from a new **`app/(marketing)/`** route group (`app/(marketing)/privacy/page.tsx`, `app/(marketing)/terms/page.tsx`, plus a small `(marketing)/layout.tsx` for the readable-prose shell). Both are **server-rendered, static-friendly** (no cookies/DB reads), indexable, with a unique `<title>`, description and canonical URL.
2. **Footer on every page.** The existing `SiteFooter` (Story 5.7) links to both pages ("Privacy", "Terms") next to "Manage cookies"; the footer is already in the root layout, so every page gets it. Links are ≥44px targets with visible focus.
3. **Accessible + server-rendered.** One `<h1>`, an ordered `<h2>`/`<h3>` outline, a skip-friendly table of contents with in-page anchors, real lists; both pages pass `vitest-axe`; tests prove the HTML is rendered on the server (`renderToString`), not client-only.
4. **Funnel events (NFR-O2).** Four events are tracked with Vercel Analytics custom events: `landing`, `prediction_view`, `account_created`, `first_follow` — defined precisely in AC9–AC12.
5. **Consent-gated.** Events fire **only** when analytics consent is granted (Story 5.7): no consent → nothing is sent, queued or stored; withdrawing consent stops further events immediately. A single wrapper (`trackFunnelEvent`) is the only code path that may call Vercel's `track()`.
6. **Visible on a dashboard.** The events appear in the Vercel Analytics dashboard (or an agreed equivalent) — verified manually (Task 6) and documented, including the plan requirement. _See Open Question 3._
7. **No PII.** Event names are a closed set; properties are limited to a small allow-list of enums/booleans (e.g. `{ confident: boolean }`); **no ids, slugs, emails or free text** ever go into an event. A test enforces the allow-list.
8. **Policy content is true to the product.** The Privacy Policy describes what BrawlIQ actually does today (see Task 1 content checklist: data collected, cookies/storage, processors, retention, rights, deletion/export, consent, children, contact, changes) and **links to the features that implement it** (`/account/data-export`, `/account/delete`, "Manage cookies"). The Terms state clearly that predictions are informational, **not betting or gambling advice**, plus acceptable use, accounts, IP/data attribution, disclaimers and limitation of liability. Legal facts (entity name, contact email, jurisdiction, effective date) come from **one constants module** (`app/lib/legal/legal.ts`) supplied by Calvin; while the facts are pending (**`LEGAL_READY = false`**) the pages carry a visible draft notice, are `noindex` and are excluded from the sitemap, and a consistency test **fails if the flag is flipped while any placeholder is left**. The text is a plain-language draft and carries a visible "last updated" date; it is **not legal advice** and should be reviewed by counsel before launch. _See Open Question 1._
9. **`landing`.** Fires **once per browser session**, on the first consented page view of that session, with `{ section }` = a coarse path group (`home | fighter | fight | event | calibration | compare | search | other`) — never the path itself. Dedupe uses `sessionStorage` **only after consent**.
10. **`prediction_view`.** Fires on a **fight page** the first time the ML prediction block is actually visible (IntersectionObserver, ≥50% in view), once per fight per session, with `{ confident: boolean }`. It does **not** fire for a "no confident pick" placeholder-only render of a scheduled fight without a prediction, nor on the server.
11. **`account_created`.** Fires once when a visitor's **first** sign-in creates their account. The auth callback detects a brand-new Supabase user (`last_sign_in_at` within 60s of `created_at`), and appends `account_created=1` to the post-sign-in redirect; a client tracker fires the event (if consented) and strips the param (same pattern as `AuthErrorToast`/`AccountDeletedToast`). Existing users never get the param.
12. **`first_follow`.** Fires once when a user's **first ever follow** succeeds: `followTarget` reports `firstFollow: true` only when it inserted a row and the user had **zero** follows before (an idempotent re-follow or a later follow never reports it); `FollowButton` fires the event on that signal.
13. **Consent plumbing.** Vercel's `track()` silently drops events sent before the analytics script has installed `window.va`, and the script only loads after consent (Story 5.7). So events are **queued in memory** until `AnalyticsGate` confirms the script is live, then flushed in order; the queue is cleared on withdrawal and never persisted.
14. **Links from elsewhere.** The cookie-consent sheet's `TODO(5.10)` becomes a real link to `/privacy` (cookie section anchor); `docs/consent.md` and the delete-account page's "30 days" copy reference the policy where relevant; `/privacy` and `/terms` are added to the sitemap and are **not** disallowed in `robots.txt`.
15. **No new dependency.** `track` comes from the already-installed `@vercel/analytics` (2.0.1); no markdown/MDX library — the policies are plain React with a typed section list.
16. **Tests + gate.** Unit tests for the events wrapper (consent gating, queue/flush, allow-list, dedupe), each trigger, the callback detection, the `firstFollow` signal, the pages (axe, server render, no placeholders, anchors), the footer links and the sitemap; typecheck, lint, prettier, full suite green; `next build` once at the end.

## Tasks / Subtasks

- [x] Task 1: Legal constants + the two pages (AC: 1, 3, 8, 15)
  - [x] 1a. (See "Legal facts pending") `app/lib/legal/legal.ts`: `LEGAL_READY` (false for now) and `LEGAL = { entityName, contactEmail, jurisdiction, effectiveDate (ISO), lastUpdated (ISO), siteName: "BrawlIQ" }` — values **supplied by Calvin** (Open Question 1); typed; no network/env. `legal.test.ts`: **when `LEGAL_READY` is false** the unsupplied fields must hold the explicit `[pending: …]` sentinel (never a made-up value); **when it is true** it fails if any value is empty, contains `[`/`TODO`/`REPLACE`/`example.com`, the email isn't valid, or `effectiveDate`/`lastUpdated` aren't valid dates.
  - [x] 1b. `app/lib/legal/policyContent.tsx` (or two files): typed section lists (`{ id, title, body: ReactNode }[]`) for the Privacy Policy and the Terms, so the pages, the table of contents and the tests share one source. **Privacy content checklist** (write each in plain language, accurate to the code today): who we are/contact; what we collect (Google account email + display name + provider id via Supabase Auth; follows; prediction views aren't stored; export requests; audit entries); cookies & storage (essential: Supabase `sb-*` session cookies, theme setting, the `brawliq_consent` cookie — 12 months; optional analytics: Vercel Analytics + Sentry only with consent; marketing: none yet; `sessionStorage` for funnel dedupe only after consent); processors (Supabase, Vercel, Sentry, Google sign-in) and what each receives; legal bases/purposes; retention (deleted accounts purged **30 days after** deletion; export links last 24h; audit log retained anonymously); your rights + how to exercise them (**export** `/account/data-export`, **delete** `/account/delete`, **Manage cookies**); children (not directed at under-16s); international transfers (processors' locations — state generally); changes to the policy; contact. **Terms checklist:** acceptance; the service (stats + ML predictions, informational only); **not betting/gambling advice and no odds/wagering** (project rule); accounts (Google sign-in, you're responsible for your account); acceptable use (no scraping abuse, no circumvention, no unlawful use); data & content attribution (fight data from public sources, predictions are estimates and can be wrong); IP; disclaimers; limitation of liability; termination/deletion; governing law (`LEGAL.jurisdiction`); changes; contact.
  - [x] 1c. `app/(marketing)/layout.tsx` (server): a `max-w-3xl` prose shell using existing tokens, no TopNav changes (the root layout already renders nav/footer). `app/(marketing)/privacy/page.tsx` and `terms/page.tsx`: `export const metadata` (title, description, `alternates.canonical`; **`robots: { index: LEGAL_READY, follow: LEGAL_READY }`** so they are `noindex` while the legal facts are pending), a visible **draft notice** while `!LEGAL_READY`, `<main>`, `<h1>`, "Last updated <time>" , a `<nav aria-label="On this page">` table of contents with `#anchor` links, then the sections (`<section id aria-labelledby>` + `<h2>`). Anchors are stable (`#cookies`, `#your-rights`, `#retention`, …) because the consent sheet and other pages link to them.
  - [x] 1d. Tests: `privacy/page.test.tsx` + `terms/page.test.tsx` — one `<h1>`, ordered headings, every TOC link targets an existing id, required sections present (assert the headings from the checklists), the legal constants appear (entity, email, jurisdiction, dates), **`renderToString` produces the full text without client JS**, links to `/account/data-export`, `/account/delete` and a "Manage cookies" mention, the "not betting advice" statement in the Terms, no placeholder strings, axe passes; metadata is indexable with a canonical.
- [x] Task 2: Footer, consent-sheet link, sitemap, robots (AC: 2, 14)
  - [x] 2a. `app/components/layout/SiteFooter.tsx`: replace the 5.10 comment slot with real `next/link`s to `/privacy` and `/terms` (≥44px, same styling as "Manage cookies"); keep the `<footer>` landmark and add an accessible name to the link group if needed. Update `SiteFooter.test.tsx` on purpose: it currently asserts **no links** — change it to assert exactly Privacy → `/privacy` and Terms → `/terms`, axe passes.
  - [x] 2b. `app/components/consent/CookieConsent.tsx`: replace the `TODO(5.10)` with a real `<Link href="/privacy#cookies">` ("Read our cookie policy") inside the intro; extend the test (link present, correct href, axe).
  - [x] 2c. `app/sitemap.ts`: add a `"static"` sitemap id returning `/privacy` and `/terms` **only when `LEGAL_READY`** (an empty list otherwise; `lastModified` from `LEGAL.lastUpdated`) — `generateSitemaps` and the sitemap tests are extended, not rewritten. Confirm `robots.ts` does **not** disallow them (test).
  - [x] 2d. Delete-account page copy (`DeleteAccountContent.tsx`) gets a "See our Privacy Policy" link to `/privacy#retention`; update its test.
- [x] Task 3: Funnel-events library (AC: 4, 5, 7, 13)
  - [x] 3a. `app/lib/analytics/events.ts` (client module): `FUNNEL_EVENTS = ["landing","prediction_view","account_created","first_follow"] as const`; allow-listed property shapes per event (`landing: { section }`, `prediction_view: { confident }`, others `{}`); `trackFunnelEvent(name, props?)`: returns immediately if `!hasConsent("analytics")`; validates against the allow-list (drops unknown keys/values, never throws); if `window.va` is installed call `track(name, props)` from `@vercel/analytics`, otherwise push to an in-memory queue (cap ~20, drop oldest). `flushFunnelEvents()` sends the queue in order **only if consent is still granted**; `clearFunnelEvents()` empties it.
  - [x] 3b. `AnalyticsGate.tsx`: once `<Analytics />` has mounted and `window.va` exists (poll briefly / on the component's mount callback — verify what the installed version exposes), call `flushFunnelEvents()`; on withdrawal call `clearFunnelEvents()` (the existing `beforeSend → null` stays as the backstop). `AnalyticsGate.test.tsx` is **extended**, not rewritten.
  - [x] 3c. `events.test.ts`: no consent → `track` never called, nothing queued; consent but script not ready → queued then flushed in order after `flush`; consent withdrawn before flush → nothing sent and queue cleared; allow-list drops extra keys / non-enum values / strings that look like ids or emails; unknown event names are ignored; queue cap; `track` throwing never propagates; the module is the **only** importer of `track` (add a test that greps the source tree).
- [x] Task 4: The four triggers (AC: 9, 10, 11, 12)
  - [x] 4a. **`landing`**: `app/components/analytics/LandingTracker.tsx` (client, in `app/layout.tsx` inside `<Suspense fallback={null}>`, uses `usePathname`): on the first consented effect per session (`sessionStorage` key `brawliq_landing_sent`, written **only after** consent) call `trackFunnelEvent("landing", { section })`; `app/lib/analytics/section.ts` maps a pathname to the coarse `section` (pure, tested; unknown → `other`; never returns the raw path). Re-evaluates when consent is granted mid-session (the first view counts only if consented).
  - [x] 4b. **`prediction_view`**: `app/components/analytics/PredictionViewTracker.tsx` (client) wraps/sits next to the prediction block in `FightPageTemplate` (read that file first; do not change its layout/SEO output): IntersectionObserver at 0.5 threshold, fires once per fight per session (`sessionStorage` set of fight keys — **no slugs/ids stored**: use a per-page-mount flag plus one session-wide counter, or hash-free boolean per route key; document the choice), only when a prediction exists (`prediction !== null`) with `{ confident: prediction.confident !== false }`. Server render is unchanged.
  - [x] 4c. **`account_created`**: in `app/auth/callback/route.ts`, after a successful `exchangeCodeForSession`, read `data.user`; if `last_sign_in_at` is within 60s of `created_at` treat it as a new account and add `account_created=1` to the redirect URL (preserve the validated `next` path and any existing query; never add it when `data.user` is missing). `app/components/analytics/AccountCreatedTracker.tsx` (client) mirrors `AccountDeletedToast`: read `?account_created=1` in an effect, `trackFunnelEvent("account_created")`, strip the param (keep other params and the hash); wire into the layout in `<Suspense>`. Extend `route.test.ts` (new user → param present; returning user and missing `data.user` → absent; `next` with an existing query keeps it).
  - [x] 4d. **`first_follow`**: `app/actions/follows.ts` — `FollowActionResult` becomes `{ ok: true; firstFollow?: true }`. Inside the transaction, after the cap check and **before** the insert, read `countFollows` (already read for the cap — reuse it); after a **real insert** (not the idempotent `hasFollow` early return, not `onConflictDoNothing` that inserted nothing) return `firstFollow: true` only when that prior count was `0`. `FollowButton.tsx`: on `result.ok && result.firstFollow` call `trackFunnelEvent("first_follow")`. Existing follow-action tests that assert `toEqual({ ok: true })` for a first follow are **updated on purpose**; add tests for first vs later vs idempotent vs at-cap, and `FollowButton` (event fires once, never on unfollow/Undo re-follow).
  - [x] 4e. Tests for each tracker: consented vs not, once-only behaviour, param stripping, no event on server render, no PII in the payload.
- [x] Task 5: Docs (AC: 6, 8, 14)
  - [x] 5a. `docs/analytics.md` (new): the four events (definitions, properties, when they fire, why they're consent-gated), the single-wrapper rule (never call `track()` elsewhere), the queue/flush design, how to add an event, and **how to see them** in the Vercel dashboard (plan requirement, how to check). Update `docs/consent.md` ("funnel events must use `trackFunnelEvent`") and add a "Policies" pointer in `docs/auth.md` if it lists public pages.
- [x] Task 6: Verification (AC: 16, 6)
  - [x] 6a. Gate: `npm run typecheck`, `npm run lint`, `npx prettier --check app docs`, `npm test`. `next build` **once, at the end**; `/privacy` and `/terms` must be `○` (static) or `◐` — **not** `ƒ`; the build must not newly bail any page out to dynamic because of the trackers (check the route table is otherwise unchanged).
  - [ ] 6b. Manual (needs a deployed/preview URL and a browser): with consent granted, the four events appear in the Vercel Analytics dashboard (Events tab); with consent rejected, none do (Network tab shows no `/_vercel/insights/event`). If not done, list under "NOT done" and do **not** claim it.

## Legal facts pending (decided 2026-12-15)

Calvin has no legal facts yet (entity name, contact email, governing law, effective date) and accepted the recommended defaults for everything else. So the story is built to be **safe to implement and merge now, impossible to launch by accident**:

- `app/lib/legal/legal.ts` exports `LEGAL_READY: boolean` (**false** until Calvin supplies the facts) and `LEGAL` whose unsupplied fields hold an explicit sentinel (e.g. `"[pending: legal entity name]"`). The pages render the full policy text from the real behaviour of the product, but **while `LEGAL_READY` is false**: (a) each page shows a clearly visible **"Draft — legal details pending"** notice (not a hidden comment), (b) the pages are **`noindex`** and **left out of the sitemap**, and (c) the sentinels are shown as such, never invented values.
- The placeholder test is a **consistency guard**, not a blocker: when `LEGAL_READY` is false it asserts the notice + noindex + sitemap exclusion are present; when it is true it asserts **no** sentinel/placeholder/`example.com` value remains, every field is valid, and the pages are indexable and in the sitemap. Flipping the flag therefore cannot be done without filling the facts.
- A **launch checklist** item (in `docs/analytics.md` or a new `docs/launch-checklist.md`) and the Completion Notes must say: "Before launch: supply the legal facts, set `LEGAL_READY = true`, have counsel review the policies."
- Footer/consent-sheet links to the pages still ship now (the pages exist and are honest about being drafts).

## Dev Notes

### Scope boundaries (do not expand)

- In: the `(marketing)` group with `/privacy` + `/terms`, the legal constants module, footer/consent-sheet/sitemap/delete-page links, the funnel-events wrapper + four triggers (including the callback and follow-action signals), docs.
- Out: a real landing page for `/` (still the create-next-app template — flagged since 5.5; `landing` just uses whatever page is first), cookie-banner redesign, a self-hosted analytics backend or any server-side event storage, A/B tests or additional events, a CMS/MDX pipeline for policies, translation/localisation, a data-processing agreement or sub-processor list page, anything that changes the consent model (5.7).

### What exists today (read these before editing)

- `app/components/layout/SiteFooter.tsx` (+ `ManageCookiesButton`) — server footer with only "Manage cookies"; a comment marks the Privacy/Terms slot; its test currently asserts **no links**. Rendered in `app/layout.tsx` inside the padded content wrapper (so the 5.6 tab bar never covers it).
- `app/components/consent/CookieConsent.tsx` — the sheet; contains `TODO(5.10)` for the `/privacy` link. `app/components/consent/AnalyticsGate.tsx` — the **only** place `<Analytics beforeSend={…}/>` (loaded with `next/dynamic`, `ssr:false`) and browser Sentry start, after consent. `app/lib/consent/` — `hasConsent("analytics")`, `useConsent`, the cookie store.
- `node_modules/@vercel/analytics` 2.0.1 — `track(name, props?)` is a no-op (silently drops the event) unless `window.va` exists; `window.va` is installed by `inject()` when `<Analytics/>` mounts and then buffers into `window.vaq`. `beforeSend` receives `{type:"event"|"pageview",url}` and returning `null` cancels.
- `app/auth/callback/route.ts` — exchanges the PKCE code, then `authRedirect(`${origin}${safeNextPath(next)}`)`; failures go to `/?auth_error=1`. Tests live in `route.test.ts`.
- `app/actions/follows.ts` — `followTarget` runs in `withUserContext`, takes the advisory lock, returns `{ ok: true }` early for an existing follow (idempotent), checks the 500 cap via `countFollows`, then `insert … onConflictDoNothing`. `FollowActionResult = { ok: true } | { ok: false; error … }`. `app/components/atomic/FollowButton.tsx` consumes it (optimistic toggle, 5s Undo).
- `app/components/templates/FightPageTemplate.tsx` — renders `PredictionBar` (+ `PredictionWhy`) for fights with a prediction; a scheduled fight with `prediction === null` renders a "no pick yet" state.
- `app/sitemap.ts` — `generateSitemaps()` returns `fighters-N`, `events-0`, `fights-0`, `weight-classes`; `app/robots.ts` disallows `/api/`, `/auth/`, `/home`, `/follows`, `/account`.
- `AuthErrorToast` / `AccountDeletedToast` — the query-param handoff pattern (read in an effect, `router.replace` to strip, `usePathname` needs a `<Suspense>` in the layout).
- No `(marketing)` route group, no legal text, no analytics events anywhere.

### The traps

1. **Consent first, always.** `track()` must never run without analytics consent, and the project rule is "nothing before consent" — including `sessionStorage` (use it only after consent) and queues (in-memory only, cleared on withdrawal). One wrapper, one import of `track`.
2. **`window.va` timing.** Events sent before the Analytics script mounts are **dropped silently** by Vercel's `track()`. Queue and flush; don't rely on calling `track()` from a mount effect.
3. **No PII in events**: no slugs, ids, emails, free text. Coarse enums only (an allow-list test enforces it). `landing`'s `section` is a path **group**, never the path.
4. **Don't break static rendering.** The trackers are client components using `usePathname` (needs `<Suspense>` under `cacheComponents`) — wrap them like `AuthErrorToast`. Don't read cookies/search params on the server for tracking; the layout must stay static.
5. **`account_created` is about the account, not the visit.** Detect it server-side in the callback (`last_sign_in_at` ≈ `created_at`), not by guessing client-side. A user who signs in twice quickly must not trigger it twice: the param is added only on the first exchange for a brand-new user, and the tracker strips it.
6. **`first_follow` must be exact.** Not on idempotent re-follows, not on Undo, not when the insert was a no-op, not when at the cap, not on unfollow. Reuse the count already computed for the cap check (inside the locked transaction) — don't add a racy second query.
7. **Policy accuracy beats polish.** Every statement must match the code (cookie lifetimes, 30-day purge, 24h export links, processors). When the product changes, the policy changes — put the facts in `policyContent`/`legal.ts`, and add the policy to the "update when…" docs. Never claim features that don't exist (e.g. email notifications, marketing cookies in use).
8. **Placeholders must not ship.** The legal constants are required inputs; the test that rejects placeholders is what stops `[Company Name]` reaching production.
9. **Not legal advice.** State the draft status in the PR/story notes and recommend counsel review before launch; don't add legalese you can't stand behind.
10. **Gambling rule.** The Terms and policy must not use odds/wagering language; the no-gambling dependency audit (1.15) still runs — `@vercel/analytics` is already approved.
11. **Existing tests that change on purpose:** `SiteFooter.test.tsx` ("no links"), follow-action tests asserting `{ ok: true }` for a first follow, and the `CookieConsent` intro assertions. Everything else is extended, not rewritten.

### Previous story intelligence (5.9, 5.8, 5.7, 5.6)

- 5.7: the single-place rule (`AnalyticsGate`), consent store/hook API, `beforeSend` backstop, the `TODO(5.10)` link, and the lesson "don't claim browser/Network checks you didn't run". The consent sheet's `z-index`/layout vars are done — don't touch them.
- 5.9/5.8: query-param handoff + `router.replace` pattern (preserve other params and the **hash**), Server Action results are discriminated objects, tests assert behaviour not just "was called", `redirect()` outside try/catch, sanitised logging, docs for every feature, live checks need Calvin's approval and are listed as "NOT done" when skipped.
- 5.6: the footer lives inside the padded wrapper; new links must be ≥44px; axe every state.
- Windows/bash: apostrophes in heredocs break the shell — write files with Write/Edit; never read `.env*`.
- Known, pre-existing: private-page components log "cookies() rejects during prerendering" at build — unrelated to this story, don't copy blanket `catch` around dynamic APIs.

### Git intelligence

Last commits: `31d4a32` (5.9), `8c1dd05` (5.8), `989ea2c` (5.7), `95755df` (5.6). Conventions: `feat(5.x): …` per story phase, colocated tests, prettier, lefthook lint+format. Migrations: **none in this story** (no schema change).

### Testing standards

Vitest 4 + Testing Library 16 + `vitest-axe` (no `user-event`: `fireEvent`); server-rendering checks with `react-dom/server`'s `renderToString`; mock `@vercel/analytics` (`track`), `next/navigation`, `sonner` as needed; jsdom has no `IntersectionObserver` — stub it. Baseline before this story: **1396 tests passing**; extend, don't rewrite (except the three intentional changes above).

### Build / environment cautions

- `next build` **once**, at the end; the route table must show `/privacy` and `/terms` as static/PPR and the rest unchanged.
- Dashboard verification needs a Vercel deployment with Analytics enabled (and a plan that supports custom events) — ask Calvin; list as "NOT done" otherwise. Nothing is committed automatically.

### Latest tech notes

- `@vercel/analytics` 2.0.1: `import { track } from "@vercel/analytics"`; `track(name, properties?)` — properties must be flat `string | number | boolean | null | undefined` (no nesting); custom events require a Vercel plan that supports them (verify in the project's settings); `beforeSend` also sees custom events (`type: "event"`).
- Next 16 metadata: `export const metadata` with `alternates: { canonical }`; route groups `(marketing)` don't affect URLs; `usePathname` under `cacheComponents` needs `<Suspense>`. Read `node_modules/next/dist/docs/` (AGENTS.md) before relying on any Next API.
- Supabase `User`: `created_at`, `last_sign_in_at` (ISO strings) — a new Google sign-up has them within ~1s of each other.

### Open Questions — Calvin chose the recommended default for 2–6 (2026-12-15); **Question 1 (legal facts) is NOT yet supplied** — handled by the "Legal facts pending" rules above

1. **Legal facts.** Please supply: the **legal entity name** to put in the policies, a **contact email** for privacy requests, the **governing law / jurisdiction** for the Terms, and the **effective date**. Recommended: I draft plain-language policies from the code's real behaviour, constants live in `app/lib/legal/legal.ts`, and a test blocks placeholders. Also confirm you'll have **counsel review** before launch (the draft is not legal advice).
2. **Event definitions.** Recommended: `landing` = first consented page view per browser session (with a coarse `section`); `prediction_view` = the prediction block ≥50% visible on a fight page (once per fight per session); `account_created` = the callback detects a brand-new Supabase user and hands off `?account_created=1`; `first_follow` = server reports the user's first-ever follow. Alternative `landing` = only the `/` page.
3. **Where events are visible.** Recommended: Vercel Analytics custom events only (no own backend). Confirm the project's Vercel **plan supports custom events** (if not, only page views show and the funnel won't be visible — then decide between upgrading, or a small first-party events table, which has its own privacy/consent cost).
4. **Marketing group.** Recommended: create `app/(marketing)/` for `/privacy` and `/terms` only and leave `app/page.tsx` (the starter template) alone — a real landing page is a separate story. Alternative: also move `/` into the group now.
5. **Indexing/sitemap.** Recommended: indexable, in the sitemap, not in robots disallow (policy pages are public). Alternative: `noindex` them.
6. **Terms depth.** Recommended: short, plain-language Terms (informational predictions, **no betting advice**, acceptable use, disclaimers, liability cap, termination, governing law). Alternative: a fuller legal template supplied by counsel (paste it and I'll wire it into `policyContent`).

## Dev Agent Record

### Agent Model Used

Claude Sonnet 5.5 (claude-sonnet-5-5)

### Debug Log References

- Bash/regex gotcha: backslashes in generated regexes were mangled; used `new URL(e.url).pathname` instead (sitemap test).
- `flushFunnelEvents()` initially returned true for an empty queue even when `window.va` wasn't installed, which would have stopped the poll before the script loaded; it now returns true only when consent is gone or the script is installed.
- Final gate: typecheck clean, `eslint --max-warnings=0` clean, `prettier --check app docs` clean, 107 files / 1493 tests passing (baseline before 5.10: 1396), `next build` OK once: `/privacy` and `/terms` are `◐` (PPR), all other routes unchanged.

### Completion Notes List

- **Legal facts (decided 2026-12-15):** none supplied, so `LEGAL_READY = false`; entity/contact/jurisdiction are `[pending: …]` sentinels and `effectiveDate` is null. While pending the pages show a visible "Draft — legal details pending" notice, are `noindex,nofollow`, and are absent from the sitemap. Setting the real values and `LEGAL_READY = true` flips all of that (guarded by `legal.test.ts`). Counsel review still recommended.
- **Pages:** `/privacy` and `/terms` (route group `(marketing)`), server-rendered, one source for TOC + sections (`policyContent.tsx`), stable anchors (`#cookies`, `#retention`, `#your-rights`, …), axe clean. Footer links, cookie-sheet "Read our cookie policy" link, delete-account page link to `/privacy#retention`, sitemap `static` id, robots unchanged (tested not disallowed).
- **Funnel:** `trackFunnelEvent` is the only importer of `track` (test greps the tree), consent-gated, closed event set and allow-listed props, in-memory queue (cap 20) flushed by `AnalyticsGate` (250ms poll, ~20s max), cleared on withdrawal.
  - `landing`: once per session via `sessionStorage` (written only after consent), coarse `section` only.
  - `prediction_view`: IntersectionObserver 0.5 via a hidden sibling marker, so `FightPageTemplate`'s visible/SEO output is unchanged. **Deviation from 4b:** dedupe is per page mount only (no session-wide per-fight set), so it can fire again on revisiting the same fight — chosen to avoid storing any slug/id-derived data.
  - `account_created`: auth callback detects a new user (`last_sign_in_at` within 60s of `created_at`) and appends `?account_created=1`; `AccountCreatedTracker` fires once and strips it. A new user who hasn't answered the cookie sheet yet produces no event (consent first) — documented as intended undercount.
  - `first_follow`: `followTarget` now uses `.returning()` and returns `firstFollow: true` only for a real insert with prior count 0; `FollowButton` fires on follow only. Existing follow-action tests that asserted `{ ok: true }` for a first follow were updated on purpose, and the insert mock now chains `.returning()`.
- Docs: new `docs/analytics.md` (events, wrapper rule, queue, how to view, launch checklist), `docs/consent.md` and `docs/auth.md` updated.
- **Before launch:** supply the legal facts, set `LEGAL_READY = true`, have counsel review the policies.
- **NOT done:** 6b — live verification that the four events appear in the Vercel Analytics dashboard with consent and none without (needs a deployed URL + browser; custom events may need a paid Vercel plan). Real legal facts and counsel review. Migrations 0012/0013 (stories 5.8/5.9) still not applied to a live database.

### File List

New: `app/lib/legal/legal.ts`, `legal.test.ts`, `policyContent.tsx`; `app/components/templates/PolicyPageTemplate.tsx`; `app/(marketing)/layout.tsx`, `privacy/page.tsx`, `privacy/page.test.tsx`, `terms/page.tsx`, `terms/page.test.tsx`; `app/lib/analytics/events.ts`, `events.test.ts`, `section.ts`, `section.test.ts`; `app/components/analytics/LandingTracker.tsx`, `AccountCreatedTracker.tsx`, `PredictionViewTracker.tsx`, `trackers.test.tsx`; `docs/analytics.md`.

Modified: `app/layout.tsx`; `app/components/layout/SiteFooter.tsx` + test; `app/components/consent/CookieConsent.tsx` + test; `app/components/consent/AnalyticsGate.tsx` + test; `app/components/atomic/FollowButton.tsx` + test; `app/components/templates/FightPageTemplate.tsx`; `app/actions/follows.ts` + test; `app/auth/callback/route.ts` + test; `app/account/delete/DeleteAccountContent.tsx` + test; `app/sitemap.ts`, `app/sitemap.test.ts`, `app/robots.test.ts`; `docs/consent.md`, `docs/auth.md`; `_bmad-output/implementation-artifacts/sprint-status.yaml`.

### Change Log

- 2026-12-15: Implemented Story 5.10 — /privacy and /terms (draft-gated pending legal facts), footer/consent/delete/sitemap links, consent-gated funnel tracking (landing, prediction_view, account_created, first_follow), docs. Status → review.

### Review Findings

- [x] [Review][Patch] (decided: accept + document as overcount; fix comment, docs and add a test for unfollow-all → re-follow) `first_follow` fires again after a user unfollows everything and follows again (or Undoes their only unfollow) — `followTarget` keys on the CURRENT follow count, so 0 again ⇒ `firstFollow: true`. Spec/AC12/trap 6 say "first ever". A true "ever" needs history that no longer exists once rows are deleted (e.g. a `first_followed_at` column on `users` = migration + RLS/anonymization changes), or accept it as a documented overcount. [app/actions/follows.ts]
- [x] [Review][Patch] `prediction_view` is lost when the prediction is visible before consent: the observer disconnects, `trackFunnelEvent` no-ops, nothing retries after the visitor accepts — observe only while analytics consent is granted (use `useConsent`) [app/components/analytics/PredictionViewTracker.tsx]
- [x] [Review][Patch] Stale/out-of-order queue after the flush poller gives up (or `window.va` appears late): flush queued events first whenever an event is sent directly [app/lib/analytics/events.ts]
- [x] [Review][Patch] `first_follow` is dropped if the button unmounts mid-write (the `mounted` early return runs before the track call; later follows have count > 0) — fire before the mounted check [app/components/atomic/FollowButton.tsx]
- [x] [Review][Patch] `generateSitemaps` always lists `{ id: "static" }`, so an empty `/sitemap/static.xml` is published while legal facts are pending — only add it when `staticSitemapPaths()` is non-empty; update the sitemap tests [app/sitemap.ts]
- [x] [Review][Patch] Privacy Policy has no "legal bases" section (Task 1b checklist) — add `legal-bases` (consent for optional analytics, contract for the account, legitimate interests for security) + test + TOC [app/lib/legal/policyContent.tsx]
- [x] [Review][Patch] `AccountCreatedTracker` `router.replace` can reset scroll — pass `{ scroll: false }` [app/components/analytics/AccountCreatedTracker.tsx]
- [x] [Review][Patch] Docs overstate/misstate: `prediction_view` is "once per mount (and per `confident` change)", not "once per page view"; custom-events plan claim is unverified; `first_follow` wording must match the final decision above [docs/analytics.md, docs/auth.md]
- [x] [Review][Patch] Weak tests: AnalyticsGate "withdrawal empties the queue" would pass without the gate's `clearFunnelEvents()`; the single-wrapper grep misses `import("@vercel/analytics")`/`require`; no test that `FightPageTemplate` renders the tracker only when `prediction !== null` [AnalyticsGate.test.tsx, events.test.ts, FightPageTemplate.test.tsx]
- [x] [Review][Patch] `legalProblems`: placeholder regex matches substrings ("Todoist Ltd", "Replacement…"), and impossible dates like 2027-02-30 pass — use word boundaries and a round-trip date check [app/lib/legal/legal.ts]
- [x] [Review][Patch] Footer links have no explicit `focus-visible` style (AC2) [app/components/layout/SiteFooter.tsx]
- [x] [Review][Patch] Completion Notes lack the mandated sentence "Before launch: supply the legal facts, set `LEGAL_READY = true`, have counsel review the policies." [this file]
- [x] [Review][Defer] `account_created` flag can be forged via a crafted URL (`?account_created=1`) by any consenting visitor — analytics pollution only; a signed hand-off is disproportionate — deferred, accepted risk
- [x] [Review][Defer] `account_created` can repeat when a user signs in again within 60s of creation (heuristic window the spec prescribes) — deferred, documented limitation
- [x] [Review][Defer] `landing` dedupe flag is set before delivery, so a withdrawal/blocked script loses it for the session — deferred, consent-first trade-off
- [x] [Review][Defer] `siteBase()` in `PolicyPageTemplate` duplicates origin logic (no validation, localhost fallback) like `robots.ts`/`sitemap.ts` — deferred, pre-existing pattern
- [x] [Review][Defer] Non-modal cookie sheet stays over `/privacy#cookies` for an undecided visitor — deferred, pre-existing 5.7 behaviour
- 2026-12-15: Code review — 1 decision (accept `first_follow` overcount, documented) + 12 patches applied (see Review Findings); tests 1493 → 1500; status → done.
