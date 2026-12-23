---
stepsCompleted:
  - step-01-validate-prerequisites
  - step-02-design-epics
  - step-03-create-stories
  - step-04-final-validation
status: complete
completedAt: 2026-05-20
inputDocuments:
  - _bmad-output/planning-artifacts/prd/index.md
  - _bmad-output/planning-artifacts/prd/executive-summary.md
  - _bmad-output/planning-artifacts/prd/project-classification.md
  - _bmad-output/planning-artifacts/prd/success-criteria.md
  - _bmad-output/planning-artifacts/prd/user-journeys.md
  - _bmad-output/planning-artifacts/prd/innovation-novel-patterns.md
  - _bmad-output/planning-artifacts/prd/web-application-specific-requirements.md
  - _bmad-output/planning-artifacts/prd/project-scoping-phased-development.md
  - _bmad-output/planning-artifacts/prd/functional-requirements.md
  - _bmad-output/planning-artifacts/prd/non-functional-requirements.md
  - _bmad-output/planning-artifacts/architecture/index.md
  - _bmad-output/planning-artifacts/architecture/project-context-analysis.md
  - _bmad-output/planning-artifacts/architecture/starter-template-evaluation.md
  - _bmad-output/planning-artifacts/architecture/core-architectural-decisions.md
  - _bmad-output/planning-artifacts/architecture/implementation-patterns-consistency-rules.md
  - _bmad-output/planning-artifacts/architecture/project-structure-boundaries.md
  - _bmad-output/planning-artifacts/architecture/architecture-validation-results.md
  - _bmad-output/planning-artifacts/ux-design-specification/index.md
  - _bmad-output/planning-artifacts/ux-design-specification/executive-summary.md
  - _bmad-output/planning-artifacts/ux-design-specification/core-user-experience.md
  - _bmad-output/planning-artifacts/ux-design-specification/desired-emotional-response.md
  - _bmad-output/planning-artifacts/ux-design-specification/ux-pattern-analysis-inspiration.md
  - _bmad-output/planning-artifacts/ux-design-specification/design-system-foundation.md
  - _bmad-output/planning-artifacts/ux-design-specification/core-user-experience-defined.md
  - _bmad-output/planning-artifacts/ux-design-specification/visual-design-foundation.md
  - _bmad-output/planning-artifacts/ux-design-specification/design-direction-decision.md
  - _bmad-output/planning-artifacts/ux-design-specification/user-journey-flows.md
  - _bmad-output/planning-artifacts/ux-design-specification/component-strategy.md
  - _bmad-output/planning-artifacts/ux-design-specification/ux-consistency-patterns.md
  - _bmad-output/planning-artifacts/ux-design-specification/responsive-design-accessibility.md
---

# demo-brawliq-claude - Epic Breakdown

## Overview

This document provides the complete epic and story breakdown for **demo-brawliq-claude** (BrawlIQ website redesign), decomposing the requirements from the PRD, UX Design, and Architecture into implementable stories.

## Requirements Inventory

### Functional Requirements

**Data Pipeline & Operations**

- FR1 [MVP]: The system ingests fighter, fight, and event data from UFCStats on a scheduled cadence.
- FR2 [MVP]: New fight results land in the database within 24 hours of the fight ending.
- FR3 [MVP]: Ingest runs are observable — status, last successful run, and failure history are queryable from an admin dashboard.
- FR4 [MVP]: Ingest failures trigger alerts to the data operations team.
- FR5 [MVP]: A data operations engineer can manually re-run a failed ingest for a specific event or date.
- FR6 [MVP]: A data operations engineer can trigger a selective cache/CDN purge for affected pages following data corrections.
- FR7 [MVP]: The system maintains an audit log of ingest runs and admin actions.
- FR8 [Growth]: The system ingests data from additional configured sources beyond UFCStats (Bellator, PFL, ONE, Tapology supplement, etc.).
- FR9 [Vision]: The system ingests fight statistics extracted from fight video footage via a computer-vision pipeline.
- FR10 [Vision]: CV-derived statistics are tagged in the database with their provenance and confidence; the product distinguishes "promotion-published" data from "BrawlIQ-derived" data.

**Content Discovery & Navigation**

- FR11 [MVP]: A fan can search for fighters by name from any page.
- FR12 [MVP]: A fan can browse fighters by weight class, gender, league, and status (active/retired).
- FR13 [MVP]: A fan can browse upcoming and past events.
- FR14 [MVP]: Every fighter, fight, event, and weight class has a unique canonical URL.
- FR15 [MVP]: Every public page is server-rendered and indexable by search engines.
- FR16 [MVP]: The system publishes a sitemap reflecting all canonical URLs.

**Fighter, Fight & Event Information**

- FR17 [MVP]: A fan can view a fighter's profile containing record, recent results, and key statistics.
- FR18 [MVP]: A fan can view per-round and situational statistics for a fighter (round-by-round splits, opponent-stance splits, etc.).
- FR19 [MVP]: A fan can view a side-by-side comparison of any two fighters.
- FR20 [MVP]: A fan can view an event page listing every fight on the card.
- FR21 [MVP]: A fan can view a fight page showing the matchup, prediction, and key comparison points.

**Prediction & Trust Layer**

- FR22 [MVP]: A fan can see the ML prediction (probability and method) on every upcoming fight page.
- FR23 [MVP]: A fan can see the model's confidence interval and historical calibration alongside any prediction.
- FR24 [MVP]: A fan can see a brief explanation of why the model favors one fighter.
- FR25 [MVP]: When the model's confidence is below threshold, the system displays "no confident pick" rather than forcing a prediction.
- FR26 [MVP]: A fan can compare model predictions to actual results for past fights.
- FR27 [MVP]: The system does not present betting odds, lines, or sportsbook affiliate links anywhere in the product (structural constraint).

**User Accounts & Personalization**

- FR28 [MVP]: A visitor can create an account via Google OAuth.
- FR29 [MVP]: An authenticated user can sign in and out across sessions and devices.
- FR30 [MVP]: An authenticated user can follow fighters.
- FR31 [MVP]: An authenticated user can follow fights and events.
- FR32 [MVP]: An authenticated user sees a personalized home view showing followed fighters' upcoming fights and recent results.
- FR33 [Growth]: An authenticated user receives a fight-week digest summarizing followed fighters' upcoming fights.
- FR34 [Growth]: A fan can subscribe to a premium tier.
- FR35 [Growth]: A premium user has access to gated data and advanced analytics not available on the free tier.

**Sharing & Public Views**

- FR36 [MVP]: A fan can share a fighter comparison via a public URL viewable without an account.
- FR37 [Growth]: An authenticated user can share a saved custom analytics view via a public URL viewable without an account.
- FR38 [Vision]: A developer or partner can query BrawlIQ data via a public, documented API.

**Customization & AI Exploration**

- FR39 [Growth]: An authenticated user can build a custom analytics view filtering by attributes such as opponent stance, weight class, era, round, and time-window.
- FR40 [Growth]: An authenticated user can save, name, and revisit custom analytics views.
- FR41 [Growth]: An authenticated user can ask a natural-language question of the data and receive an answer grounded in the database.
- FR42 [Growth]: An authenticated user can request a narrative explanation of a matchup or prediction; the system refuses to generate when supporting data is insufficient.

**Rankings & Ratings**

- FR43 [Growth]: A fan can view an Elo-based fighter ranking for a league, filterable by weight class, computed from completed fight results.
- FR44 [Growth]: A fan can see a fighter's current Elo rating, rank, and rating history on their profile, and each fighter's pre-fight rating on a fight page. Ratings are presented as rankings only — never as odds or betting lines (FR27).

**Total: 44 FRs** (24 MVP, 13 Growth, 3 Vision, 4 structural/constraint).

### NonFunctional Requirements

**Performance**

- NFR-P1: Top page templates (homepage, fighter, fight, event) meet Core Web Vitals "Good" thresholds at p75 mobile: LCP < 2.5s, INP < 200ms, CLS < 0.1.
- NFR-P2: First-load JavaScript on SEO-critical pages does not exceed 150KB gzipped.
- NFR-P3: TTFB from CDN-cached pages is < 200ms p75.
- NFR-P4: ML prediction rendering on a fighter comparison or fight page occurs within 500ms p95 of page-interactive.
- NFR-P5: Performance regressions below the above thresholds block deployment to production.

**Security**

- NFR-S1: All traffic uses HTTPS; HTTP requests redirect to HTTPS.
- NFR-S2: User credentials are never stored by BrawlIQ; authentication is delegated to OAuth providers.
- NFR-S3: Session tokens are stored in HTTP-only, Secure, SameSite-strict cookies.
- NFR-S4: Data is encrypted in transit (TLS 1.2+) and at rest (database-level encryption).
- NFR-S5: Admin and data-operations functionality is gated by role-based authorization; no public route exposes admin capabilities.
- NFR-S6: The system follows OWASP Top 10 mitigations as a baseline (XSS, SQLi, CSRF, etc.).
- NFR-S7: Secrets (API keys, DB credentials, OAuth client secrets) are managed via a secrets manager, never committed to source.
- NFR-S8: When the premium tier launches, payment processing is delegated to a PCI-DSS compliant processor (e.g., Stripe); BrawlIQ does not store card data.

**Scalability**

- NFR-SC1: The system supports a 10× traffic spike on fight nights relative to weekly baseline without serving errors or exceeding p95 latency targets.
- NFR-SC2: Read-heavy traffic is absorbed by edge CDN caching of canonical fighter/fight/event pages; the origin scales horizontally for cache misses.
- NFR-SC3: The system supports growth to 100K MAU on launch infrastructure without architectural rewrite.
- NFR-SC4: The database schema supports league-agnostic data — adding a new league does not require schema migration.

**Reliability & Availability**

- NFR-R1: The production system achieves 99.5% monthly uptime, measured by external monitoring.
- NFR-R2: Ingest scheduled runs achieve ≥ 99% first-attempt success across a rolling 30-day window.
- NFR-R3: Critical user paths (fighter view, fight view, comparison) degrade gracefully when the ML prediction service is unavailable — pages still render with last-known data and a "prediction temporarily unavailable" placeholder.
- NFR-R4: Cache misses do not cascade into origin overload — origin requests are coalesced per cache key.
- NFR-R5: Recovery time objective (RTO) for a complete outage is < 4 hours.

**Accessibility**

- NFR-A1: Public site meets WCAG 2.1 AA across all primary page templates.
- NFR-A2: Keyboard navigation operates all interactive surfaces (comparison, filter, save, custom views).
- NFR-A3: Color contrast meets AA against background variants on all load-bearing text and UI elements.
- NFR-A4: Charts and visualizations provide text-equivalent summaries accessible to screen readers.
- NFR-A5: Reduced-motion user preference is respected for animated content.

**Privacy & Compliance**

- NFR-PR1: The system complies with GDPR for users in scope: cookie consent, data export on request, account deletion on request.
- NFR-PR2: The system complies with CCPA for users in scope.
- NFR-PR3: Personal data collected is limited to what is required for service operation (email, display name, OAuth subject identifier, follows list).
- NFR-PR4: Cookie consent is explicit and granular (essential vs analytics vs marketing).
- NFR-PR5: A privacy policy and terms of service are published and linked from every page.

**Observability**

- NFR-O1: Core Web Vitals are collected from real users (RUM) and visible on an internal dashboard.
- NFR-O2: Funnel events (landing → prediction view → account creation → first follow) are tracked and visible on an internal dashboard.
- NFR-O3: Ingest job status, latency, and failure history are visible on an internal dashboard with alerting.
- NFR-O4: Application errors (frontend and backend) are captured to a centralized error tracking system.
- NFR-O5: Logs and metrics retain ≥ 30 days of history for incident investigation.

**Integration**

- NFR-I1: Authentication integrates with Google OAuth at MVP; additional providers (Apple, Email) may be added in Growth.
- NFR-I2: Data ingest integrates with UFCStats at MVP behind a source abstraction that allows additional sources to be added without changes to downstream consumers.
- NFR-I3: Payment integration (Growth) uses a PCI-DSS compliant processor; webhook handling is idempotent.
- NFR-I4: Email delivery (Growth, for digests) uses a transactional email provider with bounce/complaint handling.

**Total: 41 NFRs** across 8 categories.

### Additional Requirements

Technical and architectural requirements extracted from the Architecture document that impact epic/story creation. These are not numbered FRs/NFRs but are binding implementation constraints.

**Starter Template (already executed)**

- AR1: The project uses Next.js 16.2.6 (App Router) + Tailwind v4 + shadcn/ui as the frontend foundation. The starter scaffold was already executed via `create-next-app@latest`. Epic 1 Story 1 should not re-scaffold but should *configure additional tooling* on top of the existing scaffold.

**Multi-Service Architecture**

