# Funnel analytics (Story 5.10, NFR-O2)

Four events measure the path from first visit to an engaged account. They go to **Vercel Web Analytics
custom events**, only with **analytics consent** (see `docs/consent.md`), and carry **no personal data**.

| Event             | When it fires                                                                               | Properties                                                                           |
| ----------------- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| `landing`         | First page view of a browser session that happens with analytics consent (once per session) | `section`: `home` `fighter` `fight` `event` `calibration` `compare` `search` `other` |
| `prediction_view` | A fight page's prediction is at least 50% visible (once per page mount)                     | `confident`: boolean                                                                 |
| `account_created` | The sign-in that **created** the account lands back on the site                             | none                                                                                 |
| `first_follow`    | A signed-in user's very first follow (a real insert while they had zero follows)            | none                                                                                 |

## The one wrapper rule

`app/lib/analytics/events.ts` (`trackFunnelEvent`) is the **only** module that may import `track` from
`@vercel/analytics` — a test greps the source tree and fails otherwise. It:

1. returns immediately unless `hasConsent("analytics")` (nothing is sent, queued or stored);
2. accepts only the four event names and **allow-listed** properties (`sanitizeProps` drops everything
   else: ids, slugs, emails, free text, wrong types);
3. never throws.

To add an event: extend `FUNNEL_EVENTS`, `FunnelEventProps` and `ALLOWED` there, add tests, and update
the table above. Never pass a path, slug, id or email as a property.

## Why there is a queue

Vercel's `track()` **silently drops** events until `<Analytics />` has installed `window.va`, and that
component only mounts after consent (`AnalyticsGate`). Events sent in the gap are held in a small
in-memory queue (max 20, never persisted). `AnalyticsGate` polls (250 ms, ~20 s max) and calls
`flushFunnelEvents()` once `window.va` exists; withdrawing consent empties the queue. `beforeSend` in
`AnalyticsGate` remains the backstop for anything already in flight.

## Where each event comes from

- `landing` — `LandingTracker` (in the root layout, inside `<Suspense>`). Dedupe key:
  `sessionStorage["brawliq_landing_sent"]`, written only after consent. `sectionForPath()`
  (`app/lib/analytics/section.ts`) maps the pathname to the closed section set.
- `prediction_view` — `PredictionViewTracker` in `FightPageTemplate`, right after the prediction. It renders a
  `hidden` marker (no layout/SEO change) and observes the element before it (IntersectionObserver, 0.5).
- `account_created` — `app/auth/callback/route.ts` checks the exchanged user: `last_sign_in_at` within 60 s
  of `created_at` means this sign-in created the account, so it appends `?account_created=1` to the redirect.
  `AccountCreatedTracker` fires the event and strips the flag. A brand-new user who has not yet answered the
  cookie sheet produces **no** event (consent comes first) — expect `account_created` to undercount
  `first_follow`-era users who accept later. That is intended.
- `first_follow` — `followTarget` returns `{ ok: true, firstFollow: true }` only for a real insert when the
  user currently has **no** follows; `FollowButton` then fires the event (even if the user navigates away
  mid-write). Repeats and conflicts never report it. **Known overcount:** a user who unfollows everything and
  follows again has zero follows once more, so the event can fire again (a true "ever" needs a stored
  history column — accepted trade-off, Story 5.10 review).

## Seeing the events

Vercel dashboard → project → **Analytics** → **Events**. Custom events may require a Vercel plan that includes
them — check your plan's Web Analytics limits (not verified here). Filter by event name; `landing` can
be broken down by `section`. Build the funnel from the four event names. Events only appear for visitors
who granted analytics consent, so absolute numbers understate traffic.

## Launch checklist

- [ ] Fill the real legal facts in `app/lib/legal/legal.ts` (entity name, contact email, jurisdiction,
      effective date), have counsel review `/privacy` and `/terms`, then set `LEGAL_READY = true`
      (removes the draft notice, allows indexing, adds both pages to the sitemap).
- [ ] Confirm `NEXT_PUBLIC_SITE_URL` is the production origin (canonical URLs and sitemap).
- [ ] Verify in a production-like deployment, with consent granted, that all four events appear in the
      Vercel Events view; and with consent rejected, that none do.
- [ ] Confirm the Vercel plan includes custom events.
