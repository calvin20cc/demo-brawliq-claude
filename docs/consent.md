# Cookie consent & analytics gating (Story 5.7)

Nothing non-essential runs in the browser until the visitor has said yes. This page is the contract
for anyone adding a script, a tracker or a funnel event.

## Categories

| Category      | Default | What it covers                                                                     |
| ------------- | ------- | ---------------------------------------------------------------------------------- |
| **Essential** | on      | Supabase `sb-*` auth cookies, the theme setting, the consent cookie. Never gated.  |
| **Analytics** | **off** | Vercel Analytics and the **browser** Sentry SDK.                                   |
| **Marketing** | **off** | Stored only. No marketing script exists yet; future ones must gate on this choice. |

Opt-in applies to **everyone**, worldwide (no geo-detection): stricter than CCPA's opt-out and no
geo-IP dependency.

## The cookie

`brawliq_consent` — a first-party cookie holding URL-encoded JSON `{ v: 1, analytics, marketing, ts }`.

- `Path=/`, `Max-Age` = 12 months (then the visitor is asked again), `SameSite=Lax`, `Secure` on https.
- **Not** `HttpOnly` (the browser reads it; it carries no secret) and no `Domain` (host-only).
- A malformed value, an unknown `v`, or a non-boolean field is treated as "no decision" — the sheet
  simply reappears. Parsing never throws (`app/lib/consent/consent.ts`).
- If the browser blocks cookies, the choice is still honoured in memory for the session.

## How it works

- `app/lib/consent/` — the pure codec (`consent.ts`), the client store (`store.ts`) and the React
  hook/provider (`useConsent.tsx`). The cookie is only readable in the browser, so the store is read
  with `useSyncExternalStore` and a server snapshot of `"unknown"`. **The layout never calls
  `cookies()`**, so it stays static; the sheet renders nothing until the client has read the cookie
  (no flash for returning visitors, no hydration mismatch).
- `app/components/consent/CookieConsent.tsx` — the non-blocking bottom sheet (no overlay, no focus
  trap, no scroll lock, no autofocus, `aria-modal="false"`). Below `lg` it sits above the mobile tab
  bar via `--bottom-tab-bar-h`; toasts still render above it.
- `app/components/consent/AnalyticsGate.tsx` — **the only place** Vercel Analytics and browser Sentry
  start. It renders/initialises nothing until the visitor has decided **and** granted analytics.
- `app/components/layout/SiteFooter.tsx` — the footer with **Manage cookies** (reopens the sheet,
  pre-filled; focus returns to the button on close; Escape closes without saving). It also links to
  `/privacy` and `/terms`; the cookie sheet links to `/privacy#cookies`.

## Rules for new code

1. **Never** add a third-party script, SDK init or tracker anywhere else. Put it behind
   `useConsent()` (React) or `hasConsent("analytics" | "marketing")` (non-React) and render it from a
   gate like `AnalyticsGate`.
2. Funnel events (`landing`, `prediction_view`, `account_created`, `first_follow`, Story 5.10) go only
   through `trackFunnelEvent` (`app/lib/analytics/events.ts`), which checks `hasConsent("analytics")`
   and is the sole importer of Vercel's `track()`. See `docs/analytics.md`.
3. Do **not** read the consent cookie in a Server Component or the proxy to decide what to render — it
   would make the whole app dynamic.
4. Do **not** initialise the browser Sentry SDK at import time or from `instrumentation-client.ts`
   (that runs before anything else). The old root `sentry.client.config.ts` did exactly that and was
   removed: under webpack it ran before consent, and under Turbopack (the Next 16 default) it is not
   loaded at all. Browser Sentry now starts from `app/lib/analytics/sentryClient.ts`.
5. Server-side Sentry (`instrumentation.node.ts` / `instrumentation.edge.ts`) is unchanged and outside
   this consent gate (it runs on the server, not in the visitor's browser).
6. Layout: the sheet is fixed, so it publishes its live height as `--consent-sheet-h` (0px when hidden).
   The page padding, toast offset and `scroll-padding-bottom` add it, so it never hides the last content
   or the footer. Keep using that variable for anything else that sits at the bottom of the viewport.

## Withdrawing consent

Turning Analytics off (Manage cookies → Save, or Reject) immediately unmounts `<Analytics />`, closes
the Sentry client (init/close are serialised, so a quick withdraw → re-consent always ends in the
last state) and makes the `beforeSend` / `beforeSendTransaction` hooks drop any in-flight events. An
already-fetched script can't be unloaded, so the choice takes **full** effect on the next page load.

Withdrawing stops **future** collection only: it does not delete data that was already collected, and
the UI does not claim otherwise. A decision made in another tab is picked up when this tab regains
focus (cookies fire no change event); if the consent cookie is cleared or expires, consent is revoked
at the next read rather than lingering in memory.

## Manual checklist

1. Fresh profile, open the site: the sheet appears; DevTools → Network shows **no** request to
   `/_vercel/insights` / `va.vercel-scripts.com` and **no** Sentry (`ingest.sentry.io`) request.
2. **Reject non-essential** → the sheet closes; still no analytics/Sentry requests; reload → no sheet.
3. Clear cookies, **Accept all** → the requests appear **without** a reload; reload → no sheet,
   requests still happen.
4. **Manage cookies** in the footer reopens the sheet pre-filled with your choices; Escape closes it
   without changing them; focus returns to the footer button.
5. Turn Analytics off and save → no further analytics events.
6. Keyboard only: Tab reaches every switch and button with the gold focus ring; Escape behaves as above.
7. Mobile (≤ 1023px): the sheet sits **above** the tab bar and does not hide it; toasts appear above both.
8. Sign in and use the site with the sheet undecided: sign-in/sign-out still work (essential cookies are
   not gated).