- AR2: Web layer is Next.js with React Server Components by default; client components only on interactive islands (comparison, custom-viz, prediction filters).
- AR3: Backend API in MVP uses Next.js Route Handlers + Server Actions only; a standalone API service is deferred to Growth.
- AR4: ML Prediction Service is a separate Python FastAPI process; web calls it over HTTP with a stable contract; web degrades gracefully when ML is unavailable (NFR-R3).
- AR5: Ingest Worker is a separate Python process using `httpx` + `selectolax` + Pydantic v2; runs on a GitHub Actions cron schedule for MVP.
- AR6: Database, Auth, and Storage are provided by Supabase (managed Postgres + OAuth + S3-compatible storage); Drizzle ORM provides type-safe queries from the web layer.

**Data Architecture**

- AR7: Schema is league-agnostic from day one — every fighter/fight/event/weight-class row carries a `league_id`; URLs follow `/{league}/fighter/{slug}` patterns.
- AR8: Every fact table has a `data_source` column tagging origin (`ufcstats`, `cv-derived`, etc.) for provenance per FR10.
- AR9: An `audit_log` table records ingest runs and admin actions per FR7. Columns: `(id, timestamp, actor_id, actor_role, action, target_table, target_id, payload_jsonb, request_id)`.
- AR10: Raw scraped HTML is archived to Supabase Storage under `raw-scrapes/{source}/{date}/{url-hash}.html` with 90-day retention (indefinite for events).
- AR11: All upserts use natural composite keys with `INSERT ... ON CONFLICT DO UPDATE` to make corrections propagate idempotently.

**Cache & Revalidation**

- AR12: Page caching uses Vercel edge CDN + Next.js ISR; cache invalidation is selective, keyed off ingest events.
- AR13: A `/api/revalidate` Route Handler accepts signed HMAC tokens (60-second TTL) and calls `revalidatePath` / `revalidateTag` per affected URL group. The ingest worker, ML service, and admin dashboard all call it.

**API Patterns**

- AR14: All API responses follow RFC 7807 (Problem Details) for errors. Success responses are unwrapped (no `{ data: ... }` envelope).
- AR15: JSON field naming over the wire is `camelCase`; database stays `snake_case`; translation happens at the I/O layer (Pydantic `alias_generator=to_camel`).
- AR16: All cross-service calls carry an `x-request-id` (UUID v7) header for distributed tracing.
- AR17: Service URLs versioned (`/v1/predict` etc.) from launch.
- AR18: Mutations accept an `idempotency-key` header (24h validity); writes are idempotent.

**Security & Compliance Implementation**

- AR19: Postgres Row-Level Security (RLS) policies protect all user-domain tables (`users`, `follows`, `saved_views`).
- AR20: Admin gating via Next.js middleware checking a JWT `role` claim plus parallel Supabase RLS policies on admin tables (defense in depth per NFR-S5).
- AR21: Privacy compliance surfaces required per NFR-PR1: `app/account/data-export/` (user data export), `app/account/delete/` (user-initiated deletion + 30-day anonymization), `app/components/CookieConsent.tsx` (granular essential/analytics/marketing toggles).
- AR22: Premium tier (Growth) uses a PCI-DSS compliant processor (e.g., Stripe); webhook handling stores a `stripe_event_id` UNIQUE constraint for idempotency.

**Observability Implementation**

- AR23: Real User Monitoring via Vercel Analytics + Speed Insights; error tracking via Sentry across web, ingest, and ML service.
- AR24: Structured JSON logs with required fields (`timestamp`, `level`, `message`, `service`, `request_id`); 30-day retention per NFR-O5.
- AR25: Alerts on ingest failure route through Sentry → Slack integration.

**Performance Implementation**

- AR26: First-load JS budget for SEO pages < 150KB gzipped enforced in CI by `@next/bundle-analyzer`.
- AR27: Lighthouse CI gates PRs against CWV "Good" thresholds; performance regressions block deployment.

**Negative Space (architectural anti-decisions)**

- AR28: No gambling/sportsbook SDKs, no odds APIs, no affiliate-link integrations anywhere in the dependency graph. Verified via dependency audit.
- AR29: No real-time / live in-fight features in MVP (no WebSockets, no SSE). 24-hour data freshness is acceptable.

**Project Structure**

- AR30: Monorepo layout: `app/` (Next.js), `packages/ingest/` (Python ingest), `packages/ml-service/` (Python FastAPI), `supabase/migrations/`, `tests/e2e/`.
- AR31: Component layering: `app/components/ui/` (shadcn/ui themed) → `app/components/atomic/` (BrawlIQ atoms) → `app/components/composite/` (compositions) → `app/components/templates/` (page-level).

### UX Design Requirements

Actionable UX design requirements extracted from the UX Design Specification. Each UX-DR is specific enough to generate a story with testable acceptance criteria.

**Design Tokens & Visual Foundation**

- UX-DR1: Implement brand color tokens in Tailwind theme: `--brand-gold (#C8962E)`, `--brand-gold-soft (#D9AD4F)`, `--brand-gold-deep (#A07820)`, `--brand-ink (#0F0D0A)`, `--paper (#F7F2E6)`.
- UX-DR2: Implement dark mode surface tokens: `--bg (#0B0A08)`, `--surface (#15130F)`, `--surface-2 (#1F1C16)`, `--text (#F4F1EA)`, `--text-muted (#A8A29B)`, `--border (#2A2620)`.
- UX-DR3: Implement light mode surface tokens (offered, not default): `--bg (#FAF6EC)`, `--surface (#FFFFFF)`, `--text (#0F0D0A)`, `--text-muted (#5A554D)`.
- UX-DR4: Implement prediction-palette tokens — `--prediction-favored` (brand-gold), `--prediction-other` (warm neutral grey), `--prediction-confidence` (gold-soft @ 30% opacity), `--prediction-uncertain` (warm slate). No red/green ever.
- UX-DR5: Implement functional color tokens: `--success` (muted forest `#4C7A4C`), `--warning` (brand-gold-deep), `--danger` (desaturated rust `#A04A2E`), `--info` (slate `#4A6178`).
- UX-DR6: Configure typography stack — Newsreader (serif display, via Google Fonts), Geist (sans body, already in Next.js scaffold), Geist Mono (tabular numerics).
- UX-DR7: Implement modular type scale (1.25 ratio): `text-display` (56/72), `text-h1` (40/56), `text-h2` (28/36), `text-h3` (22/28), `text-body-lg` (18/28), `text-body` (16/24), `text-body-sm` (14/20), `text-stat` (14/18 tabular), `text-stat-hero` (32/36 tabular), `text-mono` (14/20 mono).
- UX-DR8: Apply 4px-base Tailwind spacing scale; cap content width at 1280px on desktop; reading-line widths cap at ~70ch on prose blocks.
- UX-DR9: Implement `next-themes` for dark/light mode switching; dark is default.

**Atomic Components (MVP)**

- UX-DR10: Build `PredictionBar` — horizontal probability bar with confidence-range overlay; states: Default, Confidence-low, No-confident-pick (delegates to `NoConfidentPick`), Result-revealed; variants: large, inline, result; ARIA-labeled non-color-dependent.
- UX-DR11: Build `PredictionWhy` — italic serif (Newsreader), 16-17px, 2px brand-gold left border; ≤12 words content guideline; states: Default, Loading, Absent.
- UX-DR12: Build `CalibrationLine` — monospace, 10-11px, muted; format `Calibration: {pct}% on {subset} · n={count}`; states: Default, Low-data, Absent.
- UX-DR13: Build `StatGrid` — paired two-column dense stat grid; favored side per row highlighted in brand-gold; tap-row expands situational drawer; renders as `<table>` with `<th>` headers.
- UX-DR14: Build `StatRow` — single-stat side-by-side row; three columns (left val, centered label, right val); favored side gold weight-600; variants: compact, comfortable.
- UX-DR15: Build `FollowButton` — star icon toggle; states: Unfollowed, Followed, Toggling (optimistic), Error; inline undo for ~5s; `aria-pressed`.
- UX-DR16: Build `FighterAvatar` — circular crop, 40-56px; brand border on hover.
- UX-DR17: Build `ProbabilityBadge` — small inline probability indicator; variants: large, inline, mini.
- UX-DR18: Build `NoConfidentPick` — first-class UI state replacing PredictionBar; same vertical real estate; body serif "BrawlIQ doesn't have a confident pick on this one"; mono sub-line.
- UX-DR19: Build `ShareableLinkCopy` — share button generating canonical URL, copying to clipboard, surfacing Toast confirmation.

**Composite Components (MVP)**

- UX-DR20: Build `FighterCard` — Avatar + name + record + key stat; variants: list-row, grid-card, mini (search suggestion).
- UX-DR21: Build `FightCard` — two FighterAvatars + names + inline PredictionBar + one-line PredictionWhy; variants: event-list, home-feed, card-walkthrough.
- UX-DR22: Build `EventCard` — event name (serif h3), date/venue (mono kicker), main-event line, card-size indicator; states: Upcoming, This-week, Past.
- UX-DR23: Build `FightHero` — kicker → fight title (serif h1) → meta → PredictionBar → PredictionWhy → CalibrationLine; variants: fight-page, event-card-row.
- UX-DR24: Build `ComparisonView` template — two FighterAvatars + names + inline PredictionBar + StatGrid (paired) + SituationalSplits toggle row; variants: shared-link (read-only), interactive.
- UX-DR25: Build `PerRoundTimeline` — horizontal stacked bar per round; color-encoded in gold + neutral tones (never red/green); states: Default, Comparison, Empty.
- UX-DR26: Build `SituationalSplits` — ToggleGroup of filter chips (stance, weight class, era) + StatRow/StatGrid result panel; states: Default, Filtered, Empty, Loading.
- UX-DR27: Build `AdminJobStatus` — ingest job status component for admin dashboard; states: Healthy, Failing, Running, Stale; actions: Re-run, Inspect, Purge cache; admin-only with role gating.

**Composite Components (Growth)**

- UX-DR28: Build `CustomVizCanvas` (Growth) — user-built visualization surface; filter strip + chart canvas (Visx) + save/load/share affordances; contextual entry via "Save this view" in normal comparison, not top-level menu.
- UX-DR29: Build `AskBrawlIQ` (Growth) — contextual natural-language query input; editorial placeholder; grounded answer with provenance pills; states: Idle, Querying, Answered, Refused. Embedded contextually in data views, never as global chatbot.
- UX-DR30: Build `NarrativeExplainer` (Growth) — generated narrative panel ~80-160 words; inline provenance pills; mono disclaimer "Generated from BrawlIQ data"; states: Default, Loading, Refused, User-flagged.

**Page Templates**

- UX-DR31: Build `FighterPageTemplate` — composes FightHero (fighter-mode) + StatGrid + PerRoundTimeline + SituationalSplits + recent fights list.
- UX-DR32: Build `FightPageTemplate` — composes FightHero + StatGrid + PerRoundTimeline + comparison link + "next on the card" navigation.
- UX-DR33: Build `EventPageTemplate` — event header + full card list of FightCards top-to-bottom + per-fight prediction inline.
- UX-DR34: Build `ComparisonViewTemplate` — uses ComparisonView component with shared/interactive variants.
- UX-DR35: Build `HomeViewTemplate` (authenticated) — three sections: followed fighters' upcoming bouts, recent results for followed fighters, this week's events.

**Navigation Components**

- UX-DR36: Build `TopNav` — wordmark left, search center/collapsed, auth state right; consistent across all viewports.
- UX-DR37: Build `BottomTabBar` (mobile only) — four icons (Home, Explore, Follows, Account); active tab gets gold underline; tap targets ≥44px.
- UX-DR38: Build `SearchCommandMenu` — cmdk-based global search; `/` keyboard shortcut on desktop; grouped suggestions (Fighters, Fights, Events); diacritics normalized; recent searches for authenticated users.

**Other UX Surfaces**

- UX-DR39: Build `ThemeProvider` — wraps `next-themes`; respects system preference, exposes manual override.
- UX-DR40: Build `CookieConsent` — granular essential/analytics/marketing toggles; respected by analytics initialization; per NFR-PR4 and AR21.

**Design System Behaviors**

