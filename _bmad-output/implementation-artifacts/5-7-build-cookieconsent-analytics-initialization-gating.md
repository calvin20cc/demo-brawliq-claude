# Story 5.7: Build CookieConsent + Analytics Initialization Gating

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a **visitor (EEA/UK or CCPA jurisdictions)**,
I want **a granular cookie consent dialog**,
so that **my preferences are respected before any analytics or marketing scripts load** (NFR-PR4).

## Acceptance Criteria

AC1–AC6 are the epic's. AC7–AC14 are the guardrails this repo needs to make them work end-to-end. AC3/AC4/AC8/AC9/AC10 encode **recommended defaults** for ambiguities in the epic — see "Open Questions" and get Calvin's call before `dev-story`.

1. **First visit → sheet.** A visitor with no stored decision sees `CookieConsent` as a **non-blocking bottom sheet** on any page: no overlay, no focus trap, no scroll lock, the page stays usable behind it. It never auto-focuses (that would steal focus from the page).
2. **Granular choices.** Three categories: **Essential** (always on, rendered checked + disabled, with copy saying it is required for sign-in/security), **Analytics**, **Marketing**. Analytics and Marketing are **off by default** (opt-in) for everyone. Actions with equal visual weight for the two privacy-relevant outcomes: **Reject non-essential**, **Save choices**, **Accept all** (no dark pattern: rejecting is one click, as prominent as accepting).
3. **Persistence.** The decision is stored in a **first-party cookie** `brawliq_consent` (see Task 1 for the exact shape/attributes) and respected on every later visit: no sheet, same gating. The cookie lives 12 months, then the visitor is asked again. A malformed/unknown-version cookie counts as "no decision".
4. **Gating (the point of the story).** Before analytics consent: **no** Vercel Analytics script is requested and **no** Sentry browser SDK is initialised — verified by tests, not just by reading code. After analytics consent is granted: both start (without a page reload). Withdrawing consent stops further events immediately (Vercel `beforeSend` returns `null`; Sentry client is closed) and the choice is persisted.
5. **Keyboard + a11y.** Everything is reachable and operable with the keyboard; visible focus ring (global `:focus-visible`); toggles are real form controls with labels; the sheet is a `role="dialog"` (`aria-modal="false"`) labelled by its heading and described by its intro text; passes `vitest-axe` in every state (first-visit, expanded toggles, reopened).
6. **Manage cookies.** A **"Manage cookies"** control in the footer of every page reopens the sheet pre-filled with the current choices. Because the app has **no footer yet**, this story adds a minimal `SiteFooter` (Task 4). When opened this way (a user action) focus moves into the sheet and returns to the footer control on close; **Escape** closes it without changing anything (Escape on the first-visit sheet does nothing — leaving it undecided keeps everything off).
7. **No flash / no hydration mismatch.** The server and the first client render show **nothing** (the cookie is only readable on the client); the sheet appears after mount only when there is no valid decision. The root layout stays static — **no `cookies()` read** for this.
8. **Shown to everyone.** No geo-detection: every first-time visitor sees the sheet and non-essential tracking is opt-in worldwide (stricter than CCPA's opt-out, and it avoids a geo-IP dependency). _See Open Question 1._
9. **Sits above the BottomTabBar.** Below `lg` the sheet is positioned above the 5.6 mobile tab bar (`bottom: calc(var(--bottom-tab-bar-h) + env(safe-area-inset-bottom))`, z-index above the bar); from `lg` up it sits at the bottom edge. Toasts (sonner) still render above it. On first visit the page's bottom padding is unchanged (non-blocking) but must not make the last content unreachable: the sheet is dismissible by deciding, and the footer stays scrollable above the bar.
10. **Essential cookies are untouched.** Supabase auth cookies (`sb-*`), the theme setting and the consent cookie itself are "essential" and are never gated. Server-side Sentry (`instrumentation.node.ts` / `.edge.ts`) is server-only (no browser storage) and stays as is. _See Open Question 3._
11. **Marketing has no consumers yet.** The choice is stored and exposed through the consent API (`hasConsent("marketing")`) so future scripts can gate on it; nothing is loaded for it today.
12. **Reusable API for 5.10.** Expose a tiny client API (`useConsent()` / `getConsent()` / `hasConsent(category)`) so Story 5.10's funnel events can fire "only when analytics consent is granted" without re-implementing any of this. Do **not** build the events here.
13. **No new visual language.** Uses existing tokens/components (`Button`/`buttonClasses`, `bg-surface`, `border-border`, `brand-gold`, `text-text-muted`); no new colours; no motion beyond a short slide/fade that respects `prefers-reduced-motion`.
14. **Tests + gate.** Unit tests for the consent cookie codec and store, the gate (nothing loads before consent; both start after; stop on withdrawal), the sheet (all states, keyboard, axe), and the footer; typecheck, lint, prettier, full suite green; `next build` once at the end.

## Tasks / Subtasks

- [x] Task 1: Consent model — cookie codec + store (AC: 3, 7, 11, 12)
  - [x] 1a. `app/lib/consent/consent.ts` (pure, no React/Next imports): `CONSENT_COOKIE = "brawliq_consent"`, `CONSENT_VERSION = 1`, `CONSENT_MAX_AGE_SECONDS = 31_536_000`, `type ConsentChoices = { analytics: boolean; marketing: boolean }`, `type ConsentRecord = ConsentChoices & { v: 1; ts: string }`, `parseConsentCookie(raw: string | undefined): ConsentRecord | null` (URL-decoded JSON; returns `null` for anything malformed: not JSON, wrong `v`, non-boolean fields, missing/invalid `ts`, over-long input — **never throws**), `serializeConsent(choices, now)` and `consentCookieString(record, { secure })` → `brawliq_consent=<encoded>; Path=/; Max-Age=31536000; SameSite=Lax[; Secure]` (NOT `HttpOnly`: the client must read it; no `Domain`).
  - [x] 1b. `app/lib/consent/store.ts` (client-only module): reads `document.cookie`, writes via `document.cookie = …` (`Secure` when `location.protocol === "https:"`), exposes `getConsentSnapshot()`, `subscribe(listener)`, `setConsent(choices)`, plus a **same-tab** notify (cookies fire no event) and a `storage`-free cross-tab refresh on `visibilitychange`/`focus` re-read. Snapshot shape: `{ status: "unknown" } | { status: "none" } | { status: "decided"; analytics: boolean; marketing: boolean }`. Server/first-render snapshot is `"unknown"`. Guard every `document`/`location` access (SSR-safe; no throw if cookies are blocked — treat as `"none"` and keep choices in memory for the session).
  - [x] 1c. `app/lib/consent/useConsent.ts` — `useSyncExternalStore(subscribe, getConsentSnapshot, () => UNKNOWN)`; returns `{ status, analytics, marketing, accept(choices), openPreferences(), closePreferences(), preferencesOpen }`. `preferencesOpen` is in-memory UI state held by a small `ConsentProvider` (context) so the footer button and the sheet share it. Export `hasConsent(category)` for non-React callers (reads the store).
  - [x] 1d. Tests: `consent.test.ts` (round-trip; every malformed case → `null`; unknown `v` → `null`; extra fields ignored; cookie string has `Path=/`, `Max-Age`, `SameSite=Lax`, `Secure` only when asked, never `HttpOnly`/`Domain`); `store.test.ts` (jsdom: `unknown` → `none` → `decided` after `setConsent`; second subscriber is notified; invalid cookie → `none`; throwing `document.cookie` setter does not throw and keeps in-memory choices).
- [x] Task 2: `CookieConsent` bottom sheet (AC: 1, 2, 5, 6, 7, 9, 13)
  - [x] 2a. `app/components/consent/CookieConsent.tsx` (client). Renders nothing while `status === "unknown"`. Visible when `status === "none"` (first visit) **or** `preferencesOpen`. Structure: `<section role="dialog" aria-modal="false" aria-labelledby aria-describedby>` fixed to the bottom (`inset-x-0`, `bottom: calc(var(--bottom-tab-bar-h) + env(safe-area-inset-bottom))` below `lg`, `lg:bottom-0`), `z-50`, `bg-surface border-t border-border`, constrained to `max-w-screen-xl` like the nav. Heading "Cookie preferences", one short intro sentence (what we use cookies for, no legalese; link to `/privacy` **only if the route exists** — it does not until 5.10: leave a TODO comment, do not link to a 404), three category rows (label + one-line description + control), and the three action buttons. Analytics/Marketing controls are `<input type="checkbox" role="switch">` (or a `Switch` built on a native checkbox) with associated `<label>`s; Essential is `checked disabled` with `aria-describedby` explaining why.
  - [x] 2b. Buttons: **Reject non-essential** (`secondary`), **Save choices** (`secondary`), **Accept all** (`primary`) — all `min-h-[44px]`. "Reject" = `setConsent({analytics:false, marketing:false})`; "Accept all" = both true; "Save" = the current toggle state. Any of them closes the sheet. Local toggle state initialises from the stored choices (reopen) or both-off (first visit); it resets each time the sheet opens.
  - [x] 2c. Focus + keys: no autofocus on first visit. When opened by `openPreferences()`, move focus to the dialog heading (`tabIndex={-1}`) and, on close, return focus to the element that opened it (store it in the provider). `Escape` closes the reopened sheet **without** saving; on the first-visit sheet Escape is a no-op. No focus trap, no `aria-hidden` on the rest of the page, no `inert`.
  - [x] 2d. Motion: a short translate/opacity transition guarded with `motion-safe:`; no animation under `prefers-reduced-motion`.
  - [x] 2e. `CookieConsent.test.tsx`: renders nothing on the server snapshot/unknown; first visit shows the dialog with Essential checked+disabled and Analytics/Marketing unchecked; each of the three buttons persists the right choices and closes; toggling then **Save**; reopen pre-fills from the cookie; Escape closes the reopened sheet without saving and does nothing on first visit; first visit never moves focus; reopen focuses the heading and restores focus to the opener; `aria-modal="false"` and no `inert`/`aria-hidden` siblings; sheet uses the bar-aware bottom class below `lg`; axe passes (first visit, reopened, with toggles on); a returning visitor with a valid cookie sees nothing.
- [x] Task 3: Analytics + Sentry gating (AC: 4, 10, 12)
  - [x] 3a. **Dependency (needs Calvin's approval — HALT):** add `@vercel/analytics` (the only new package; do **not** add `@vercel/speed-insights`). Pin an exact version ≥2 weeks old; run the existing dependency/no-gambling audit (Story 1.15's script/CI gate) against it and note the result.
  - [x] 3b. `app/lib/analytics/sentryClient.ts`: `initSentryClient()` — idempotent; dynamically `import("@sentry/nextjs")` and calls `Sentry.init` with the **same options** currently in `sentry.client.config.ts` (`dsn`, `environment`, `release`, `tracesSampleRate`, `enabled` only outside `local`); `closeSentryClient()` → `Sentry.close()` and resets the "initialised" flag so a later re-consent re-inits.
  - [x] 3c. **Remove the pre-consent init.** `sentry.client.config.ts` currently calls `Sentry.init` at import time. Under Turbopack (the Next 16 default) that file is deprecated/not loaded, and under webpack it would run **before** consent — either way it must not exist as an unconditional init. Delete it (or reduce it to a comment-only stub explaining the gate) and confirm `next.config.ts`'s `withSentryConfig` does not auto-inject a client init (read `node_modules/@sentry/nextjs` webpack config notes, check the built client bundle for a top-level `Sentry.init`). Do **not** add an `instrumentation-client.ts` that initialises Sentry — it runs before anything else.
  - [x] 3d. `app/components/consent/AnalyticsGate.tsx` (client, rendered once in the root layout): `useConsent()`; when `analytics === true` mount `<Analytics beforeSend={(e) => (hasConsent("analytics") ? e : null)} />` from `@vercel/analytics/next` (verify the `beforeSend` prop in the installed version) and call `initSentryClient()` in an effect; when it flips to `false` after being `true`, unmount `<Analytics />`, call `closeSentryClient()`, and let `beforeSend` drop any in-flight events (the already-loaded script can't be unloaded; the choice takes full effect on the next page load — say so in the docs, not in the UI). Nothing at all is imported/rendered/initialised while `status !== "decided"` or `analytics === false`. Wrap both in try/catch so an analytics failure can never break the page.
  - [x] 3e. `AnalyticsGate.test.tsx` (mock `@vercel/analytics/next` and `@sentry/nextjs`): **no consent / unknown / none / rejected** → neither the `Analytics` component rendered nor `Sentry.init` called, no `<script>` for `va.vercel-scripts.com`; **analytics granted** → both start exactly once (re-render and a second consent update don't double-init); **marketing-only** → still nothing; **withdrawal** → `Sentry.close` called and `beforeSend` returns `null`; **re-consent** re-inits; an init that throws doesn't throw out of the component.
- [x] Task 4: Footer + layout wiring (AC: 6, 9, 10, 12)
  - [x] 4a. `app/components/layout/SiteFooter.tsx` (server component) with a small client child `ManageCookiesButton` (`"use client"`, calls `openPreferences()` from `useConsent`, `type="button"`, `min-h-[44px]`, text "Manage cookies"). `<footer>` landmark, `border-t border-border`, same `max-w-screen-xl px-4` container as the nav. Leave a clearly marked slot/comment for the Privacy/Terms links that Story 5.10 adds (do not add links to routes that don't exist).
  - [x] 4b. `app/layout.tsx`: wrap the tree in `<ConsentProvider>`; render `<SiteFooter />` after `{children}` **inside** the existing content wrapper (so the 5.6 bottom padding still clears the BottomTabBar); render `<CookieConsent />` and `<AnalyticsGate />` (each in its own `<Suspense fallback={null}>` only if needed — they use no cookies/search params and need none; check the build). **Preserve** ThemeProvider, TopNav + auth slot, SecondaryNav, AuthErrorToast, Toaster offsets, the content-wrapper padding, BottomTabBar and its Suspense.
  - [x] 4c. Tests: `SiteFooter.test.tsx` (landmark, button name, click opens the sheet via the provider, ≥44px, axe); extend nothing in the layout (no layout test file exists — covered by component tests + manual checklist).
- [x] Task 5: Docs (AC: all)
  - [x] 5a. `docs/consent.md` (new, short) — categories, the cookie contract (name/shape/lifetime/attributes), the gating rule ("nothing loads before analytics consent"), how future scripts must gate (`useConsent`/`hasConsent`), why Sentry's client init moved out of `sentry.client.config.ts`, the withdrawal caveat (script stays loaded until next page load, events dropped), jurisdiction decision, and the manual checklist: first visit shows the sheet and **no** request to `va.vercel-scripts.com` / Sentry in DevTools → Network; Reject → still none; Accept all → requests appear without reload; reload keeps the choice and shows no sheet; "Manage cookies" reopens it pre-filled; withdraw analytics → no further events; keyboard-only pass; sheet sits above the mobile tab bar and below toasts; clearing cookies brings the sheet back after ≤12 months expiry.
  - [x] 5b. Add a one-line pointer from `docs/auth.md`'s "Where things live" if it lists layout components (optional).
- [x] Task 6: Verification (AC: 14)
  - [x] 6a. Gate: `npm run typecheck`, `npm run lint`, `npx prettier --check app docs`, `npm test`. `next build` **once, at the end** (Supabase connection slots — `53300`); confirm the build output has no client-side `Sentry.init` outside `initSentryClient` and that pages stay `◐`/`○` (the layout must not turn dynamic).
  - [x] 6b. Browser check (Network tab: no analytics/Sentry requests before consent; sheet vs mobile tab bar at 360/768/1024px) if a browser is available; otherwise list it under "NOT done" in Completion Notes and do **not** claim it.

### Review Findings

- [x] [Review][Patch] Button weight (resolved: Reject non-essential and Accept all both `primary`, Save choices `secondary`) — AC2 says Reject and Accept carry equal visual weight, but Task 2b makes Accept all `primary` and Reject/Save `secondary` (unequal, a dark-pattern risk). Options: (a) Reject non-essential and Accept all both `primary`, Save choices `secondary`, (b) all three `secondary`, (c) keep as built. [app/components/consent/CookieConsent.tsx] (blind+auditor)
- [x] [Review][Patch] Sheet covers content (resolved: publish the sheet height as `--consent-sheet-h` via ResizeObserver and add it to the content padding and Toaster offset while visible) — the first-visit sheet is `fixed` and covers the last content, the footer's "Manage cookies" button and (at `lg`) the footer; toasts share its offset. AC9 says content must stay reachable. Options: (a) publish the sheet height (ResizeObserver → `--consent-sheet-h`) and add it to the content wrapper padding and the Toaster offset while visible, (b) accept (the sheet disappears once the visitor decides). [app/components/consent/CookieConsent.tsx, app/layout.tsx] (edge+blind+auditor)
- [x] [Review][Patch] Sentry init/close race: `closeSentryClient` awaits the pending init and then closes, so a quick withdraw→re-consent (or StrictMode's mount/cleanup/mount) can close the client the new init just created. Serialise init/close through one promise chain with an epoch so a late close can't kill a newer client [app/lib/analytics/sentryClient.ts] (blind+edge+auditor)
- [x] [Review][Patch] Sentry has no consent check after withdrawal (`Sentry.close()` flushes the queue): add `beforeSend`/`beforeSendTransaction` returning `null` unless `hasConsent("analytics")` [app/lib/analytics/sentryClient.ts] (edge+blind)
- [x] [Review][Patch] `memoryRecord` resurrects stale consent: if the cookie is cleared or expires, the in-memory record still wins and analytics keeps running. Use the in-memory record only when the cookie write failed to persist; clear it otherwise. Also use it when `document.cookie` can't be read at all instead of returning "unknown" [app/lib/consent/store.ts] (edge+blind+auditor)
- [x] [Review][Patch] Duplicate `brawliq_consent` cookies (different Path/older deploy): the first match shadows the fresh one — take the first value that parses [app/lib/consent/consent.ts, store.ts] (edge+blind)
- [x] [Review][Patch] `ConsentSheet` toggles never resync if the stored decision changes underneath (another tab), so Save can overwrite a newer decision — key the sheet on the stored values [app/components/consent/CookieConsent.tsx] (edge+blind)
- [x] [Review][Patch] Escape handler is on `document` with no scoping: it also fires for another overlay (cmdk), during IME composition, or when already handled — require `!defaultPrevented`, `!isComposing`, and focus in the sheet or on `body` [app/components/consent/CookieConsent.tsx] (edge+auditor)
- [x] [Review][Patch] Focus return is fragile: `openerRef` is overwritten if Manage cookies is activated while the sheet is open, Safari doesn't focus buttons on click, and the opener can unmount — never overwrite while open, capture the clicked element, and fall back to the footer button [app/lib/consent/useConsent.tsx, ManageCookiesButton.tsx] (edge)
- [x] [Review][Patch] `notify()` isn't isolated: one throwing listener stops the rest (including AnalyticsGate), so a withdrawal isn't applied — wrap each call [app/lib/consent/store.ts] (edge)
- [x] [Review][Patch] Import `@vercel/analytics/next` with `next/dynamic` (`ssr: false`) so nothing is imported before consent, matching Task 3d's wording [app/components/consent/AnalyticsGate.tsx] (auditor)
- [x] [Review][Patch] Small spec/markup fixes: export `getConsent()` (AC12 names it; alias of `getConsentSnapshot`), drop the invalid `readOnly` on the disabled Essential checkbox [app/lib/consent/store.ts, CookieConsent.tsx] (auditor+blind)
- [x] [Review][Patch] Docs: say that withdrawing doesn't delete data already collected, and drop the "server Sentry sends no browser identifiers" wording in favour of "unchanged and out of scope" [docs/consent.md] (blind)
- [x] [Review][Defer] Cross-tab sync only re-reads on focus/visibilitychange (a withdrawal in a visible, unfocused window isn't applied until focus) — deferred, add a `BroadcastChannel` signal later
- [x] [Review][Defer] No server-side consent log (GDPR accountability) and no policy-version tie-in to force re-consent — deferred, needs a product/legal decision
- [x] [Review][Defer] Safari ITP caps JS-set cookies at 7 days, so Safari visitors are re-asked weekly — deferred, known browser limit
- [x] [Review][Defer] No link to a privacy/cookie policy or named vendors in the sheet — deferred to Story 5.10 (`/privacy`)

## Dev Notes

### Scope boundaries (do not expand)

- In: consent cookie codec + store, `CookieConsent` sheet, `AnalyticsGate` (Vercel Analytics + Sentry client), minimal `SiteFooter` with "Manage cookies", layout wiring, the `sentry.client.config.ts` change, `@vercel/analytics` dependency, docs.
- Out: the `/privacy` and `/terms` pages, footer links to them and all funnel events (`landing`, `prediction_view`, `account_created`, `first_follow`) — **Story 5.10**; account export/delete (5.8/5.9); server-side Sentry changes; Vercel Speed Insights; any marketing/ads script (the Marketing toggle only stores a choice); geo-IP detection; a consent-record database table or server-side consent log (client cookie only); cross-subdomain cookies; a CMP vendor/IAB TCF; per-script granular toggles beyond the three categories.

### What exists today (read these before editing)

- `app/layout.tsx` — ThemeProvider > TopNav (auth slot in Suspense) > SecondaryNav (Suspense) > AuthErrorToast (Suspense) > `<Toaster offset/mobileOffset …>` > content wrapper (`flex-1 flex flex-col pb-[calc(var(--bottom-tab-bar-h)+env(safe-area-inset-bottom))] lg:pb-0`) > BottomTabBar (Suspense). `export const viewport = { viewportFit: "cover" }`. A comment there already says: _"5.7 CookieConsent is also a bottom-sheet: stack it above this bar."_ There is **no footer**.
- `app/globals.css` — `--bottom-tab-bar-h: 3.5rem` (the 5.6 variable), `html { scroll-padding-bottom … }`, a media-query override restoring sonner's desktop offsets, the global 2px gold `:focus-visible` ring.
- `app/components/nav/BottomTabBar.tsx` — `fixed inset-x-0 bottom-0 z-40 lg:hidden`. The consent sheet must be **above** it (z-50 and the `bottom:` offset), never behind it.
- `sentry.client.config.ts` (repo root) — `Sentry.init({...})` at import time. `instrumentation.ts` → `instrumentation.node.ts`/`instrumentation.edge.ts` init **server** Sentry (keep). `next.config.ts` wraps the config in `withSentryConfig` (org/project from env, `widenClientFileUpload`, source maps). `@sentry/nextjs` ^10.63.
- `package.json` — `@sentry/nextjs`, `sonner`, `lucide-react`, `next 16.2.6`, `react 19.2.4`; **no** `@vercel/analytics`, **no** `@radix-ui/*` as direct dependencies (Radix is only a transitive dep of `cmdk`) — do not import Radix directly; build the sheet with plain elements (it is intentionally non-modal anyway).
- `app/components/atomic/Button.tsx` — `Button` (`variant` primary/secondary/tertiary/destructive) and `buttonClasses()`. Reuse; don't hand-roll button styles.
- `app/components/theme/ThemeProvider.tsx` — essential/localStorage-based theme; not gated.
- Components live in `atomic/ composite/ nav/ templates/ theme/` (no top-level components). AR21's path `app/components/CookieConsent.tsx` predates that structure: use `app/components/consent/` for the new components and `app/components/layout/` for the footer (note the deviation in Completion Notes).

### The traps

1. **Sentry is initialised before consent today.** `sentry.client.config.ts` runs `Sentry.init` at import. Do not "gate" it by flipping `enabled` — the SDK would still be loaded and registered. Remove the unconditional init and initialise **only** from `AnalyticsGate` after consent (dynamic import). Also confirm no other path initialises the browser SDK (`withSentryConfig` injections, `instrumentation-client.ts`, `global-error.tsx`, `Sentry.captureException` from a component).
2. **Hydration.** The consent cookie is only knowable on the client. Don't read it in a Server Component (`cookies()` would turn the whole app dynamic and break the static shell the 5.6 nav relies on). Use `useSyncExternalStore` with a server snapshot of `"unknown"` and render nothing until the client snapshot says otherwise — otherwise returning visitors flash the sheet and React logs a hydration mismatch.
3. **`<Analytics />` loads its script on mount.** Mounting it "disabled" is not gating. Mount it only after consent. Withdrawal can't unload an already-fetched script, hence `beforeSend → null` plus unmount.
4. **Non-blocking means non-blocking.** No overlay, no `aria-modal="true"`, no focus trap, no body scroll lock, no autofocus. A modal consent wall would also trap keyboard users behind the sheet and obscure the 5.6 tab bar.
5. **Stacking.** TopNav and BottomTabBar are `z-40`; the sheet is `z-50`; sonner uses a very high z-index so toasts stay on top. On mobile the sheet must be offset by `--bottom-tab-bar-h` + safe area or it hides the tab bar's labels.
6. **Cookie attributes.** Not `HttpOnly` (the client reads it) — acceptable because it carries no secret; `SameSite=Lax`, `Secure` on https, `Path=/`, no `Domain`. Keep the value tiny (a few dozen bytes).
7. **Don't link to routes that don't exist.** `/privacy` arrives in 5.10 — no link yet (a TODO comment only). Same rule that kept 5.6's `/account` free of export/delete links.
8. **Tests must prove "nothing before consent".** Asserting a component "renders null" is not enough — assert `Sentry.init` was **not called** and no `va.vercel-scripts.com` script/`@vercel/analytics` component was rendered, in every non-consented state.

### Previous story intelligence (5.6, 5.5, 5.4, 5.2)

- 5.6 review lessons to apply up front: one CSS variable for layout offsets (`--bottom-tab-bar-h`) instead of hand-synced numbers; keep fixed UI from covering content (`scroll-padding-bottom` already set); no false `aria-current`/ARIA states; don't claim behaviour you can't verify (visual checks → "NOT done"); share helpers instead of duplicating logic; axe tests for **every** UI state, including the reopened and error/empty variants; assert behaviour (init not called), not class strings alone.
- 5.5/5.6: stories add review findings as `### Review Findings`; patches are applied in-story; deferred items go to `deferred-work.md`.
- Windows/bash note from 5.6: multi-line bash heredocs containing apostrophes failed to parse — write files with the Write/Edit tools.
- Pre-existing issue flagged twice (5.5, 5.6): `getCurrentUserId`/`AuthControls`/`AccountContent` catch blocks swallow Next prerender signals (`unstable_rethrow`). Not this story — don't copy that pattern into the new client code (client components don't hit it, but keep any server code free of blanket catches).

### Git intelligence

Recent commits: `95755df` (5.6 nav + /follows + /account), `133e10c` (5.5 home). Conventions: `feat(5.x): …` commit per story phase, colocated `*.test.ts(x)`, prettier-formatted, lefthook runs lint + format on commit. The 5.6 layout edits (Suspense-wrapped nav, Toaster offsets, content padding, `viewport` export) are the most relevant diff to build on. New dependencies in earlier stories (`@supabase/ssr`, 5.1) were done behind an explicit approval gate.

### Testing standards

Vitest 4 + Testing Library 16 + `vitest-axe`; jsdom for components (cookies work through `document.cookie`; clear them in `beforeEach`); mock `@sentry/nextjs`, `@vercel/analytics/next`, and `next/*` as needed. CI has no database — nothing here touches the DB. Baseline before this story: **1095 tests passing**; none may be modified except to extend. Use fake timers sparingly; prefer user-event/`fireEvent` for keyboard (Escape, Tab) assertions.

### Build / environment cautions

- Run `next build` **once**, at the end (repeated builds exhausted Supabase connection slots before, `53300`).
- A new dependency means a `package-lock.json` change — HALT for approval first (Task 3a), pin an exact version at least two weeks old, run the 1.15 dependency audit.
- Nothing is committed automatically. Windows/OneDrive working dir; sandbox may block some commands.

### Latest tech notes

- `@vercel/analytics`: use the framework entry `@vercel/analytics/next` (`<Analytics />`); it supports `beforeSend` (a function receiving the event, returning it or `null`) — verify in the installed version's types. It injects `/_vercel/insights/script.js` (or `va.vercel-scripts.com` outside Vercel) only when mounted.
- `@sentry/nextjs` 10.x: `Sentry.init` can be called from client code after load; `Sentry.close()` flushes and disables the client. With Turbopack, `sentry.client.config.ts` is deprecated in favour of `instrumentation-client.ts` — we deliberately use neither for client init (consent gate), per the trap above.
- Next 16: `usePathname`/client hooks under `cacheComponents` — this story uses none of the dynamic APIs; keep it that way so the layout remains static. Read `node_modules/next/dist/docs/` (AGENTS.md) before relying on any Next API.

### Open Questions — RESOLVED 2026-12-15: Calvin chose the recommended default for all six (incl. approval to add `@vercel/analytics`, exact pinned version, after the 1.15 audit)

1. **Jurisdiction.** The story title says "EEA/UK or CCPA visitors" but the AC says "first-time visitor". Recommended: show the sheet to **everyone** with opt-in (off-by-default) worldwide — simplest, strictest, no geo-IP. Alternative: geo-gate on `x-vercel-ip-country`/region (needs a server header read → dynamic layout or a proxy-set cookie).
2. **Footer.** There is no footer, but "Manage cookies in the footer" is an AC and 5.10 later adds Privacy/Terms there. Recommended: add a minimal `SiteFooter` here (Manage cookies only). Alternative: put "Manage cookies" in the account page/nav and let 5.10 create the footer (but the AC says every page, so this fails the AC until 5.10).
3. **Sentry scope.** Gate only the **browser** SDK (server-side Sentry sends no browser identifiers and stays on). Confirm that's acceptable for the privacy policy, or whether server-side error reporting should also be consent-gated (not feasible per-visitor).
4. **New dependency.** Approve adding `@vercel/analytics` (exact pinned version, run the 1.15 audit). Speed Insights is **not** included.
5. **File location.** Follow the repo's folder convention (`app/components/consent/`, `app/components/layout/`) rather than AR21's literal `app/components/CookieConsent.tsx`. Recommended: yes.
6. **Consent lifetime.** 12 months, then re-ask. Recommended; alternative 6 months.

## Dev Agent Record

### Agent Model Used

Claude Sonnet 5.5 (claude-sonnet-5-5)

### Debug Log References

- Tests: 1095 → 1164 passing (+69); typecheck / lint / prettier clean; `next build` green once at the end (route table unchanged: `/` and the other pages still `◐`, `/styleguide` and `/robots.txt` `○` — the layout stayed static).
- Dependency: `@vercel/analytics` 2.0.1 (npm `latest`, published 2026-03-12 — well over two weeks old), installed with `--save-exact`. The 1.15 no-gambling denylist check (same regex as `.github/workflows/ci.yml`, run locally against package.json) found no violations. `npm install` printed pre-existing `npm audit` notices; none concern `@vercel/analytics`.
- Bundle check after build: the Sentry SDK chunk is NOT referenced by any prerendered page HTML (loaded lazily through the dynamic import); the eagerly loaded chunk only holds the small `sentryClient.ts` option object and the Vercel Analytics library code (which injects its script only when `<Analytics />` mounts). No `sentry.client.config.ts` / `instrumentation-client.ts` exists any more.
- A bash heredoc with apostrophes failed again on this shell in an earlier story; all files here were written with Write/Edit.

### Completion Notes List

- **Consent model** (`app/lib/consent/`): pure codec (`consent.ts` — `brawliq_consent`, `{v:1, analytics, marketing, ts}`, 12-month `Max-Age`, `Path=/`, `SameSite=Lax`, `Secure` only on https, never `HttpOnly`/`Domain`; parsing never throws and any malformed/unknown-version value = "no decision"), client store (`store.ts` — referentially stable snapshots for `useSyncExternalStore`, same-tab notify, re-read on focus/visibilitychange, in-memory fallback when cookies are blocked, `hasConsent()` for non-React callers), and `useConsent`/`ConsentProvider` (UI state: sheet reopened + opener element for focus return).
- **CookieConsent sheet**: non-blocking (no overlay/trap/scroll lock/autofocus, `aria-modal="false"`), renders nothing until the client has read the cookie (server snapshot = "unknown"), Essential locked on, Analytics/Marketing off by default, equal-weight **Reject non-essential / Save choices / Accept all**; reopening pre-fills, focuses the heading and restores focus to the opener; Escape closes a reopened sheet without saving and is a no-op on first visit. Positioned above the 5.6 tab bar with `--bottom-tab-bar-h` + safe area, `z-50`.
- **Gating**: `AnalyticsGate` is the only place Vercel Analytics and browser Sentry start; nothing renders/initialises until the visitor has decided and granted analytics. Withdrawal unmounts `<Analytics />`, closes Sentry and `beforeSend` drops in-flight events. `initSentryClient` is idempotent and dynamic-imports `@sentry/nextjs`; options copied unchanged from the old client config.
- **Removed `sentry.client.config.ts`** (it ran `Sentry.init` at import — before consent under webpack, and not loaded at all under Turbopack). Server-side Sentry is untouched. Browser Sentry error reporting therefore now only runs for consenting visitors (and wasn't running at all under Turbopack before).
- **Footer**: new minimal `SiteFooter` + `ManageCookiesButton` inside the padded content wrapper (clears the tab bar); no links to routes that don't exist yet (Privacy/Terms slot left for 5.10). Layout now wraps the tree in `ConsentProvider` and renders `CookieConsent` + `AnalyticsGate`; existing nav/toaster/padding untouched.
- **Deviation from AR21 (as agreed in Open Question 5):** components are in `app/components/consent/` and `app/components/layout/`, not a top-level `app/components/CookieConsent.tsx`.
- Task 5b (a pointer from `docs/auth.md`) was optional and skipped — `docs/consent.md` stands alone.
- **NOT done:** the browser check (DevTools Network proving no analytics/Sentry requests before consent; sheet vs tab bar at 360/768/1024px) and the `docs/consent.md` manual checklist — they need a browser. No live Vercel/Sentry verification (both are mocked in tests).
- Review fix: `AnalyticsGate` now loads `@vercel/analytics/next` via `next/dynamic` (`ssr: false`), so nothing from it is imported before consent.

### File List

New:
- app/lib/consent/consent.ts
- app/lib/consent/consent.test.ts
- app/lib/consent/store.ts
- app/lib/consent/store.test.ts
- app/lib/consent/useConsent.tsx
- app/lib/analytics/sentryClient.ts
- app/components/consent/CookieConsent.tsx
- app/components/consent/CookieConsent.test.tsx
- app/components/consent/AnalyticsGate.tsx
- app/components/consent/AnalyticsGate.test.tsx
- app/components/layout/SiteFooter.tsx
- app/components/layout/SiteFooter.test.tsx
- app/components/layout/ManageCookiesButton.tsx
- docs/consent.md

Modified:
- app/layout.tsx
- app/globals.css
- package.json
- package-lock.json
- _bmad-output/implementation-artifacts/5-7-build-cookieconsent-analytics-initialization-gating.md
- _bmad-output/implementation-artifacts/sprint-status.yaml

Deleted:
- sentry.client.config.ts

### Change Log

- 2026-12-15: Story 5.7 implemented — cookie-consent model + store, non-blocking CookieConsent sheet, AnalyticsGate (Vercel Analytics + browser Sentry only after analytics consent), minimal SiteFooter with Manage cookies, `@vercel/analytics` 2.0.1, removed the pre-consent `sentry.client.config.ts`, docs. Status → review.
- 2026-12-15: Code review — 2 decisions + 13 patches applied (see Review Findings); tests 1164 → 1182; status → done.