- UX-DR41: Implement button hierarchy — Primary (filled brand-gold), Secondary (outline gold), Tertiary (text-only with underline-on-hover), Destructive (outline rust); never solid red. Every tier has Default/Hover/Active/Focused/Disabled/Loading.
- UX-DR42: Implement feedback patterns — Toast for non-blocking confirmations (Sonner); inline state changes with 5s undo; error banners use rust-toned danger color; AlertDialog only for destructive confirms.
- UX-DR43: Implement form patterns — label above input, validation on blur then live, RFC-7807-shaped errors below field, OAuth via Google as single sign-in path in MVP.
- UX-DR44: Implement modal/overlay patterns — Dialog (destructive only), Sheet (mobile drawers), Popover (inline context), HoverCard (desktop hover), Toast (confirmations), Drawer (mobile filters); all dismissible via close + ESC + backdrop click.
- UX-DR45: Implement empty/loading states — skeletons matching final layout for content surfaces; spinners only on action buttons; warm copy for empty states (no apologetic or overly cheerful language).
- UX-DR46: Implement WCAG 2.1 AA compliance — `axe-core` in CI; manual VoiceOver + keyboard checks before production; 4.5:1 contrast minimum; semantic HTML for stat tables; screen-reader text-equivalent summaries on charts; `prefers-reduced-motion` respected; 2px gold focus rings on all focusable elements.
- UX-DR47: Implement responsive design — mobile-first (360px canonical); Tailwind breakpoints (sm/md/lg/xl/2xl); comparison view becomes side-by-side at `md`; tap targets ≥44px at all sizes.

**User Journey Mechanics**

- UX-DR48: Implement Journey 1 (Marcus, fight-week fan, primary happy path) — SEO-landing → fight page → prediction visible <1s mobile → optional drill-down → one-tap follow → return next fight week to populated home view.
- UX-DR49: Implement Journey 2 (Sara, returning fan, Growth-tier custom analytics) — persistent account state → calibration disclosure → custom-viz builder discovery via "Save this view" in comparison.
- UX-DR50: Implement Journey 3 (Devon, active fighter, secondary) — searchable fighter directory → comparison view → public shareable URL (no account needed to view).
- UX-DR51: Implement Journey 4 (Jake, methodical bettor, secondary) — event page → card walkthrough with "next on the card" affordance → post-fight retro view with predictions vs actuals.
- UX-DR52: Implement Journey 5 (Priya, data ops engineer, internal) — Slack alert → admin dashboard → ingest inspection → manual re-run → selective cache purge → audit log entry.

**Design Direction (locked)**

- UX-DR53: Apply Direction 01 (Editorial Restraint) as the base visual treatment + Direction 02's compact stat-grid pattern for below-the-hero data regions. No mode-switching; one cohesive language.
- UX-DR54: Visual identity preserves existing BrawlIQ logo (`public/assets/brawlIQlogoMar2022v3.png`); refreshes everything else within the Direction 01 + 02 language.

### FR Coverage Map

| FR | Epic | Notes |
|---|---|---|
| FR1 (UFCStats ingest schedule) | Epic 1 | Ingest worker MVP |
| FR2 (24h freshness) | Epic 1 | Daily cron meets it |
| FR3 (ingest observable) | Epic 6 | Schema created in Epic 1; admin dashboard surface in Epic 6 |
| FR4 (failure alerts) | Epic 6 | Sentry → Slack wired in Epic 6 |
| FR5 (manual re-run) | Epic 6 | Admin UI + worker CLI exposed via dashboard |
| FR6 (selective cache purge) | Epic 6 | Admin UI calling `/api/revalidate` |
| FR7 (audit log) | Epic 1 (table) + Epic 6 (viewer) | Split — schema in Epic 1, UI in Epic 6 |
| FR8 (additional ingest sources) | Epic G1 | Growth |
| FR9 (CV ingest) | Epic V1 | Vision |
| FR10 (CV provenance tagging) | Epic V1 | Vision |
| FR11 (fighter search) | Epic 1 (basic) + Epic 2 (expanded to include events/fights) | Incremental scope |
| FR12 (fighter browse by attribute) | Epic 1 | Basic directory in Epic 1 |
| FR13 (event browse) | Epic 2 | Event directory |
| FR14 (canonical URLs) | Epic 1 | URL structure established |
| FR15 (SSR/indexable) | Epic 1 | RSC by default |
| FR16 (sitemap) | Epic 1 | `app/sitemap.ts` |
| FR17 (fighter profile) | Epic 1 | Fighter page |
| FR18 (per-round + situational) | Epic 1 (basic) + Epic 3 (full situational) | Incremental depth |
| FR19 (comparison) | Epic 3 | Comparison view |
| FR20 (event page) | Epic 2 | Event page with card list |
| FR21 (fight page) | Epic 2 (matchup) + Epic 4 (prediction) | Page exists in 2; predictions in 4 |
| FR22 (ML prediction on fight pages) | Epic 4 | |
| FR23 (confidence + calibration) | Epic 4 | |
| FR24 ("why" explanation) | Epic 4 | |
| FR25 (no confident pick state) | Epic 4 | |
| FR26 (predictions vs actuals) | Epic 4 | Result-revealed marker |
| FR27 (no gambling, structural) | Epic 1 | Enforced via dependency audit + design tokens; revisited each epic |
| FR28 (Google OAuth account creation) | Epic 5 | |
| FR29 (sign in/out across sessions) | Epic 5 | |
| FR30 (follow fighters) | Epic 5 | |
| FR31 (follow fights/events) | Epic 5 | |
| FR32 (personalized home view) | Epic 5 | |
| FR33 (fight-week digest) | Epic G6 | Growth |
| FR34 (premium subscription) | Epic G5 | Growth |
| FR35 (premium gated content) | Epic G5 | Growth |
| FR36 (public shareable comparison URLs) | Epic 3 | Route IS the share URL |
| FR37 (shareable saved views) | Epic G3 | Growth |
| FR38 (public API) | Epic V3 | Vision |
| FR39 (custom analytics builder) | Epic G3 | Growth |
| FR40 (save/load custom views) | Epic G3 | Growth |
| FR41 (NL queries) | Epic G4 | Growth |
| FR42 (narrative explainer) | Epic G4 | Growth |
| FR43 (Elo ranking page) | Epic 7 | Growth, pulled forward |
| FR44 (Elo on fighter + fight pages) | Epic 7 | Growth, pulled forward |

All 44 FRs mapped. Four are split across epics (FR7, FR11, FR18, FR21) — schema/structure lands earlier; full feature lands later.

## Epic List

### MVP Epics

#### Epic 1: Live Fighter Pages with Real Data

A visitor lands on a fighter's page from Google and sees record, key statistics, and basic per-round splits — server-rendered, in the BrawlIQ brand palette, populated from live UFCStats data. The first end-to-end vertical slice: ingest → DB → SSR → CDN → user. Establishes foundational tooling and the brand visual system as a side-effect of shipping real user-visible value.

**FRs covered:** FR1, FR2, FR7 (table created), FR11 (basic fighter search), FR12 (basic fighter browse), FR14, FR15, FR16, FR17, FR18 (basic per-round only), FR27 (structural — no-gambling dependency audit).

#### Epic 2: Event & Fight Pages

Fans can browse upcoming and past events, see full fight cards top-to-bottom, and click into individual fight pages to see matchup detail. Builds on Epic 1's data layer and design system; expands canonical URL coverage and SEO surface area to events + fights. No predictions yet — those land in Epic 4.

**FRs covered:** FR13, FR20, FR21 (matchup view; prediction surface stubbed until Epic 4), FR11 (search expanded to include events/fights).

#### Epic 3: Fighter Comparison

A fan can put any two fighters side-by-side, apply situational filters (stance, era, weight class), and share the resulting view via a public URL viewable without an account. The flagship data-tool experience.

**FRs covered:** FR18 (full situational splits), FR19, FR36.

#### Epic 4: ML Predictions & Trust Layer

The hero surface goes live. Every upcoming-fight page and comparison view shows BrawlIQ's ML prediction with confidence interval, model calibration history, a one-line "why," and an explicit "no confident pick" state when the model isn't confident. Predictions are written by a separate Python FastAPI service and read from cached DB values; site degrades gracefully when ML is unavailable.

**FRs covered:** FR22, FR23, FR24, FR25, FR26.

#### Epic 5: User Accounts, Follows & Account Self-Service

Visitors create accounts via Google OAuth, follow fighters and fights, and return to a personalized home view that surfaces their followed fighters' upcoming bouts and recent results. Includes the user-facing privacy surfaces required pre-launch (data export, account deletion, cookie consent) and the supporting legal pages.

**FRs covered:** FR28, FR29, FR30, FR31, FR32.
**NFRs implemented:** NFR-PR1, NFR-PR3, NFR-PR4, NFR-PR5.

#### Epic 6: Admin Operations & Audit Log

Internal admin dashboard for ingest job status, manual re-run of failed scrapes, selective cache/CDN purge, and the audit log viewer. Closes Journey 5 (Priya the data ops engineer). Internal users only; RBAC-gated.

**FRs covered:** FR3, FR4, FR5, FR6, FR7 (audit log viewer surface complete).

#### Epic 7: Fighter Elo Ratings & Rankings (Growth, pulled forward)

Every fighter gets an Elo rating computed chronologically from completed fights. Fans can browse a ranking by league and weight class, see a fighter's current rating, rank and rating history on their profile, and see each fighter's pre-fight rating on fight pages. Ratings are computed by the Python ingest worker after each successful ingest and stored in new tables; the web layer only reads them. Optionally (Story 7.4) the pre-fight Elo difference becomes an ML feature, subject to the existing launch gate.

**FRs covered:** FR43, FR44. **Constraints honored:** FR27 (ratings are rankings, never odds).

### Growth Epics (post-MVP)

#### Epic G1: Additional Ingest Sources

Adds Bellator, PFL, ONE, and Tapology-supplement ingest sources behind the same abstraction Epic 1 established.

**FRs covered:** FR8.

#### Epic G2: Advanced Analytics & Situational Splits

Deeper analytics views beyond MVP basics — cohort comparisons, time-series trends, era splits, multi-dimensional filtering.

**FRs covered:** none new; expands FR18 capability.

#### Epic G3: Custom Visualization Builder

Authenticated users build, name, save, and revisit custom analytics views; can share them via public read-only URLs.

**FRs covered:** FR37, FR39, FR40.

#### Epic G4: AI-Native Exploration

Contextual natural-language queries with grounded answers + narrative matchup explanations with provenance pills.

**FRs covered:** FR41, FR42.

#### Epic G5: Premium Tier

Stripe-backed paid subscription gating deeper data and advanced analytics.

**FRs covered:** FR34, FR35. **NFRs implemented:** NFR-S8, NFR-I3.

#### Epic G6: Personalization & Digests

Fight-week email digests, recommended fights based on follows, enhanced home-view personalization.

**FRs covered:** FR33. **NFRs implemented:** NFR-I4.

#### Epic G7: Live In-Fight Data

Real-time fight-night updates during ongoing cards (WebSocket/SSE). Architecturally non-trivial; pushed to Growth.

**FRs covered:** none new; expands FR2 freshness.

### Vision Epics (longer-term)

#### Epic V1: Computer-Vision Video Ingest Pipeline

Extracts fight statistics from raw video footage; writes to the canonical DB tagged with `data_source = 'cv-derived'`.

**FRs covered:** FR9, FR10.

#### Epic V2: League Expansion via CV

Coverage of regional, amateur, and emerging promotions enabled by the CV pipeline.

**FRs covered:** none new; expands ingest reach.

#### Epic V3: Public API

Documented REST API for third-party developers and partners.

**FRs covered:** FR38.

## Epic 1: Live Fighter Pages with Real Data

A visitor lands on a fighter's page from Google and sees record, key statistics, and basic per-round splits — server-rendered, in the BrawlIQ brand palette, populated from live UFCStats data.

### Story 1.1: Configure Project Tooling on Existing Scaffold

As a **developer**,
I want **lint, format, type-check, and pre-commit hooks configured on top of the existing Next.js scaffold**,
So that **every commit meets the project's code quality standards before review**.

**Acceptance Criteria:**

**Given** the existing Next.js + Tailwind v4 scaffold
**When** I run `pnpm install` (or yarn equivalent) and `pnpm prepare`
**Then** ESLint with TypeScript-strict rules is configured
**And** Prettier (or Biome) is configured for formatting
**And** lefthook pre-commit hooks run lint + format on staged files
**And** GitHub Actions CI runs lint + typecheck + Vitest on every PR and blocks merge on failure
**And** the project includes a CONTRIBUTING.md pointing at `_bmad-output/planning-artifacts/architecture/implementation-patterns-consistency-rules.md` as the conventions source

### Story 1.2: Establish Brand Theme Tokens

As a **developer building any UI surface**,
I want **the BrawlIQ brand palette and typography committed as Tailwind theme tokens**,
So that **every component automatically inherits the brand without per-component color literals**.

**Acceptance Criteria:**

**Given** `tailwind.config.ts` exists in the repo
**When** I add color, typography, and spacing tokens per UX-DR1 through UX-DR9
**Then** Tailwind classes like `bg-brand-gold`, `text-text-muted`, `font-display` resolve to the documented values
**And** dark mode is the default; light mode is switchable via `next-themes`
**And** prediction palette tokens (`prediction-favored`, `prediction-other`, `prediction-confidence`) are defined and contain no red or green
**And** Newsreader + Geist + Geist Mono are loaded via `next/font` with proper font-display strategies
**And** a `/styleguide` development-only route renders the type scale and palette swatches for visual verification

### Story 1.3: Set Up Supabase Project and Database Connection

As a **developer**,
I want **a Supabase project provisioned and connected to the web app via Drizzle ORM**,
So that **the application can read from and write to a real Postgres database with type-safe queries**.

**Acceptance Criteria:**

**Given** a Supabase project exists with appropriate region + tier
**When** I add `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, and `DATABASE_URL` to environment variables (Vercel + `.env.local`)
**Then** the Drizzle client at `app/lib/db/client.ts` connects to Postgres successfully
**And** `drizzle.config.ts` is configured for migration generation
**And** the `.env.example` file documents every required variable without containing real values
**And** the service-role key is never imported into a client component (verified via static analysis or convention)

### Story 1.4: Create Initial Database Schema

As a **developer**,
I want **the canonical tables required for fighter and fight data committed as a Drizzle schema with a first migration applied to Supabase**,
So that **subsequent stories can read and write fighter, event, and fight data through type-safe queries**.

**Acceptance Criteria:**

**Given** the Supabase connection works (Story 1.3)
**When** I author the Drizzle schema in `app/lib/db/schema.ts` containing `leagues`, `fighters`, `events`, `fights`, `rounds`, `ingest_runs`, and `audit_log` tables
**Then** every fact table carries `league_id` (FK to `leagues`) and a `data_source` text column (per AR7, AR8)
**And** every table has `id` (UUID v7 if supported, else v4), `created_at`, and `updated_at` columns
**And** natural composite keys are documented and unique-indexed (per AR11)
**And** `drizzle-kit generate` produces a migration; `drizzle-kit migrate` applies it cleanly to Supabase
**And** the `leagues` table is seeded with a single row for `UFC` via `supabase/seed.sql`

### Story 1.5: Build Foundational Stat-Display Components

As a **fan looking at a fighter's page**,
I want **fighter portraits, stat rows, and dense stat grids rendered in the brand palette**,
So that **statistics are scannable and readable on mobile**.

**Acceptance Criteria:**

**Given** the brand tokens exist (Story 1.2)
**When** I view the development storybook (or `/styleguide`)
**Then** `FighterAvatar` renders a circular crop with hover-state brand border (UX-DR16)
**And** `StatRow` renders a three-column row with the favored side in gold weight-600 (UX-DR14)
**And** `StatGrid` renders a paired two-column grid using a real `<table>` element with `<th>` headers (UX-DR13, NFR-A2)
**And** `FighterCard` composes the above into a list-row and grid-card variant (UX-DR20)
**And** every component has Default / Hover / Loading-skeleton states and passes axe-core a11y checks

### Story 1.6: Build Python Ingest Worker Foundation

As a **data operations engineer**,
I want **a Python ingest worker package scaffolded with HTTP fetching, raw HTML archival, and a pluggable source abstraction**,
So that **a UFCStats implementation can be plugged in without rewriting the worker plumbing**.

**Acceptance Criteria:**

**Given** the monorepo workspace layout (per AR30)
**When** I scaffold `packages/ingest/` with `pyproject.toml`, Dockerfile, and the directory structure from the Architecture project-structure section
**Then** the worker uses `httpx` for HTTP fetching with rate limiting (1–2 req/sec) and a custom `User-Agent`
**And** an `IngestSource` abstract base class defines the contract for adding sources
**And** raw HTML fetched is archived to Supabase Storage at `raw-scrapes/{source}/{date}/{url-hash}.html` (per AR10)
**And** `supabase-py` is configured for database writes
**And** structured JSON logs with `request_id` are emitted per AR24
**And** Sentry SDK is wired with `BRAWLIQ_ENV` environment-tagging

### Story 1.7: Implement UFCStats Ingest Source

As a **data operations engineer**,
I want **the UFCStats source class implemented end-to-end (events, fighters, fights, rounds)**,
So that **a single ingest run populates the canonical tables with real UFC data**.

**Acceptance Criteria:**

**Given** the ingest worker foundation (Story 1.6) and the canonical schema (Story 1.4)
**When** I run `python -m ingest.run --source ufcstats --since 2024-01-01`
**Then** events, fighters, fights, and per-round stats from UFCStats are upserted via `ON CONFLICT DO UPDATE` keyed by natural composite keys (AR11)
**And** every row written carries `data_source = 'ufcstats'`
**And** Pydantic v2 models validate parsed records at the source/DB boundary; malformed parses are logged and skipped without crashing the whole run
**And** an `ingest_runs` row records the source, started_at, finished_at, status, records_processed, and any error trace
**And** the parser handles UFCStats's actual HTML structure for events, fighters, and fight rows (verified against archived fixtures in `packages/ingest/tests/fixtures/`)

### Story 1.8: Schedule Daily Ingest and Wire Observability

As a **data operations engineer**,
I want **the ingest worker running daily on a schedule with alerts on failure**,
So that **new fight results land in the database within 24 hours (FR2) without manual intervention**.

**Acceptance Criteria:**

**Given** the UFCStats ingest implementation (Story 1.7)
**When** I commit `.github/workflows/cron-ingest-daily.yml`
**Then** the workflow runs on a daily cron schedule (e.g., 09:00 UTC)
**And** each run executes `python -m ingest.run --since-days 7` covering the last 7 days plus 30 days forward
**And** Sentry captures any exception with the request_id and source context
**And** Sentry's Slack integration posts a failure alert to a configured channel
**And** the `ingest_runs` table records each run; the latest successful timestamp is queryable for the upcoming admin dashboard
**And** the workflow has access to the Supabase service-role key via GitHub Actions secrets

### Story 1.9: Wire /api/revalidate with HMAC Verification

As a **system**,
I want **a signed cache-invalidation endpoint that the ingest worker and admin dashboard can call after data writes**,
So that **CDN-cached fighter, event, and fight pages reflect new data within seconds of the underlying DB change**.

**Acceptance Criteria:**

**Given** the canonical schema and ingest worker exist (Stories 1.4, 1.7)
**When** the ingest worker finishes a run and calls `POST /api/revalidate` with a JSON body listing affected paths and tags, plus an HMAC `Authorization: Bearer <token>` header
**Then** the Route Handler at `app/api/revalidate/route.ts` verifies the HMAC against a shared secret (`REVALIDATE_SECRET`) with a 60-second timestamp window
**And** valid requests invoke `revalidatePath` for each path and `revalidateTag` for each tag
**And** invalid HMACs receive a `401` with an RFC 7807 problem document (AR14)
**And** the endpoint accepts an `idempotency-key` header and dedupes calls within a 24h window (AR18)
**And** the ingest worker's `revalidate.py` module uses this endpoint after every successful UPSERT batch

### Story 1.10: Build Fighter Page Route and Template

As a **fan arriving from a Google search for a fighter**,
I want **the fighter's profile page to render server-side with their record, key stats, and basic per-round splits**,
So that **I can read about the fighter without any client-side loading delay**.

**Acceptance Criteria:**

**Given** the canonical schema is populated by ingest (Story 1.7) and the atomic components exist (Story 1.5)
**When** I navigate to `/[league]/fighter/[slug]` (e.g., `/ufc/fighter/ilia-topuria`)
**Then** the page is a React Server Component fetching directly via Drizzle (no client-side fetch)
**And** the FighterPageTemplate composes FighterAvatar + StatGrid + a basic round-by-round StatRow list (UX-DR31)
**And** the page renders with `<1s` LCP on a Pixel 7 emulation under fast-3G (NFR-P1)
**And** structured `Person` / `Athlete` JSON-LD is emitted in the HTML head
**And** `generateMetadata` produces a unique `<title>` and `<meta name="description">` from the fighter's data
**And** Open Graph + Twitter Card meta tags include the fighter's name, record, and a portrait URL
**And** the URL is canonical (no duplicates between trailing-slash variants)

### Story 1.11: Build Fighter Directory and Browse Filtering

As a **fan browsing the site**,
I want **a fighter directory at `/[league]/fighter` filterable by weight class, gender, and status**,
So that **I can find fighters even when I don't know their exact name**.

**Acceptance Criteria:**

**Given** fighters exist in the database (Story 1.7)
**When** I navigate to `/[league]/fighter` (e.g., `/ufc/fighter`)
**Then** the page lists fighters in a FighterCard grid (UX-DR20 grid-card variant)
**And** filter chips along the top allow filtering by weight class, gender, and active/retired status (FR12)
**And** filters are encoded in URL search params (e.g., `?weightClass=145&gender=m&status=active`) for shareability
**And** pagination uses cursor-based controls (`nextCursor` per AR-style)
**And** the page passes axe-core with no AA violations

### Story 1.12: Build SearchCommandMenu for Fighters

As a **fan on any page**,
I want **a global search affordance that finds fighters by name with suggestions appearing instantly**,
So that **I can navigate directly to any fighter without browsing**.

**Acceptance Criteria:**

**Given** fighters exist in the database
**When** I tap the search icon in the TopNav (or press `/` on desktop)
**Then** a cmdk-based command menu opens (UX-DR38)
**And** typing a fighter name surfaces suggestions in `<100ms` p95
**And** suggestions are keyboard-navigable; Enter selects, Esc dismisses
**And** name matching normalizes diacritics (e.g., "khabib" matches "Khabib Nurmagomedov", "topuria" matches "Topuria")
**And** unauthenticated users see results; authenticated users additionally see "Recent searches" when the input is empty
**And** `GET /api/search/suggestions?q=<query>` returns at most 10 grouped suggestions in <50ms server-side

### Story 1.13: Build TopNav Component

As a **fan**,
I want **a top navigation bar with the BrawlIQ wordmark, a search trigger, and a sign-in placeholder visible on every page**,
So that **I can navigate, search, and (later) sign in from anywhere**.

**Acceptance Criteria:**

**Given** the brand tokens and search components exist
**When** I view any public page
**Then** the TopNav renders with the wordmark on the left linking to `/`
**And** the search affordance (icon + cmdk trigger) is in the center on desktop and collapsed in mobile
**And** the right side shows "Sign in" for unauthenticated visitors (full auth flow lands in Epic 5; this story stubs the button to a no-op or `/auth/signin` placeholder)
**And** the TopNav is keyboard-navigable with visible focus rings
**And** TopNav layout adapts at the `md` breakpoint without layout shift

### Story 1.14: Generate Sitemap and Robots.txt

As a **search engine crawler**,
I want **a sitemap listing every fighter URL and a permissive robots.txt**,
So that **BrawlIQ's fighter pages get discovered and indexed**.

**Acceptance Criteria:**

**Given** fighters exist in the database
**When** I request `/sitemap.xml`
**Then** the response lists every canonical fighter URL with `lastmod` and `changefreq` values reflecting `updated_at`
**And** `/robots.txt` allows all crawlers and points to the sitemap
**And** sitemap generation is dynamic (Next.js `app/sitemap.ts`) so newly ingested fighters appear within one revalidation cycle
**And** the sitemap is split into multiple files if it grows beyond 50,000 URLs (sitemap index pattern)

### Story 1.15: No-Gambling Dependency Audit + Lighthouse CI Gates + First Deployment

As a **product owner**,
I want **the no-gambling structural constraint enforced via dependency audit, Lighthouse CI gating CWV regressions, and the site deployed to Vercel**,
So that **the redesign is publicly accessible with quality gates from day one**.

**Acceptance Criteria:**

**Given** the project is wired to Vercel and GitHub Actions exists
**When** a PR adds any dependency whose name matches a sportsbook/odds/affiliate denylist (FR27, AR28)
**Then** the dependency-audit CI step fails the build with a clear message
**And** Lighthouse CI runs against a fixed set of representative pages (homepage, fighter page) and blocks merge if CWV falls below "Good" thresholds (NFR-P5)
**And** pushing to `main` triggers a Vercel production deploy
**And** pushing to any branch produces a Vercel preview deploy
**And** Sentry is configured to capture frontend errors with `BRAWLIQ_ENV` and `release` tags
**And** the production site at `brawliq.com` serves fighter pages from the real DB (verified by visiting at least one fighter URL)

## Epic 2: Event & Fight Pages

Fans can browse upcoming and past events, see full fight cards top-to-bottom, and click into individual fight pages to see matchup detail.

### Story 2.1: Build EventCard and FightCard Components

As a **fan browsing events**,
I want **events and individual fights rendered as compact cards in the brand palette**,
So that **a card or event is scannable at a glance**.

**Acceptance Criteria:**

**Given** events and fights exist in the database (from Epic 1 ingest)
**When** I view the development styleguide
**Then** EventCard (UX-DR22) renders the event name (serif h3), date/venue (mono kicker), main-event line, and card-size indicator
**And** FightCard (UX-DR21, event-list variant) renders two FighterAvatars + names + a placeholder PredictionBar (Epic 4 fills it in) + a one-line "matchup" caption
**And** both components have Upcoming, This-week, and Past states with subtle visual differentiation
**And** every fighter name and event name in the cards is a tap-target linking to the appropriate canonical URL

### Story 2.2: Build Event Directory Route

As a **fan**,
I want **an `/[league]/event` directory listing upcoming and past events**,
So that **I can find any event without knowing its specific URL**.

**Acceptance Criteria:**

**Given** events exist in the database
**When** I navigate to `/[league]/event`
**Then** the page lists EventCards split into "Upcoming" and "Past" sections (FR13)
**And** "Upcoming" sorts ascending by date; "Past" sorts descending
**And** the list is paginated cursor-style with `nextCursor`
**And** the page is server-rendered with appropriate JSON-LD `ItemList` schema

### Story 2.3: Build Event Page

As a **fan researching an upcoming card**,
I want **an event page listing every fight on the card top-to-bottom**,
So that **I can quickly survey all the matchups in one place (Journey 4: Jake the bettor)**.

**Acceptance Criteria:**

**Given** an event with associated fights exists
**When** I navigate to `/[league]/event/[date-slug]` (e.g., `/ufc/event/2025-10-04-ufc-320`)
**Then** the page renders EventPageTemplate (UX-DR33) with the event header followed by FightCards top-to-bottom for every fight on the card (FR20)
**And** each FightCard is a link to that fight's page (FR21)
**And** the event page is server-rendered with `SportsEvent` JSON-LD schema
**And** Open Graph + Twitter Card meta include the event name and main-event matchup
**And** the URL is canonical with no trailing-slash duplicates

### Story 2.4: Build Fight Page (Matchup View)

As a **fan considering a single fight**,
I want **a fight page showing the matchup, fighter records, and key comparison points**,
So that **I have a focused view of just this fight**.

**Acceptance Criteria:**

**Given** a fight with two fighters and an event exists
**When** I navigate to `/[league]/fight/[event-slug]/[matchup-slug]`
**Then** the FightPageTemplate (UX-DR32) composes FightHero (UX-DR23, fight-page variant) + StatGrid (paired)
**And** the prediction surface inside FightHero is a placeholder reading "Prediction launches with the ML rollout" (true MVP gating; will be filled by Epic 4)
**And** structured `SportsEvent` + nested `Person` JSON-LD is emitted
**And** the page links back to the event page and to each fighter's profile
**And** the URL is canonical

### Story 2.5: Expand Search to Include Events and Fights

As a **fan searching from any page**,
I want **the global search to surface events and fights alongside fighters**,
So that **I can navigate to any entity by name**.

**Acceptance Criteria:**

**Given** the SearchCommandMenu from Story 1.12 exists
**When** I type a query that matches an event or fight as well as fighters
**Then** suggestions group by entity type with section headers: "Fighters", "Fights", "Events" (UX-DR38)
**And** `/api/search/suggestions` ranks fighters first, then fights, then events (configurable)
**And** the response still completes in `<100ms` p95
**And** the "View all results for '{query}'" item leads to a `SearchResults` page (basic implementation acceptable)

### Story 2.6: Extend Sitemap to Cover Events, Fights, and Weight Classes

As a **search engine crawler**,
I want **events, fights, and weight-class URLs included in the sitemap**,
So that **the full SEO surface is discoverable** (FR16 expanded).

**Acceptance Criteria:**

**Given** events, fights, and weight classes exist in the database
**When** I request `/sitemap.xml` (or the sitemap index)
**Then** every canonical event, fight, and weight-class URL is listed with appropriate `lastmod`
**And** the sitemap remains valid XML under the 50K-URL-per-file limit (uses sitemap index when needed)
**And** Google Search Console reports zero sitemap parsing errors when re-submitted

## Epic 3: Fighter Comparison

A fan can put any two fighters side-by-side, apply situational filters, and share the resulting view via a public URL viewable without an account.

### Story 3.1: Implement Situational Stat Queries in the Data Layer

As a **fan wanting to compare situational performance**,
I want **the database able to return stats filtered by stance, weight class, era, and round**,
So that **the UI can surface "Suarez's accuracy vs. southpaws" or similar slices** (Journey 2: Sara).

**Acceptance Criteria:**

**Given** the canonical schema is populated with per-round and per-opponent data
**When** I call typed Drizzle query functions in `app/lib/db/queries/fighters.ts` with situational filter params
**Then** queries return aggregated stats filtered by opponent stance (orthodox/southpaw/switch), weight class, era (start/end date range), and round number
**And** results include the underlying sample size (n) so the UI can warn on low-data conditions
**And** the queries are indexed appropriately to maintain `<200ms` server-side latency at the 100K-MAU data volume

### Story 3.2: Build PerRoundTimeline and SituationalSplits Components

As a **fan exploring a fighter or matchup**,
I want **per-round stat visualizations and a situational-filter toggle group**,
So that **I can see how performance varies by context** (UX-DR25, UX-DR26).

**Acceptance Criteria:**

**Given** situational queries are available (Story 3.1)
**When** I view the styleguide
**Then** `PerRoundTimeline` renders horizontal stacked bars per round; colors use gold + neutral tones (never red/green)
**And** SituationalSplits renders a ToggleGroup of filter chips above a result panel
**And** chips are keyboard-accessible (`role="radiogroup"` semantics)
**And** active filters render with gold accents; inactive are muted
**And** filter changes update the result panel optimistically with a 150ms loading skeleton if slow
**And** both components respect `prefers-reduced-motion` (NFR-A5)

### Story 3.3: Build ComparisonView Component and Template

As a **fan**,
I want **a side-by-side view of two fighters' stats**,
So that **I can see how they compare across striking, grappling, and situational dimensions** (FR19).

**Acceptance Criteria:**

**Given** the StatGrid, SituationalSplits, and PerRoundTimeline components exist
**When** I view the styleguide
**Then** the ComparisonView (UX-DR24) composes two FighterAvatars + names + a placeholder PredictionBar (Epic 4 fills it) + StatGrid (paired variant) + SituationalSplits + a doubled PerRoundTimeline
**And** the favored side per stat row is highlighted in gold weight-600 independently per row
**And** the component has `shared-link` (read-only) and `interactive` (editable filters) variants
**And** stat-row tooltips reveal additional context on tap

### Story 3.4: Build Compare Route with Public Shareable URLs

As a **fan comparing fighters**,
I want **a comparison URL I can navigate to or share**,
So that **I can show a coach, friend, or my own future self this exact comparison without requiring an account** (FR36, Journey 3: Devon).

**Acceptance Criteria:**

**Given** the ComparisonView component exists (Story 3.3)
**When** I navigate to `/compare/[league]/[fighterA]/[fighterB]` (e.g., `/compare/ufc/ilia-topuria/max-holloway`)
**Then** the page renders the ComparisonView in `interactive` variant
**And** the URL is publicly accessible without authentication (FR36)
**And** filter selections (stance, era, round) are encoded in URL search params for full link-shareability
**And** Open Graph + Twitter Card meta include both fighter names and their primary stat headline
**And** the page loads with `<500ms` p95 (NFR-P4 — predictions land in Epic 4; this NFR applies post-prediction-integration)

### Story 3.5: Build ShareableLinkCopy Component

As a **fan finding a useful comparison**,
I want **a one-tap action that copies the comparison URL with toast confirmation**,
So that **I can share what I'm looking at without manually copying the address bar**.

**Acceptance Criteria:**

**Given** the comparison page renders
**When** I tap the "Share" button (Secondary tier per UX-DR41)
**Then** the canonical comparison URL is copied to the clipboard via `navigator.clipboard.writeText`
**And** a Toast confirms "Comparison copied" using the brand `Toast` (UX-DR42)
**And** if clipboard access fails (e.g., older browser), a fallback shows the URL in a text field with manual select
**And** the button has Default, Loading, and Copied states matching the brand button hierarchy (UX-DR41)

### Story 3.6: Add Cross-Link Entry Points from Fighter Pages

As a **fan on a fighter's page**,
I want **a "Compare with…" affordance that lets me pick a second fighter**,
So that **I can enter the comparison flow without manually constructing the URL** (Journey 2 mechanics).

**Acceptance Criteria:**

**Given** the comparison route exists (Story 3.4) and the SearchCommandMenu can pick fighters (Story 1.12 / 2.5)
**When** I tap the "Compare with…" Primary button on any fighter page
**Then** a `Sheet` opens (mobile) or `Popover` (desktop) containing the cmdk-style fighter picker
**And** selecting a second fighter navigates to `/compare/[league]/[currentFighter]/[selectedFighter]`
**And** the picker excludes the current fighter from results
**And** the action is keyboard-accessible

### Story 3.7: Wire SituationalSplits to Real Data on Comparison Pages

As a **fan comparing fighters**,
I want **filter chips to actually reflect the underlying data**,
So that **the comparison view honors my selected context (stance, era, etc.) and shows real results**.

**Acceptance Criteria:**

**Given** situational queries exist (Story 3.1) and SituationalSplits is built (Story 3.2)
**When** I toggle a filter chip on the comparison page
**Then** the StatGrid and PerRoundTimeline below update with filtered data within 300ms
**And** the URL search params update to reflect the new filter selection (deep-linkable)
**And** if the resulting filtered cohort is too small (n<10), the UI shows "Limited data" with the actual sample size rather than misleading averages
**And** the "Reset filters" tertiary action restores the default unfiltered view

## Epic 4: ML Predictions & Trust Layer

The hero surface goes live. Every upcoming-fight page and comparison view shows BrawlIQ's ML prediction with confidence, calibration, "why," and a "no confident pick" state.

### Story 4.1: Scaffold Python FastAPI ML Service

As a **developer**,
I want **a Python FastAPI service scaffolded at `packages/ml-service/`**,
So that **the prediction model can be served via a stable HTTP contract independent of the web deployment**.

**Acceptance Criteria:**

**Given** the monorepo structure exists
**When** I scaffold `packages/ml-service/` with `pyproject.toml`, `Dockerfile`, FastAPI app, Pydantic v2 schemas, and Uvicorn entrypoint
**Then** `uv run uvicorn ml_service.api:app --reload` starts the service on `localhost:8000`
**And** `GET /health` returns `200 OK` with a status payload
**And** Sentry SDK is wired with the same env-tagging convention as ingest
**And** structured JSON logs with `request_id` are emitted (per AR24)
**And** OpenAPI docs are auto-generated at `/docs` via FastAPI

### Story 4.2: Create Predictions and Prediction-Outcomes Tables

As a **developer**,
I want **`predictions` and `prediction_outcomes` tables in the canonical schema**,
So that **the ML service can write predictions and the web can read them for display**.

**Acceptance Criteria:**

**Given** the Drizzle schema convention is established (Story 1.4)
**When** I generate a migration adding `predictions (fight_id FK, prob_fighter_a, confidence_band, model_version, generated_at, calibration_bucket)` and `prediction_outcomes (fight_id FK, actual_winner_id, completed_at)`
**Then** the migration applies cleanly via `drizzle-kit migrate`
**And** `predictions` has a UNIQUE constraint on `(fight_id, model_version)` to allow A/B model rollouts later
**And** the ML service can write rows via `supabase-py`; the web can read via Drizzle
**And** RLS allows public read of `predictions` (no PII) and admin-only write

### Story 4.3.a: Build Training Dataset Pipeline and Feature Engineering Module

As a **developer/model-team member**,
I want **a point-in-time-correct training dataset builder and a tested feature-engineering module**,
So that **subsequent stories (training, calibration, inference) consume a reproducible, leakage-free Parquet dataset and a stable feature contract**.

**Acceptance Criteria:**

**Given** the canonical DB is populated with at least 5,000 historical UFC fights with per-round stats (Epic 1 ingest)
**When** I run `python -m ml_service.training.build_dataset --start 2010-01-01 --end <last-completed-card>`
**Then** the script produces a Parquet dataset at `packages/ml-service/ml_service/data/training/<run-id>.parquet` with one row per historical fight (winner_id label + all engineered features)
**And** feature computation is point-in-time-correct — features for fight F use only data available *before* F's date (verified by a unit test that asserts no future-dated rows appear in any feature window)
**And** the dataset excludes fights where either fighter has fewer than 3 prior recorded bouts (insufficient signal)
**And** a sibling `manifest.json` records: date range, row count, feature schema, queries used, dropped-feature decisions, dataset content hash

**And** `packages/ml-service/ml_service/training/features.py` exposes a `build_features(fighter_id, as_of_date) -> dict[str, float]` function producing, at minimum:

  - **Record-based:** wins, losses, draws, no-contests, win-pct, career finish-rate, last-5 finish-rate
  - **Striking:** SLpM, SApM, striking accuracy %, striking defense %, each over windows (career / last 5 fights / last 10 minutes of fighting)
  - **Grappling:** takedowns-attempted-per-15, takedown accuracy %, takedown defense %, submission attempts per 15
  - **Physical:** age in days, height-cm, reach-cm, weight class (one-hot or ordinal)
  - **Stance:** orthodox / southpaw / switch (one-hot)
  - **Recent form:** last-fight result, days since last fight, current win-streak length
  - **Quality of opposition:** average opponent win-pct over last 3 fights
**And** the dataset row schema additionally includes **differential features**: every scalar above appears as `fighter_a_minus_fighter_b_<name>` (e.g., `slpm_diff`)
**And** features with >30% missingness across the training set are dropped with the decision logged in `manifest.json`
**And** unit tests cover: (1) leakage-prevention — `build_features(fid, t)` returns identical output whether the DB also contains fights after `t` or not, (2) feature schema stability — the keys returned by `build_features` are fixed and lint-checked
**And** the module is fully typed with mypy-strict passing

### Story 4.3.b: Train Prediction Model and Enforce Launch Gate

As a **developer/model-team member**,
I want **a training script producing a primary and baseline model with chronological evaluation that fails CI if the primary model doesn't beat the naive baseline by ≥5pp**,
So that **the launch gate from the PRD Innovation section is enforced in code, not just documented as policy**.

**Acceptance Criteria:**

**Given** a Parquet dataset produced by Story 4.3.a
**When** I run `python -m ml_service.training.train --dataset <run-id>`
**Then** the script performs a chronological train/test split (train on fights with date < 2024-01-01, test on date ≥ 2024-01-01 — no shuffled CV, mirrors real-world temporal prediction)
**And** the script trains two models:

  - **Baseline:** L2-regularized logistic regression on the engineered features
  - **Primary:** Gradient-boosted trees (XGBoost or LightGBM)
**And** both are evaluated against the **naive baseline** ("always pick the fighter with higher win-pct at fight time") on the test set
**And** the script writes a markdown report at `packages/ml-service/ml_service/training/reports/<run-id>.md` containing: accuracy, log-loss, Brier score, ROC-AUC, reliability diagram (10 probability bins), feature importance for the primary model, per-weight-class accuracy breakdown, per-gender accuracy breakdown
**And** the **launch gate is enforced**: if the primary model fails to beat the naive baseline by ≥5pp absolute accuracy on the test set, the script exits non-zero and the CI for this story fails (cannot merge without clearing the gate)
**And** the primary model artifact is serialized to `packages/ml-service/ml_service/models/artifacts/predictor-<run-id>.joblib` (or ONNX) plus a sibling `predictor-<run-id>.metadata.json` recording model version, training-run hash, feature-list, dataset manifest reference, evaluation metrics
**And** the artifact is uploaded to Supabase Storage at `model-artifacts/predictor-<run-id>.joblib`
**And** training is reproducible: same dataset hash + same training config produces the same artifact content hash (random seeds fixed, CUDA non-determinism disabled where relevant)
**And** a `make train` target runs the full training pipeline end-to-end (dataset → train → upload) for the model team

### Story 4.3.c: Implement Per-Bucket Calibration Tracking and Adjustment

As a **fan looking at a prediction**,
I want **the model's probabilities calibrated and the per-(weight-class × gender) accuracy stored where the UI can read it**,
So that **the `CalibrationLine` component can render honest "Calibration: 68% on featherweight · n=142" evidence rather than empty jargon**.

**Acceptance Criteria:**

**Given** a trained primary model artifact from Story 4.3.b
**When** I run `python -m ml_service.training.calibrate --model <run-id>`
**Then** the script computes calibration per (weight_class, gender) bucket using the test set: predicted-probability bins (e.g., 10 bins of 10pp width) → realized win frequency in each bin
**And** a `model_calibration` table is created via a Drizzle migration with columns: `id`, `model_version`, `weight_class`, `gender`, `bin_min`, `bin_max`, `predicted_mean`, `realized_rate`, `sample_size`, `created_at`
**And** the calibration results are written to that table via supabase-py
**And** if any bucket's calibration deviates by more than ±10pp between predicted-mean and realized-rate, **Platt scaling or isotonic regression** is fit on the test set and applied to the model; the calibration-adjusted predictor is what gets re-serialized to `model-artifacts/predictor-<run-id>.joblib` (overwriting the raw artifact from 4.3.b)
**And** the calibration script writes a "before vs after" calibration plot to the markdown report from Story 4.3.b
**And** an integration test verifies: predicted-mean in each post-adjustment bucket matches realized-rate within ±5pp
**And** the `model_calibration` table is the data source `/v1/calibration?weightClass=145&gender=m` will read from (Story 4.4)

### Story 4.3.d: Implement Inference Module and Service Startup Loading

As a **web layer (and webhook listener)**,
I want **a callable `predict(fight_id)` function loaded into the running FastAPI service that returns calibrated probability, confidence band, and top feature contributions**,
So that **Story 4.4's `/v1/predict` endpoint and Story 4.5's webhook listener have a stable inference contract to call**.

**Acceptance Criteria:**

**Given** a calibrated model artifact exists in Supabase Storage (Story 4.3.c)
**When** the FastAPI service (Story 4.1) starts
**Then** the service loads the active model artifact from Storage on startup; artifact location is configured via `ACTIVE_MODEL_PATH` env var (defaults to the latest artifact by metadata timestamp)
**And** model load failure on startup is fatal — the service exits with a clear error rather than serving a missing-model state
**And** `packages/ml-service/ml_service/models/predictor.py` exposes `predict(fight_id: UUID) -> PredictionResult`
**And** the inference path executes: (1) fetch both fighters' point-in-time features from the canonical DB using the same `build_features` function as Story 4.3.a (no train/serve skew), (2) construct the differential feature vector, (3) run the loaded model, (4) apply calibration adjustment (looked up via `model_calibration` for the fight's weight class and gender), (5) compute confidence band from model variance, (6) extract top-3 feature contributions (SHAP for trees, coefficients for logistic)
**And** the `PredictionResult` Pydantic model captures: `raw_probability`, `calibrated_probability`, `confidence_band` (min/max), `top_contributions` (list of `{feature_name, signed_contribution}`), `confident: bool`, `model_version`, `generated_at`
**And** `confident=False` is returned when calibrated probability ∈ [45%, 55%] OR model prediction variance exceeds a configured threshold — this drives Story 4.6's `NoConfidentPick` UI state
**And** the inference latency is `<200ms` p95 on the production hardware (Railway/Fly.io single-container; benchmarked via `pytest-benchmark`)
**And** unit tests cover: (1) **train/serve parity** — features extracted at inference exactly match training features for the same fighter+date, (2) calibration adjustment correctness on synthetic predictions, (3) "no confident pick" threshold logic with boundary values, (4) graceful handling when a fighter has <3 prior recorded fights (raises a typed `InsufficientHistoryError` that Story 4.4's endpoint converts to a domain-specific RFC 7807 response)
**And** an integration test runs the full path against a fixture DB: ingest sample data → train a tiny model → write calibration rows → load model → call `predict(fight_id)` → assert a sensible probability + populated contributions come back
**And** model artifacts are versioned by content hash; older artifacts are retained in Supabase Storage for at least 90 days for rollback
**And** `docs/runbook/model-retraining.md` documents the retraining cadence (initial: every 2 weeks; revisit after launch based on calibration drift in `model_calibration`) and the rollback procedure
**And** a `make train-and-publish` target chains Stories 4.3.a → 4.3.b → 4.3.c → artifact upload as one command for the model team

### Story 4.4: Implement /v1/predict and /v1/calibration Endpoints

As a **web developer**,
I want **stable HTTP endpoints to fetch predictions and calibration data**,
So that **the web layer can render prediction UI without depending on model internals**.

**Acceptance Criteria:**

**Given** the FastAPI service and trained model exist (Stories 4.1, 4.3)
**When** I call `GET /v1/predict?fight_id=<uuid>` with a valid API key
**Then** the response is JSON with `fightId`, `probFighterA`, `confidenceBand`, `oneLine` (the why), `modelVersion`, `generatedAt`, and a `calibrationBucket` reference (AR15: camelCase wire)
**And** `GET /v1/calibration?weightClass=145&gender=m` returns historical accuracy stats by bucket
**And** `POST /v1/predict` (with `{ fightId }` body) re-generates and stores a prediction (used during webhook listener flow)
**And** errors follow RFC 7807 format (AR14)
**And** API responses include `x-request-id` (AR16)

### Story 4.5: Implement Webhook Listener for New-Fight Events

As a **system**,
I want **the ML service to generate predictions automatically when new fights land in the database**,
So that **users see predictions on freshly ingested fight pages without manual intervention**.

**Acceptance Criteria:**

**Given** the ingest worker writes new fights (Epic 1) and the ML service exists
**When** Supabase fires a webhook on `fights INSERT` for an upcoming fight
**Then** the ML service's `/webhooks/fights` endpoint receives the event, validates a shared HMAC, and queues prediction generation
**And** the prediction is generated, stored, and `/api/revalidate` is called for the affected fight and event pages
**And** if the webhook fails, the ML service falls back to a poll-loop using `last_processed_id` against the `fights` table (every 5 minutes)
**And** the listener processes each event exactly once (idempotent via `fight_id + model_version` UNIQUE)

### Story 4.6: Build PredictionBar, PredictionWhy, CalibrationLine, NoConfidentPick, ProbabilityBadge

As a **fan**,
I want **the prediction surface components built to UX spec**,
So that **predictions are rendered with restraint, calibration shown as evidence, and the "no confident pick" state is first-class**.

**Acceptance Criteria:**

**Given** brand tokens and the prediction palette exist (Story 1.2)
**When** I view the styleguide
**Then** `PredictionBar` (UX-DR10) renders the probability with a confidence-band overlay, uses gold + neutral grey only (no red/green), and has Default, Confidence-low, Result-revealed variants
**And** `PredictionWhy` (UX-DR11) renders an italic serif pull-quote with a 2px gold left border, ≤12 words content
**And** `CalibrationLine` (UX-DR12) renders mono "Calibration: X% on featherweight · n=Y" with Default, Low-data, and Absent states
**And** `NoConfidentPick` (UX-DR18) replaces the PredictionBar with body serif "BrawlIQ doesn't have a confident pick on this one" at the same vertical weight
**And** `ProbabilityBadge` (UX-DR17) renders inline pills in large/inline/mini variants
**And** all components pass axe-core and provide non-color-dependent ARIA labels

### Story 4.7: Integrate Predictions into FightHero on Fight Pages

As a **fan landing on a fight page**,
I want **the prediction visible above the fold with the "why" and calibration immediately readable**,
So that **I get the model's read on the matchup in the first second on the page** (Journey 1: Marcus).

**Acceptance Criteria:**

**Given** the prediction components exist (Story 4.6) and predictions are being generated (Story 4.5)
**When** I navigate to a fight page with an upcoming fight that has a prediction
**Then** the FightHero (UX-DR23) renders PredictionBar + PredictionWhy + CalibrationLine inline within the hero region
**And** the prediction is visible without scrolling on a 360px-wide mobile viewport
**And** the prediction render completes within 500ms p95 of page-interactive (NFR-P4)
**And** if the model's confidence is below threshold for the given matchup, NoConfidentPick replaces PredictionBar
**And** the prediction is read from cached DB rows (not from the ML service synchronously) — page renders even when ML is down (NFR-R3)

### Story 4.8: Integrate Inline Predictions into FightCard on Event Pages

As a **fan reviewing a card**,
I want **each fight on the event page showing its prediction inline**,
So that **I can scan the whole card at a glance without clicking into each fight** (Journey 4: Jake).

**Acceptance Criteria:**

**Given** the inline PredictionBar variant exists and event pages render FightCards (Stories 2.3, 4.6)
**When** I view `/[league]/event/[date-slug]`
**Then** each FightCard renders an inline (compact) PredictionBar + ≤12-word PredictionWhy
**And** clicking through to the fight page surfaces the full prediction with calibration
**And** event pages where no fights have predictions yet (e.g., distant future events) render gracefully with placeholder treatment

### Story 4.9: Implement Post-Fight Result-Revealed View

As a **fan returning the morning after a card**,
I want **fight pages and event pages to show predictions next to actual results**,
So that **calibration intuition builds over weeks** (Journey 4 mechanics).

**Acceptance Criteria:**

**Given** ingested fight results land in the database (Story 1.7) and the prediction-outcomes table exists (Story 4.2)
**When** a fight's result is recorded
**Then** a Supabase webhook triggers an UPSERT to `prediction_outcomes` with the actual winner
**And** the PredictionBar component's `result` variant renders a small marker dot on the bar at the actual outcome position
**And** the marker uses neutral colors (never red/green)
**And** the event page shows a roll-up: "BrawlIQ went 7/12 on this card" (or similar honest tally)
**And** the calibration view aggregates these across cards and surfaces the running accuracy by weight class

### Story 4.10: Graceful Degradation When ML Service Is Unavailable

As a **fan**,
I want **the site to remain usable even when the prediction service is down**,
So that **fighter info, comparisons, and event pages continue to work** (NFR-R3).

**Acceptance Criteria:**

**Given** the prediction surface integrates the ML service (Story 4.7)
**When** the ML service is unreachable or returns 5xx for a specific fight
**Then** the FightHero renders cached prediction data from the DB if it exists, plus a small "Prediction last updated <time ago>" mono kicker
**And** if no cached prediction exists, the hero renders NoConfidentPick with a slight variant message "Prediction temporarily unavailable"
**And** the rest of the page (matchup, stats) renders normally
**And** Sentry captures the ML-service-unavailable event with the request_id but does not error the page
**And** stale-while-revalidate cache pattern means recovery is automatic once the service returns

### Story 4.11: Build Aggregate Calibration View by Weight Class

As a **fan returning over weeks**,
I want **a page showing how accurate BrawlIQ's predictions have actually been, broken down by weight class**,
So that **I can build real calibration intuition in the model rather than trusting it blindly** (Journey 4 mechanics; carved out of Story 4.9's original scope pending its own AC — see Scope Note below).

**Note on origin:** Story 4.9's original AC bundled this work with "the calibration view aggregates these across cards and surfaces the running accuracy by weight class." It was carved out during 4.9 because no page, route, component, or UX spec existed for it anywhere in the repo. This AC defines that carved-out scope directly (no separate UX design pass was run — see the story file's Dev Notes for the reasoning behind each design choice made here).

**Acceptance Criteria:**

**Given** graded predictions exist across completed fights (Story 4.9's grading semantics: a prediction counts only when `confident !== false`, the outcome is decisive — non-null `actualWinnerId` — and `predictions.generatedAt` predates `prediction_outcomes.completedAt`)
**When** I navigate to `/[league]/calibration`
**Then** the page renders an overall site-wide tally in the page header: "BrawlIQ has gone {correct}/{graded} overall" — this is the **live, production-tracked** count (not the training-time `model_calibration` backtest numbers written by the offline calibration script)
**And** a `CalibrationLine` (UX-DR12) row renders for each (weight class × gender) bucket that has at least one graded prediction, using that bucket's live correct/graded counts as `realizedRate`/`sampleSize` — reusing the existing component verbatim, not a new visual treatment
**And** a bucket with zero graded predictions renders no row at all (the component's existing "Absent" state, `sampleSize <= 0` → `null` — no new logic needed)
**And** a bucket with fewer than 20 graded predictions shows the component's existing "Low-data" treatment unchanged (opacity + "(low data)" suffix)
**And** gender is derived via the existing `deriveGenderFromWeightClass` helper (Story 4.8) so "Strawweight" and "Women's Strawweight" are always distinct rows, never collapsed
**And** the page is scoped per league via the `[league]` route param, consistent with every other canonical route
**And** if zero graded predictions exist anywhere for the league (e.g. a brand-new league with no completed, graded fights yet), the page renders a calm empty-state message — never a blank page or a thrown error

**And** the event page's existing "BrawlIQ went X/Y on this card" roll-up (Story 4.9, `EventPageTemplate.tsx`) gains a small tertiary "See full accuracy →" link to `/[league]/calibration`, giving fans a discoverable path from the per-card tally to the aggregate view — the only change permitted to already-shipped Story 4.9 files

**And** the query layer follows this codebase's established pattern: a new `"use cache"` function (e.g. `getCalibrationPageData(leagueSlug)` in a new `app/lib/db/queries/calibration.ts`), tagged `cacheTag("predictions", "events")`, batch-fetched (not N+1 per weight class), reusing the shared grading/gender helpers already established in Stories 4.8/4.9 rather than re-deriving that logic

**And** all new UI passes axe-core with no violations, matching every other Epic 4 story's accessibility gate

## Epic 5: User Accounts, Follows & Account Self-Service

Visitors create accounts via Google OAuth, follow fighters and fights, return to a personalized home view, and have the privacy surfaces required pre-launch.

### Story 5.1: Configure Supabase Auth with Google OAuth Provider

As a **developer**,
I want **Supabase Auth wired up with Google as a configured OAuth provider**,
So that **visitors can create accounts and sign in via Google in subsequent stories**.

**Acceptance Criteria:**

**Given** a Google Cloud Console project with OAuth credentials
**When** I configure Supabase Auth with the Google client ID + secret as env vars
**Then** Supabase Auth's `/authorize?provider=google` endpoint redirects to Google's OAuth consent screen
**And** the redirect URL is configured for both `localhost:3000` (dev) and `brawliq.com` (prod)
**And** sessions return as JWTs with our standard claims; service-role keys remain server-only

### Story 5.2: Implement Sign-In/Sign-Out Flow and Middleware

As a **visitor**,
I want **to sign in via Google with one click and sign out from anywhere**,
So that **I can authenticate without friction** (FR28, FR29).

**Acceptance Criteria:**

**Given** Supabase Auth + Google OAuth is configured (Story 5.1)
**When** I tap "Sign in with Google" on the TopNav or a CTA
**Then** I'm redirected to Google's consent screen and (on consent) returned to `/auth/callback?next=<originPath>`
**And** the callback Route Handler creates a server session, stores the JWT in an HTTP-only/Secure/SameSite-strict cookie (NFR-S3), and redirects me to `next` (or `/home`)
**And** Next.js `middleware.ts` checks the session on protected routes and refreshes the JWT before expiry
**And** "Sign out" via Server Action clears the cookie and redirects to `/`
**And** the TopNav's auth-state UI updates immediately after sign-in/out (UX-DR36)

### Story 5.3: Create Users, Follows Tables + RLS Policies

As a **developer**,
I want **user-domain tables created with RLS protecting each row to its owner**,
So that **subsequent stories can store follows safely without exposing other users' data**.

**Acceptance Criteria:**

**Given** the schema convention exists (Story 1.4)
**When** I generate a migration creating `users (id, email, display_name, created_at, updated_at)` and `follows (id, user_id FK, target_type ENUM('fighter','fight','event'), target_id, created_at)`
**Then** the migration applies cleanly
**And** RLS policies on `follows` restrict SELECT, INSERT, UPDATE, DELETE to `auth.uid() = user_id` (NFR-S5)
**And** RLS on `users` restricts each user to their own row
**And** Drizzle types are generated; queries through Drizzle respect the calling user's identity
**And** the `users` row is created on first sign-in (by a Supabase Auth trigger or a Server Action in the callback)

### Story 5.4: Build FollowButton + Follow/Unfollow Server Actions

As an **authenticated user**,
I want **to follow a fighter, fight, or event with a single tap**,
So that **the entity will appear on my home view going forward** (FR30, FR31).

**Acceptance Criteria:**

**Given** the follows table exists with RLS (Story 5.3)
**When** I tap the star icon on any fighter, fight, or event
**Then** the FollowButton (UX-DR15) toggles to its filled-gold state immediately (optimistic update)
**And** a Server Action writes the follow row in the background
**And** if the server write fails, the UI reverts and a Toast surfaces the error
**And** an inline undo affordance is available for ~5 seconds after the toggle (UX-DR42)
**And** unauthenticated tapping redirects to OAuth with `?next=<currentPath>` so the user lands back where they were after sign-in (Journey 1 mechanics)

### Story 5.5: Build HomeViewTemplate and /home Route

As an **authenticated user returning to BrawlIQ**,
I want **a home view that surfaces my followed fighters' upcoming bouts and recent results first**,
So that **the site feels personal and worth returning to** (FR32, Journey 4: returning fan loop).

**Acceptance Criteria:**

**Given** the user has at least one follow
**When** I navigate to `/home` as an authenticated user
**Then** the HomeViewTemplate (UX-DR35) renders three sections in this order: (1) followed fighters' upcoming bouts, (2) recent results for followed fighters, (3) this-week's events
**And** if I have no follows, the home view shows an empty state with warm copy ("You're not following anyone yet. Tap the star on any fighter to start.") and a CTA to browse fighters
**And** unauthenticated visits to `/home` redirect to `/` with sign-in CTA
**And** the page is server-rendered; sections load via `<Suspense>` streaming with skeletons

### Story 5.6: Build BottomTabBar for Mobile Navigation

As an **authenticated user on mobile**,
I want **a persistent bottom tab bar with Home, Explore, Follows, and Account**,
So that **I can navigate the four main surfaces without scrolling to the top** (UX-DR37).

**Acceptance Criteria:**

**Given** the user is on a mobile viewport
**When** I view any page below the `md` breakpoint
**Then** the BottomTabBar renders with four icons: Home, Explore, Follows, Account
**And** the active tab gets a gold underline above the icon
**And** all tap targets are ≥44px (NFR-A2)
**And** the bar is keyboard-navigable and labeled for screen readers
**And** on desktop (≥`lg`), the BottomTabBar is replaced by a secondary nav row under the TopNav (Story 1.13)

### Story 5.7: Build CookieConsent + Analytics Initialization Gating

As a **visitor (EEA/UK or CCPA jurisdictions)**,
I want **a granular cookie consent dialog**,
So that **my preferences are respected before any analytics or marketing scripts load** (NFR-PR4).

**Acceptance Criteria:**

**Given** I visit BrawlIQ for the first time
**When** the page loads
**Then** CookieConsent (UX-DR40) appears as a non-blocking bottom-sheet
**And** I can toggle Essential (always on, disabled), Analytics, and Marketing categories
**And** my choices persist via a first-party cookie and are respected on subsequent visits
**And** Vercel Analytics + Sentry initialize only after analytics consent is granted
**And** the dialog is keyboard-navigable and passes axe-core checks
**And** a "Manage cookies" link in the footer reopens the dialog

### Story 5.8: Implement /account/data-export

As an **authenticated user**,
I want **to request an export of my personal data**,
So that **I can take my data with me or audit what BrawlIQ stores about me** (NFR-PR1).

**Acceptance Criteria:**

**Given** I'm signed in
**When** I navigate to `/account/data-export` and submit the request
**Then** a Server Action enqueues an export job (Supabase Edge Function or async worker)
**And** the job collects my `users` row, my `follows`, my `saved_views` (when Growth ships), and any other PII into a JSON file
**And** the file is uploaded to a private signed URL with a 24h expiry
**And** I receive an email (via transactional provider) containing the signed link
**And** the request is rate-limited (1 per 24h per user) to prevent abuse
**And** the action writes an `audit_log` entry recording the request

### Story 5.9: Implement /account/delete with 30-Day Anonymization

As an **authenticated user**,
I want **to delete my account and have my data anonymized**,
So that **I can exit BrawlIQ cleanly and compliantly** (NFR-PR1).

**Acceptance Criteria:**

**Given** I'm signed in
**When** I navigate to `/account/delete`, confirm the destructive action via an AlertDialog (UX-DR44), and submit
**Then** my session is immediately invalidated
**And** my `follows` are deleted immediately
**And** my `users` row is marked `deleted_at` with the email anonymized to `deleted-{uuid}@brawliq.invalid`
**And** a 30-day anonymization job runs to remove or anonymize any indirectly-referenced records
**And** an `audit_log` entry records the deletion request
**And** I'm signed out and redirected to `/` with a Toast confirmation
**And** subsequent sign-in attempts with my old Google account create a fresh `users` row (no automatic re-linking)

### Story 5.10: Build /privacy and /terms Static Pages + Funnel Tracking

As a **visitor**,
I want **a privacy policy and terms of service accessible from every page**,
So that **I understand what BrawlIQ does with my data** (NFR-PR5).

**Acceptance Criteria:**

**Given** the marketing route group exists
**When** I navigate to `/privacy` or `/terms`
**Then** each page renders the policy text in the marketing route group (`app/(marketing)/privacy/page.tsx`, `terms/page.tsx`)
**And** the footer on every page links to both
**And** the pages pass axe-core checks and are server-rendered
**And** funnel events are tracked: `landing`, `prediction_view`, `account_created`, `first_follow` (NFR-O2)
**And** events fire only when analytics consent is granted (Story 5.7)
**And** events are visible on a Vercel Analytics dashboard (or equivalent)

## Epic 6: Admin Operations & Audit Log

Internal admin dashboard for ingest job status, manual re-run of failed scrapes, selective cache/CDN purge, and the audit log viewer.

### Story 6.1: Admin Role Assignment + Middleware Gating

As a **developer**,
I want **admin users distinguished from regular users with middleware enforcing access to `/admin/*`**,
So that **only authorized internal users can reach operational surfaces** (NFR-S5).

**Acceptance Criteria:**

**Given** the auth system exists (Epic 5)
**When** an admin user is assigned the `role=admin` custom JWT claim (via Supabase dashboard or SQL function)
**Then** Next.js `middleware.ts` checks the JWT `role` claim on every `/admin/*` request
**And** non-admin requests are redirected to `/` with no leaked information about the admin route's existence
**And** server-side `requireAdmin()` helpers protect Server Actions and Route Handlers parallel to the middleware
**And** the `audit_log` table records every admin role assignment

### Story 6.2: Build /admin/ingest Dashboard with AdminJobStatus

As a **data operations engineer (Priya)**,
I want **a dashboard showing the status of every ingest source and its recent runs**,
So that **I can see at a glance whether ingest is healthy and investigate failures quickly** (FR3, Journey 5).

**Acceptance Criteria:**

**Given** the `ingest_runs` table is populated (Story 1.8) and admin gating works (Story 6.1)
**When** I navigate to `/admin/ingest` as an admin
**Then** the page lists each configured ingest source with the latest run status (Healthy / Failing / Running / Stale)
**And** each row is an AdminJobStatus component (UX-DR27) showing last-run timestamp, records processed, and any error trace preview
**And** clicking a row expands to show the last 10 runs with timing and outcome
**And** the page server-renders and refreshes every 30 seconds via revalidation (or a manual "Refresh" button)

### Story 6.3: Implement Manual Re-Run + Selective Cache Purge Actions

As a **data operations engineer**,
I want **a "Re-run" action per failing ingest job and a selective cache purge UI per event/fighter**,
So that **I can fix data issues in minutes without touching the worker manually** (FR5, FR6).

**Acceptance Criteria:**

**Given** the admin dashboard exists (Story 6.2)
**When** I click "Re-run" on a failed ingest job for a specific event or date
**Then** a Server Action triggers a one-shot ingest worker run with the appropriate `--source` and `--event-id` flags
**And** I see real-time status (Running → Healthy or Failing)
**And** in `/admin/cache`, I can paste or select URLs (fighter, fight, event) and trigger selective revalidation via `/api/revalidate` (FR6)
**And** mass cache purge is gated behind an AlertDialog confirmation (UX-DR44)
**And** every action writes an `audit_log` entry with `actor_id`, `action`, `target_*`, and timestamp

### Story 6.4: Wire Sentry → Slack Alerting

As a **data operations engineer**,
I want **Sentry to post alerts to a Slack channel on ingest failures and high-severity application errors**,
So that **I'm notified in real-time without having to watch a dashboard** (FR4, NFR-O4).

**Acceptance Criteria:**

**Given** Sentry is wired across web, ingest, and ML service (from earlier stories)
**When** an unhandled exception or fingerprinted alert fires in any service
**Then** Sentry's Slack integration posts to a configured channel (`#brawliq-alerts`) with the event title, env, service, and a direct link to Sentry
**And** alert routing rules suppress noisy alerts (rate-limited per fingerprint) to avoid Slack spam
**And** documented runbook (`docs/runbook/ingest-failure.md`, etc.) links from the Sentry issue text to recovery steps (Story 6.6)

### Story 6.5: Build /admin/audit Log Viewer

As a **data operations engineer or compliance reviewer**,
I want **a searchable audit log of ingest runs and admin actions**,
So that **I can investigate "what changed and when" without querying the DB directly** (FR7 viewer surface).

**Acceptance Criteria:**

**Given** the `audit_log` table receives entries from ingest and admin actions (Stories 1.4, 5.8, 5.9, 6.3)
**When** I navigate to `/admin/audit` as an admin
**Then** the page lists audit entries paginated by timestamp DESC
**And** filters allow restricting by `actor_id`, `actor_role`, `action`, `target_table`, and date range
**And** each entry expands to show the full payload JSON
**And** export-to-CSV action lets me extract a filtered audit log for offline review
**And** the page enforces admin-only access via Story 6.1

### Story 6.6: Author Operational Runbook Documentation

As a **data operations engineer onboarding**,
I want **a runbook covering the most common incidents (ingest failure, ML outage, cache stampede)**,
So that **I can resolve incidents without needing to reverse-engineer the architecture**.

**Acceptance Criteria:**

**Given** the admin surfaces exist
**When** I open `docs/runbook/` in the repo
**Then** I find one markdown file per incident type: `ingest-failure.md`, `ml-outage.md`, `cache-stampede.md`, `auth-incident.md`
**And** each runbook documents detection, immediate-action steps, the admin UI surfaces involved, and post-incident hygiene (audit log entry, regression test if applicable)
**And** Sentry alert messages link to the relevant runbook URL in the public repo
**And** the runbook is reviewed against an actual incident at least once (Journey 5: Priya's scenario) and updated

## Epic 7: Fighter Elo Ratings & Rankings

Elo ratings computed from completed fights, a rankings page, and rating display on fighter and fight pages.

### Story 7.1: Elo Rating Engine and Ratings Tables

As a **fan**,
I want **every fighter to have a rating that reflects who they have beaten and lost to**,
So that **rankings are grounded in real results rather than raw win-loss records** (FR43, FR44 foundation).

**Acceptance Criteria:**

**Given** completed fights exist in `fights` (status `completed`, ordered by `events.eventDate`, then `boutOrder`)
**When** the Elo engine runs for a league
**Then** every fighter starts at 1500 and each decisive fight updates both fighters using the standard Elo expected-score formula with a configurable K-factor (default 32), with a finish-method multiplier (KO/TKO/submission) kept as a named, documented constant
**And** draws score 0.5 for each fighter, and no-contests and cancelled fights do not change any rating
**And** results are applied strictly in chronological order and the computation is a deterministic, idempotent full recompute (re-running on unchanged data yields identical rows)
**And** a new `fighter_rating_history` table stores one row per fighter per rated fight (`fight_id`, `fighter_id`, `rating_before`, `rating_after`, `k_factor`, `league_id`, `data_source`) and a `fighter_ratings` table stores the current rating, `rated_fights` count and `last_fought_at` per fighter, both following the league_id + data_source fact-table convention (AR7, AR8)
**And** both tables ship via a hand-authored additive SQL migration with RLS enabled, public read policy, writes through service role only, and the `set_updated_at` trigger
**And** `python -m ingest.ratings` (or equivalent CLI entry) runs the engine and the daily ingest workflow invokes it after a successful ingest
**And** the engine is a pure function covered by unit tests (win, loss, draw, no-contest, finish multiplier, chronology, idempotency) and the Python gate (ruff, black, mypy strict, pytest) stays green

### Story 7.2: Rankings Page at /[league]/rankings

As a **fan**,
I want **a ranked list of fighters, filterable by weight class**,
So that **I can see who is performing best right now** (FR43).

**Acceptance Criteria:**

**Given** `fighter_ratings` is populated (Story 7.1)
**When** I navigate to `/[league]/rankings`
**Then** the page server-renders a ranked list (rank, fighter, rating, record, last fight date) for active fighters with at least the minimum rated-fights threshold and a fight within the activity window (both named constants)
**And** I can filter by weight class via URL params (matching the `/[league]/fighter` directory chip pattern), where a fighter belongs to the weight class of their most recent rated fight
**And** an unknown league returns `notFound()`, and zero ranked fighters renders a calm empty state
**And** the query is a `"use cache"` function tagged for ratings and fighters with `cacheLife("hours")`, and the ingest revalidation path purges it after ratings change
**And** the route is added to the sitemap and to the Explore nav-matching pattern
**And** no odds, betting, or sportsbook language or links appear (FR27), and the new UI passes axe-core with no violations

### Story 7.3: Show Elo on Fighter and Fight Pages

As a **fan**,
I want **to see a fighter's rating, rank, and rating history on their profile, and both fighters' pre-fight ratings on a fight page**,
So that **I can judge a matchup at a glance** (FR44).

**Acceptance Criteria:**

**Given** ratings and history exist for a fighter
**When** I open `/[league]/fighter/[slug]`
**Then** the profile shows current rating, overall and weight-class rank, and a rating-history sparkline built from `fighter_rating_history`
**And** a fighter with fewer than the minimum rated fights shows "Unrated" rather than a misleading number
**And** the fight page shows each fighter's rating immediately before that fight (from `rating_before`), never the post-fight rating for a completed fight
**And** existing fighter and fight page behavior and tests are unchanged, and all new UI passes axe-core

### Story 7.4: Use Pre-Fight Elo as an ML Feature (optional)

As a **data/ML engineer**,
I want **pre-fight Elo and Elo difference available as model features**,
So that **I can test whether they improve prediction quality** (supports FR22).

**Acceptance Criteria:**

**Given** `fighter_rating_history` exists (Story 7.1)
**When** the training dataset is built
**Then** point-in-time `rating_before` values are added to `FEATURE_SCHEMA` with no leakage (never a rating that includes the fight being predicted)
**And** the model is retrained and the existing launch gate (at least 5pp over the naive baseline) and calibration are re-run and reported
**And** the feature ships only if the gate passes and calibration does not regress, otherwise the story closes with the evaluation documented and no model change

## Growth Epic Story Sketches (not yet ready for development)

### Epic G1: Additional Ingest Sources

- **G1.1**: Implement Bellator source class behind the IngestSource abstraction.
- **G1.2**: Implement PFL source class.
- **G1.3**: Implement ONE source class.
- **G1.4**: Implement Tapology supplement source.
- **G1.5**: Cross-source disambiguation (same fighter across orgs).

### Epic G2: Advanced Analytics & Situational Splits

- **G2.1**: Cohort comparison view (e.g., "all featherweights who came up through The Ultimate Fighter").
- **G2.2**: Time-series performance trends per fighter.
- **G2.3**: Era splits (e.g., "pre-2015 vs post-2015").
- **G2.4**: Multi-dimensional filter combinations.

### Epic G3: Custom Visualization Builder

- **G3.1**: Build CustomVizCanvas with Visx (UX-DR28).
- **G3.2**: Saved-view storage (`saved_views` table + RLS).
- **G3.3**: Save / load / rename custom views.
- **G3.4**: Public read-only shareable URL for saved views (FR37, `/views/[id]`).
- **G3.5**: Contextual entry from comparison view ("Save this view as…").

### Epic G4: AI-Native Exploration

- **G4.1**: Build AskBrawlIQ contextual input component (UX-DR29).
- **G4.2**: Grounded retrieval layer over canonical DB.
- **G4.3**: LLM provider integration + provenance pill rendering.
- **G4.4**: Build NarrativeExplainer with grounded explanations + refuse-on-insufficient-data (UX-DR30, FR42).
- **G4.5**: User feedback / flagging on generated content.

### Epic G5: Premium Tier

- **G5.1**: Stripe Checkout integration with subscription plans.
- **G5.2**: `stripe_events` table for idempotent webhook handling (NFR-I3).
- **G5.3**: Premium gating in queries + components.
- **G5.4**: Subscription management UI (cancel, change plan, billing portal).

### Epic G6: Personalization & Digests

- **G6.1**: Fight-week digest email template + scheduling.
- **G6.2**: Transactional email provider integration (NFR-I4).
- **G6.3**: Recommended fights based on follow graph.
- **G6.4**: Enhanced home-view sections (e.g., "fighters you might also follow").

### Epic G7: Live In-Fight Data

- **G7.1**: Real-time data feed integration (TBD source).
- **G7.2**: WebSocket/SSE channel for live updates.
- **G7.3**: Live update components for fight pages (round indicator, current stats).
- **G7.4**: Architectural decisions for real-time scaling.

## Vision Epic Story Sketches (longer-term)

### Epic V1: Computer-Vision Video Ingest Pipeline

- **V1.1**: Video processing pipeline architecture.
- **V1.2**: ML model training infrastructure for CV.
- **V1.3**: CV-derived stat extraction implementation.
- **V1.4**: Hybrid pipeline with human-in-the-loop QA.
- **V1.5**: Provenance tagging in DB (`data_source = 'cv-derived'`, FR10).

### Epic V2: League Expansion via CV

- **V2.1**: Onboard first non-UFC league (e.g., LFA).
- **V2.2**: Multi-league navigation and discovery.
- **V2.3**: Cross-league fighter matching and disambiguation.

### Epic V3: Public API

- **V3.1**: Public API design (OpenAPI spec).
- **V3.2**: API key issuance and management.
- **V3.3**: Rate limiting per key.
- **V3.4**: Developer documentation and sandbox.
- **V3.5**: API versioning strategy and deprecation policy.

