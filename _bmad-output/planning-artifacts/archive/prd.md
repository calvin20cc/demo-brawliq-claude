---
stepsCompleted:
  - step-01-init
  - step-02-discovery
  - step-02b-vision
  - step-02c-executive-summary
  - step-03-success
  - step-04-journeys
  - step-05-domain (skipped — low complexity)
  - step-06-innovation
  - step-07-project-type
  - step-08-scoping
  - step-09-functional
  - step-10-nonfunctional
  - step-11-polish
  - step-12-complete
releaseMode: phased
workflowStatus: complete
completedAt: 2026-05-19
inputDocuments: []
documentCounts:
  briefs: 0
  research: 0
  brainstorming: 0
  projectDocs: 0
workflowType: 'prd'
classification:
  projectType: web_app
  domain: general
  complexity: low (domain) / medium (technical)
  projectContext: greenfield
---

# Product Requirements Document - demo-brawliq-claude

**Author:** Calvin
**Date:** 2026-05-19

## Executive Summary

**BrawlIQ** is an MMA analytics web platform that turns fight data into prediction and personalized exploration for fans. The current site (brawliq.com) is a client-rendered React SPA offering fighter stat comparison; this PRD covers a full redesign of both the product surface and the user-facing capability set.

**Problem.** Today's MMA analytics market — Sherdog, Tapology, UFC.com, ESPN MMA — is stuck in a descriptive, static-stats era. Sites show what happened, not what will happen. Their coverage stops where the major promotions stop publishing data. None offer personalization, custom analytics, or AI-driven insight. Fans who want depth have to leave the analytics sites and assemble their own picture from podcasts, Reddit, and Twitter.

**Solution.** A predictive, personalized, AI-native fan platform that:

- Predicts fight outcomes with ML rather than only reporting past results.
- Offers fighter comparisons with materially more depth than incumbents.
- Surfaces stats and signals nobody else publishes.
- Lets users build, save, and revisit their own visualizations and analytics views.
- (Roadmap) Generates proprietary fight data via computer-vision analysis of fight video — enabling coverage of regional, amateur, and emerging leagues that no competitor reaches.

**Primary users.** MMA fans (primary). Fighters and bettors (secondary). Pure consumer surface; no B2B in scope. No betting odds, lines, or affiliate sportsbook integrations.

**Business model.** Free today. Premium tiers planned for deeper data access; pricing TBD.

**Behavior loop.** A fan opens BrawlIQ during fight week to (a) see how their favorite fighters have performed and (b) see how those fighters are predicted to perform next. Both halves of the loop must work for the redesign to succeed.

**Why this redesign now.** Three forces converge in 2026: MMA viewership has reached mainstream peak, commodity AI tooling has made fight prediction and CV-based data extraction newly accessible to a small team, and the incumbent stats sites have not modernized. The current BrawlIQ stack — CRA-style SPA with no SSR, no SEO surface, no sitemap — leaves the entire organic-search funnel on the table. Modernizing the stack while introducing the prediction and personalization layer is the wedge.

### What Makes This Special

The core insight: the same wave of AI capability that makes fight *prediction* commercially viable also makes fight *data extraction from video* viable. Two capabilities, same enabling tech, compound to define a new category — **AI-native MMA analytics not bottlenecked by which league hands you a CSV**.

Specific differentiators:

1. **Predictive engine as first-class surface** — ML fight forecasts are the hero, not a sidebar widget.
2. **Custom analytics fabric** — users build and save personal visualizations and dashboards, turning the site from a brochure into a tool.
3. **Depth beyond the standard records-and-recent-fights view** — multi-dimensional comparison, situational splits, unique signals.
4. **League-agnostic data architecture (from day one)** — taxonomy, URLs, and data model are designed to absorb leagues that currently have no published stats, anticipating the CV-extraction roadmap.
5. **AI-native UX** — natural-language exploration, generated explanations, and AI-assisted analytics discovery are treated as core, not bolted on.

Together these create a moat that competitors cannot quickly close by adding charts to their existing sites — the prediction model, the customization fabric, and (eventually) the proprietary data layer are each independent advantages that compound.

## Project Classification

- **Project Type:** `web_app` (consumer-facing analytics website / data tool, evolution of an existing React SPA)
- **Domain:** `general` (low complexity) — sports analytics; no regulated surface, no payment compliance scope, no gambling integrations
- **Domain Complexity:** Low
- **Technical Complexity:** Medium (driven by ML prediction surface, user-customizable visualizations, planned CV/AI video pipeline)
- **Project Context:** Greenfield rebuild — no documentation, accounts, or data to preserve. Only branding (logo, name) carries forward. Tech stack and IA are fresh.

## Success Criteria

### User Success

A successful BrawlIQ experience for a fan looks like this: they arrive looking for fighter info during fight week, they reach a fighter or fight prediction within seconds, they discover something they couldn't easily get elsewhere, and they come back the next fight week with at least one saved fighter in "My follows."

Measurable user outcomes:

- **Aha moment:** ≥ TBD% of first-time visitors view at least one ML prediction within 60 seconds of landing.
- **Engagement depth:** ≥ TBD% of sessions include either a fighter comparison or a prediction view (not just a single stat page).
- **Personalization adoption:** ≥ TBD% of authenticated users follow at least one fighter within their first session.
- **Custom analytics adoption** (post-Growth launch): ≥ TBD% of authenticated users save at least one custom visualization within their first 30 days.
- **Return behavior:** ≥ TBD% of users who visit during a fight week return within 14 days for the next card.

### Business Success

- **Audience growth:**
  - 3 months post-launch: MAU = TBD
  - 12 months post-launch: MAU = TBD
- **Organic acquisition:** monthly organic-search sessions reach TBD by month 6, TBD by month 12. (Current site contributes ~0 because there is no SSR surface — this is a redesign-specific opportunity.)
- **Premium conversion (post-launch of paid tiers):** free → paid conversion rate of TBD% within TBD days of premium availability. Industry consumer-freemium benchmark is 2–5%.
- **Revenue:** TBD (depends on premium pricing, to be defined in a future step or follow-on doc).

### Technical Success

- **Core Web Vitals on top page templates** (homepage, fighter, fight, event): LCP < 2.5s, INP < 200ms, CLS < 0.1 (Google "Good" thresholds) — measured at p75 on mobile.
- **First-load JS budget** for SEO-critical pages: < 150KB gzipped. (Current SPA loads chunked client-rendered JS — this is a forcing function for the redesign architecture.)
- **SEO coverage:** every fighter, fight, and event has a server-rendered, crawlable, canonical page indexed in Google within 30 days of launch.
- **ML prediction latency:** prediction visible on a fighter comparison or fight page in < 500ms p95.
- **Data freshness:** new fight results land in the database within 24 hours of the fight ending. Ingest is scheduled, idempotent, and observable.
- **Ingest reliability:** scheduled scrapes succeed ≥ 99% on first attempt with auto-retry; failures alert and have a documented manual repair path.
- **Uptime:** 99.5% monthly (consumer-grade — fight-night spikes must not exceed this).

### Measurable Outcomes

The redesign is considered successful 12 months after launch if all the following are true:

1. MAU reaches the TBD 12-month target.
2. Organic traffic surpasses the TBD month-12 target (this is the redesign's most concrete commercial result, since baseline is effectively zero).
3. Predictions ship with measured accuracy (TBD calibration target) and are surfaced on every fight and comparison page.
4. Premium tiers launch and convert at or above TBD%.
5. No SEO regressions vs. month-6 baseline; no Core Web Vitals regressions below "Good" on the top page templates.

## User Journeys

### Journey 1 — Marcus, the Fight-Week Fan (primary, happy path)

**Who.** 32, software engineer in Toronto, three years of UFC fandom, watches every card.

**Opening scene.** Friday night before UFC 320. Marcus is curious about a featherweight fight he hasn't followed closely. He Googles *"Topuria vs Holloway prediction"* and lands on a BrawlIQ fight page.

**Rising action.** The page loads in under a second, mobile-optimized. The BrawlIQ ML prediction is the hero: **78% Topuria, decision** with a one-line "why" — striking output edge across recent fights. Below it, a side-by-side stat breakdown. He taps Topuria's name, lands on the fighter page, and finds a stat he's never seen before: significant-strike differential by round. He's hooked.

**Climax.** Account creation in two taps (Google OAuth). He follows both fighters.

**Resolution.** Saturday night, mid-card, he checks the prediction against what's happening. Sunday morning he returns to see whether BrawlIQ was right. The next fight week, his logged-in home view shows him both fighters' upcoming bouts before he even thinks to search.

**Capabilities revealed.** SSR/SEO fight + fighter pages; prominent prediction with one-line explanation; deep per-round stat breakdowns; fast mobile experience; one-click auth (Google); follow + personalized home view.

### Journey 2 — Sara, the Returning Fan Who Felt Burned (primary, edge case)

**Who.** 28, marketing manager, casual MMA fan, used BrawlIQ for two months after launch then drifted away when a high-confidence prediction went the wrong way.

**Opening scene.** UFC 320 is coming up. She types brawliq.com directly into her browser. She's skeptical.

**Rising action.** Her saved follows are still there. Her favorite, Tatiana Suarez, has a fight booked. The prediction page now shows confidence intervals and the model's historical calibration ("BrawlIQ predictions hit at 68% accuracy on women's 115lb"). Sara realizes the platform's honesty has improved. She wants to dig deeper — specifically how Suarez performs against southpaws.

**Climax.** She finds the custom analytics builder, filters Suarez's strike accuracy by opponent stance, and sees a clear pattern. She saves the view.

**Resolution.** The saved view becomes a permanent reference for her. Trust is rebuilt. She becomes a power user, returning weekly even outside fight weeks.

**Capabilities revealed.** Persistent account state across long gaps; prediction confidence + model-calibration display; user-customizable analytics builder; situational splits (stance, weight class, era); save/load custom views.

### Journey 3 — Devon, the Active Fighter (secondary)

**Who.** Regional bantamweight in Phoenix, five UFC fights, training out of a small gym, scouts every opponent.

**Opening scene.** His opponent for his next fight is announced — a fighter he's never faced. His coach mentions BrawlIQ as a scouting tool.

**Rising action.** Devon searches his opponent on BrawlIQ. The fighter page shows striking landing rates, takedown defense, position-time averages, and signature combinations. He uses the comparison view to put his own profile next to his opponent's. He spots a tendency: his opponent's striking output drops sharply after round 1.

**Climax.** He saves the comparison and shares it with his coach via a link — no account needed to view.

**Resolution.** BrawlIQ becomes a routine part of his fight camp. He tells his teammates.

**Capabilities revealed.** Searchable fighter directory (including lesser-known fighters); fighter-vs-fighter comparison; granular per-round stats; public shareable view links (read-only without account); mobile usability (he's looking in the gym between rounds).

### Journey 4 — Jake, the Methodical Bettor (secondary)

**Who.** Recreational bettor, places small bets on most cards, prides himself on actually doing the research.

**Opening scene.** Thursday afternoon before a Friday card. He has two hours to work through every fight.

**Rising action.** He opens the event page on BrawlIQ — every fight on the card listed top-to-bottom, each with the BrawlIQ prediction and a one-line explanation. For close fights, he opens the comparison view to form his own opinion. He builds a custom visualization comparing main-event fighters' Q4 performance. He places his picks externally (BrawlIQ has no betting integration and never will).

**Climax.** Sunday morning he comes back to see which BrawlIQ signals correlated best with results. He starts to develop his own sense of which model outputs to trust.

**Resolution.** He becomes a returning power user on a weekly cadence, treating BrawlIQ as his research tool. He never expects odds or affiliate links — and respects the site more for not offering them.

**Capabilities revealed.** Event/card page with full card view; prediction explanations on every fight; comparison view; custom visualization builder; explicit non-presence of odds/affiliate (a positioning choice that shows up in IA, not as a feature).

### Journey 5 — Priya, the Data Ops Engineer (internal / admin)

**Who.** BrawlIQ's data engineer. Owns the ingest pipeline.

**Opening scene.** Sunday morning after UFC 320. Slack alert fires: *"UFCStats event-page parse error. Three fights from last night's card missing results."* Users will start hitting stale pages within the hour.

**Rising action.** She opens the admin dashboard. The failed scrape is visible with the specific error. She inspects the live UFCStats event page — they've changed the HTML structure of the results table. She patches the parser, re-runs the ingest for that event, and verifies the three fights now have correct results.

**Climax.** She triggers a targeted cache purge for the affected event and fighter pages. Within five minutes, users see correct data.

**Resolution.** She logs the incident, adds a parser regression test against the new HTML pattern, and updates the runbook. Total incident duration: 22 minutes.

**Capabilities revealed.** Ingest job observability + alerting; admin dashboard with per-source job status; manual re-run capability; selective cache/CDN purge; runbook + audit log.

### Journey Requirements Summary

**Discovery & SEO** (Journeys 1, 3)

- Server-rendered fighter / fight / event pages indexed in Google
- Searchable fighter directory covering both stars and lesser-known fighters
- One-line prediction explanations on every fight page (good for search snippets too)

**The hero experience: predictions** (Journeys 1, 2, 4)

- Prediction shown prominently on fight pages and comparison views
- Confidence interval + model calibration visible (honesty as a trust feature)
- Per-fight reasoning, even if terse

**Fighter & comparison depth** (Journeys 1, 3)

- Fighter detail page with per-round, situational, and uncommon stats
- Side-by-side fighter comparison
- Granularity competitors don't offer (round-by-round, opponent-stance, etc.)

**Personalization** (Journeys 1, 2)

- One-click auth (Google OAuth at minimum)
- Follow fighters and fights
- Logged-in home view driven by follows
- State persists across long gaps

**Customization** (Journeys 2, 4 — Growth-tier)

- Custom analytics view builder
- Save / load / name custom views
- Share-link for views (read-only)

**Event & card browsing** (Journey 4)

- Event page listing every fight on a card
- Per-fight prediction inline on the event page

**Sharing** (Journeys 3, 4)

- Public shareable URLs for comparisons and saved views (no account required to view)

**Performance & mobile** (all journeys)

- Fast first paint on mobile
- Responsive across phones and desktops

**Data operations** (Journey 5)

- Scheduled, observable ingest pipeline against UFCStats
- Alerting on scrape failure
- Admin dashboard for job status and manual re-run
- Targeted cache/CDN purge
- Runbook + audit trail for incidents

**Trust / positioning** (Journeys 2, 4)

- No odds, no lines, no affiliate sportsbook links — encoded in IA, not a feature flag
- Explicit calibration / confidence disclosure for predictions

## Innovation & Novel Patterns

### Detected Innovation Areas

**1. ML fight prediction as a hero surface, not a sidebar.** No major MMA analytics site (Sherdog, Tapology, UFC.com, ESPN MMA) publishes predictions as a first-class product surface. Prediction sites exist (often pay-walled, often gambling-adjacent), but no one combines free, predictive, and deeply researchable in one fan-facing tool. BrawlIQ occupies that gap.

**2. AI-native exploration UX (Growth tier).** Natural-language queries over the data and generated narrative explanations of matchups treat AI as the interaction layer, not a sidebar widget. Most "AI-enabled" analytics sites today bolt on a chatbot — this approach treats AI as the way you navigate the data.

**3. Computer-vision-based fight data extraction from raw video (Vision tier).** This is the genuinely category-redefining piece. No MMA analytics site today produces its own fight statistics. They all consume statistics published by promotions. CV-from-video means BrawlIQ can produce statistics for any fight that exists on video — instantly making it the only viable analytics platform for regional, amateur, and emerging-league MMA.

**4. League-agnostic data architecture, on day one.** Architectural rather than feature-level innovation: structuring URLs, taxonomy, and data model to accept multiple ingest sources (including the future CV source) and multiple leagues from MVP, even when v1 only ships UFCStats / UFC. This is a quiet decision that compounds for years.

### Market Context & Competitive Landscape

- **Sherdog / Tapology** — comprehensive but descriptive-only. Hand-curated records and per-fight stats. No predictions. No customization. No AI.
- **UFC.com / ESPN MMA** — promotion- and media-driven. Strong content, weak analytical depth. No predictions.
- **Boutique prediction sites and Twitter accounts** — predictive but narrow, often manual rather than ML, often gambling-adjacent. Lack the breadth, IA, and trust to be a fan's primary analytics destination.
- **Newer AI-flavored sites in adjacent sports** — football and basketball have a handful of AI/analytics sites worth studying (e.g. PFF). MMA is meaningfully behind those sports analytically — which is why the lane is open.

### Validation Approach

For the **ML prediction surface**, validation must be transparent and public from MVP:

- **Calibration tracking** — predicted probability vs. realized outcome, surfaced in-product.
- **Launch bar (usefulness).** BrawlIQ predictions must beat a naive *"always pick the favorite by record"* baseline by **≥ 5 percentage points** across a launch-window backtest. If the model cannot clear this bar, launch is gated on the model team raising it — not on softening the surface.
- **In-product honesty** — confidence intervals and historical accuracy displayed alongside every prediction.

For the **CV pipeline** (Vision-tier):

- Bench against manually-annotated ground truth from a sample of fights where UFC stats already exist — extracted stats must match published stats within tolerance.
- Start CV-only data on low-stakes statistics (e.g. position time, head movement metrics) before promoting it to headline statistics (strike counts, takedown attempts).

### Risk Mitigation

| Risk | Mitigation |
|---|---|
| Predictions are bad, fans feel burned (cf. Journey 2) | Publish calibration; show confidence; never present low-confidence predictions as headlines; fallback to "BrawlIQ doesn't have a confident pick" treatment instead of forcing a guess. |
| Prediction overshadows analytics (becomes a betting-bait site by accident) | IA puts prediction and exploration on equal footing. Comparison view is always one click from any prediction. No odds, lines, or affiliates — ever. |
| UFCStats changes structure / shuts down scraping | Pipeline designed for source swap from day one. Adjacent sources (Tapology, MMA Decisions) identified as fallback ingest paths even if not in MVP. |
| CV pipeline output is wrong on live promotion data | Hybrid approach: CV-derived stats labeled in-product ("BrawlIQ-derived") until accuracy clears bar; human-in-the-loop QA on a sample. |
| AI-generated explanations hallucinate (Growth tier) | Explanations grounded against verified database values only; refuse to generate when supporting data is missing; show "based on these stats" provenance. |

## Web Application Specific Requirements

### Project-Type Overview

BrawlIQ is a server-rendered web application optimized for both organic discovery and deep interactive analytics. The architecture must reconcile two pressures that pulled the current site apart: SEO requires server-rendered, crawlable, fast-loading pages; the analytical experience requires rich client-side interactivity for comparisons, custom visualizations, and AI-driven exploration. A hybrid SSR+islands model resolves both.

### Technical Architecture Considerations

- **Rendering model.** Hybrid SSR with React Server Components by default, client components for interactive islands (comparison, custom analytics, charts).
- **Routing.** App-router style with stable, canonical URLs per fighter, fight, and event. URLs designed to be league-agnostic from day one (the league enters the URL, not the codebase).
- **State.** Server-side data fetching for content. Client-side state limited to interaction (filters, comparison selections, custom-view editor).
- **API surface (internal).** Backend exposes query endpoints the frontend consumes; same endpoints serve future API/mobile surfaces (Vision tier). No public API in MVP.
- **Caching.** ISR / on-demand revalidation for fighter/fight/event pages — keyed off ingest events. Selective purge available to data ops (per Journey 5).
- **Image handling.** Optimized fighter portraits, event posters; modern formats (AVIF/WebP); lazy loading below the fold.

### Browser Matrix

| Browser | Minimum Supported |
|---|---|
| Chrome (desktop + Android) | latest 2 majors |
| Safari (macOS + iOS) | 16+ |
| Firefox (desktop) | latest 2 majors |
| Edge (Chromium) | latest 2 majors |

Out of scope: IE 11, legacy Edge, Safari < 16, Opera Mini, in-app browsers with no JS.

### Responsive Design

- **Mobile-first.** Layouts designed at 360px first, scaled up.
- **Breakpoints.** Conventional sm/md/lg/xl (use Tailwind defaults).
- **Touch ergonomics.** Tap targets ≥ 44px. Comparison and visualization tools must be operable on mobile — not relegated to desktop.
- **Orientation.** Portrait-first for mobile. Landscape is supported but not optimized for.

### Performance Targets

Performance targets at the web_app layer:

- **Core Web Vitals (p75 mobile)** on top page templates: LCP < 2.5s, INP < 200ms, CLS < 0.1.
- **First-load JS budget** for SEO-critical pages: < 150KB gzipped.
- **TTFB** from CDN-cached pages: < 200ms p75.
- **Interactive-island hydration** must not block content rendering.
- **Image budgets** enforced via build-time linting where practical.

### SEO Strategy

- **Crawlable inventory:** every fighter, every fight, every event, every weight class, every event series gets a unique canonical URL.
- **Server-rendered HTML** with the prediction, key stats, and a one-line summary in the initial response (not behind hydration).
- **Structured data:** `Person` schema for fighters, `Event` / `SportsEvent` schema for fight cards, `SportsTeam`/`Athlete` extensions as appropriate.
- **Internal linking:** dense linking between fighters, fights, events, weight classes — building a coherent topical graph the crawler can traverse.
- **Sitemap + robots.txt** generated and submitted at launch (current site has neither).
- **Meta:** unique titles and descriptions per page, generated from the underlying data (no boilerplate).
- **Open Graph + Twitter Cards** on every page for social shares.
- **Indexable on day one:** target ≥ 90% of inventory indexed by Google within 30 days of launch.

### Accessibility Level

- **Target:** WCAG 2.1 AA across the public site.
- **Keyboard navigation** for all interactive surfaces (comparison, filter, save).
- **Semantic HTML** for stat tables (proper `<table>` markup with headers — not div-grid hacks).
- **Color contrast** on the new branding palette meets AA against background variants.
- **Screen reader support:** charts and visualizations include text-equivalent summaries; ARIA live regions for AI-generated content updates.
- **Reduced-motion** preference respected for chart animations.
- **No accessibility-blocking choices** in the brand refresh (e.g., low-contrast brand colors used only as accents, never as load-bearing text/UI).

### Implementation Considerations

- **Framework choice:** Next.js (already scaffolded in this repo at the latest version) is the working assumption. Final stack decision belongs in the architecture doc.
- **Hosting:** edge-CDN-backed deployment (Vercel-like). Static and ISR pages cached at the edge; database queries hit a regional backend.
- **CI/CD:** preview deploys per branch, performance regressions surfaced in CI (Lighthouse or similar against a fixed set of representative pages).
- **Observability:** Web Vitals collected from real users (RUM), feed into a dashboard with alerts on regression.
- **Out-of-scope for MVP:** native features, CLI surface, offline mode, push notifications, service workers beyond basic asset caching.

## Project Scoping & Phased Development

### MVP Strategy & Philosophy

**Approach:** Hybrid **Experience MVP + Platform MVP**.

- **Experience MVP** because the launch is partly an aesthetic and credibility reset — the current site looks dated and reads as low-effort, and the redesign has to *feel* like a step-change. A scrappy-feeling launch undercuts the prediction surface's trust.
- **Platform MVP** because the long-term moats (CV pipeline, league expansion, custom analytics) all depend on architectural decisions made in MVP — league-agnostic URLs and taxonomy, ingest abstraction, hybrid SSR. MVP must not foreclose any of these.

**What MVP is explicitly NOT optimizing for:** revenue (no premium tier until Growth), maximum feature surface (custom analytics, AI exploration, additional ingest sources all deferred), or coverage breadth (UFC-only at launch).

**Resource Requirements:** TBD pending team-size discussion. Working assumption is a small team (1–2 full-stack engineers, 1 data/ML engineer, 1 designer, possibly part-time). The scope above is sized for that band; if the team is materially smaller, revisit which Growth items move back to MVP for foundation reasons (e.g., basic admin tooling).

### MVP Feature Set (Phase 1)

**Core User Journeys Supported in MVP:** Journeys 1, 3, 4, and 5 (Marcus the fight-week fan, Devon the fighter, Jake the bettor, Priya the data ops engineer). Journey 2 (Sara, returning fan using custom analytics) requires the custom-visualization builder and is therefore a Growth journey — but the baseline trust mechanisms her journey reveals (confidence intervals, calibration display) are MVP, since they protect the prediction surface from day one.

**Must-Have Capabilities (MVP):**

- Ingest pipeline scraping UFCStats; database; 24h freshness; observability and alerting.
- Hybrid SSR architecture with crawlable canonical pages for every fighter, fight, and event.
- Fighter stat comparison (parity-plus on current site).
- Baseline ML fight predictions on every comparison and fight page — meeting the ≥ 5pp over naive baseline bar.
- In-product calibration / confidence-interval display alongside predictions.
- Fresh auth (Google OAuth at minimum).
- "My follows" — save fighters and fights; logged-in home view.
- Public shareable URLs for fighter comparisons.
- Event page listing every fight on a card with per-fight predictions.
- Mobile-first responsive design hitting CWV "Good" thresholds.
- WCAG 2.1 AA baseline.
- New visual identity (logo preserved); refreshed brand system.
- Admin dashboard for ingest jobs (per Journey 5).
- Analytics, RUM, telemetry.

### Post-MVP Features

**Phase 2 (Growth):**

- Additional ingest sources (Bellator, PFL, ONE, Tapology supplement).
- Advanced analytics views — situational splits, cohorts, time-series.
- User-customizable visualizations with save/load (unlocks Journey 2).
- Shareable links for saved custom views.
- AI-native exploration: natural-language queries + generated narrative explanations of matchups.
- Premium tier launch (paywalled deeper data + advanced analytics).
- Personalization: recommended fights, follow-driven home feed.
- Newsletters / fight-week digests.
- Live in-fight data and updates during fight nights.

**Phase 3 (Vision):**

- Computer-vision video ingest pipeline (second ingest source).
- League expansion enabled by CV ingest — regional, amateur, emerging international leagues.
- Public API / data access for third parties.
- Possible native mobile app.

### Risk Mitigation Strategy

**Technical Risks**

- *Primary risk:* the ML model can't clear the 5pp-over-baseline bar by launch — undercutting the hero surface.
  - Mitigation: backtest gating decision is part of the launch checklist; the prediction surface is built so that the in-product honesty layer (confidence, calibration display) protects users even when the model is uncertain. Predictions with insufficient confidence are presented as "no confident pick" rather than forced.
- *Secondary risk:* hybrid SSR + interactive islands turn out to be slow on mobile under real network conditions.
  - Mitigation: CWV targets are enforced in CI from the start; per-page JS budgets are linted; performance regressions block deploys to production.

**Market Risks**

- *Primary risk:* UFCStats changes its HTML, blocks scraping, or asserts ToS.
  - Mitigation: pipeline designed for source-swap from day one. Alternative sources (Tapology, MMA Decisions) are identified as fallback even if not in MVP.
- *Secondary risk:* fans don't trust a free site to deliver real prediction accuracy.
  - Mitigation: calibration tracking and "always show confidence" are policy, not feature flags. Honesty is the trust strategy.

**Resource Risks**

- *Primary risk:* the model + product + data ops scope is too much for the planned team.
  - Mitigation: every Growth item is deliberately deferable. The MVP list above is the smallest set that delivers the new vision and replaces the existing site — anything below that line is "not launching the redesign," not "shipping a leaner MVP."
- *Secondary risk:* ingest reliability degrades because parser maintenance is under-staffed.
  - Mitigation: ingest is observable and alerting from day one (per Journey 5); runbook + regression tests against parser patterns are MVP, not Growth.

## Functional Requirements

### Data Pipeline & Operations

- **FR1** [MVP]: The system ingests fighter, fight, and event data from UFCStats on a scheduled cadence.
- **FR2** [MVP]: New fight results land in the database within 24 hours of the fight ending.
- **FR3** [MVP]: Ingest runs are observable — status, last successful run, and failure history are queryable from an admin dashboard.
- **FR4** [MVP]: Ingest failures trigger alerts to the data operations team.
- **FR5** [MVP]: A data operations engineer can manually re-run a failed ingest for a specific event or date.
- **FR6** [MVP]: A data operations engineer can trigger a selective cache/CDN purge for affected pages following data corrections.
- **FR7** [MVP]: The system maintains an audit log of ingest runs and admin actions.
- **FR8** [Growth]: The system ingests data from additional configured sources beyond UFCStats (Bellator, PFL, ONE, Tapology supplement, etc.).
- **FR9** [Vision]: The system ingests fight statistics extracted from fight video footage via a computer-vision pipeline.
- **FR10** [Vision]: CV-derived statistics are tagged in the database with their provenance and confidence; the product distinguishes "promotion-published" data from "BrawlIQ-derived" data.

### Content Discovery & Navigation

- **FR11** [MVP]: A fan can search for fighters by name from any page.
- **FR12** [MVP]: A fan can browse fighters by weight class, gender, league, and status (active/retired).
- **FR13** [MVP]: A fan can browse upcoming and past events.
- **FR14** [MVP]: Every fighter, fight, event, and weight class has a unique canonical URL.
- **FR15** [MVP]: Every public page is server-rendered and indexable by search engines.
- **FR16** [MVP]: The system publishes a sitemap reflecting all canonical URLs.

### Fighter, Fight & Event Information

- **FR17** [MVP]: A fan can view a fighter's profile containing record, recent results, and key statistics.
- **FR18** [MVP]: A fan can view per-round and situational statistics for a fighter (round-by-round splits, opponent-stance splits, etc.).
- **FR19** [MVP]: A fan can view a side-by-side comparison of any two fighters.
- **FR20** [MVP]: A fan can view an event page listing every fight on the card.
- **FR21** [MVP]: A fan can view a fight page showing the matchup, prediction, and key comparison points.

### Prediction & Trust Layer

- **FR22** [MVP]: A fan can see the ML prediction (probability and method) on every upcoming fight page.
- **FR23** [MVP]: A fan can see the model's confidence interval and historical calibration alongside any prediction.
- **FR24** [MVP]: A fan can see a brief explanation of why the model favors one fighter.
- **FR25** [MVP]: When the model's confidence is below threshold, the system displays "no confident pick" rather than forcing a prediction.
- **FR26** [MVP]: A fan can compare model predictions to actual results for past fights.
- **FR27** [MVP]: The system does not present betting odds, lines, or sportsbook affiliate links anywhere in the product (structural constraint).

### User Accounts & Personalization

- **FR28** [MVP]: A visitor can create an account via Google OAuth.
- **FR29** [MVP]: An authenticated user can sign in and out across sessions and devices.
- **FR30** [MVP]: An authenticated user can follow fighters.
- **FR31** [MVP]: An authenticated user can follow fights and events.
- **FR32** [MVP]: An authenticated user sees a personalized home view showing followed fighters' upcoming fights and recent results.
- **FR33** [Growth]: An authenticated user receives a fight-week digest summarizing followed fighters' upcoming fights.
- **FR34** [Growth]: A fan can subscribe to a premium tier.
- **FR35** [Growth]: A premium user has access to gated data and advanced analytics not available on the free tier.

### Sharing & Public Views

- **FR36** [MVP]: A fan can share a fighter comparison via a public URL viewable without an account.
- **FR37** [Growth]: An authenticated user can share a saved custom analytics view via a public URL viewable without an account.
- **FR38** [Vision]: A developer or partner can query BrawlIQ data via a public, documented API.

### Customization & AI Exploration

- **FR39** [Growth]: An authenticated user can build a custom analytics view filtering by attributes such as opponent stance, weight class, era, round, and time-window.
- **FR40** [Growth]: An authenticated user can save, name, and revisit custom analytics views.
- **FR41** [Growth]: An authenticated user can ask a natural-language question of the data and receive an answer grounded in the database.
- **FR42** [Growth]: An authenticated user can request a narrative explanation of a matchup or prediction; the system refuses to generate when supporting data is insufficient.

## Non-Functional Requirements

### Performance

- **NFR-P1**: Top page templates (homepage, fighter, fight, event) meet Core Web Vitals "Good" thresholds at p75 mobile: LCP < 2.5s, INP < 200ms, CLS < 0.1.
- **NFR-P2**: First-load JavaScript on SEO-critical pages does not exceed 150KB gzipped.
- **NFR-P3**: TTFB from CDN-cached pages is < 200ms p75.
- **NFR-P4**: ML prediction rendering on a fighter comparison or fight page occurs within 500ms p95 of page-interactive.
- **NFR-P5**: Performance regressions below the above thresholds block deployment to production.

### Security

- **NFR-S1**: All traffic uses HTTPS; HTTP requests redirect to HTTPS.
- **NFR-S2**: User credentials are never stored by BrawlIQ; authentication is delegated to OAuth providers.
- **NFR-S3**: Session tokens are stored in HTTP-only, Secure, SameSite-strict cookies.
- **NFR-S4**: Data is encrypted in transit (TLS 1.2+) and at rest (database-level encryption).
- **NFR-S5**: Admin and data-operations functionality is gated by role-based authorization; no public route exposes admin capabilities.
- **NFR-S6**: The system follows OWASP Top 10 mitigations as a baseline (XSS, SQLi, CSRF, etc.).
- **NFR-S7**: Secrets (API keys, DB credentials, OAuth client secrets) are managed via a secrets manager, never committed to source.
- **NFR-S8**: When the premium tier launches, payment processing is delegated to a PCI-DSS compliant processor (e.g., Stripe); BrawlIQ does not store card data.

### Scalability

- **NFR-SC1**: The system supports a 10× traffic spike on fight nights relative to weekly baseline without serving errors or exceeding p95 latency targets.
- **NFR-SC2**: Read-heavy traffic is absorbed by edge CDN caching of canonical fighter/fight/event pages; the origin scales horizontally for cache misses.
- **NFR-SC3**: The system supports growth to 100K MAU on launch infrastructure without architectural rewrite.
- **NFR-SC4**: The database schema supports league-agnostic data — adding a new league does not require schema migration.

### Reliability & Availability

- **NFR-R1**: The production system achieves 99.5% monthly uptime, measured by external monitoring.
- **NFR-R2**: Ingest scheduled runs achieve ≥ 99% first-attempt success across a rolling 30-day window.
- **NFR-R3**: Critical user paths (fighter view, fight view, comparison) degrade gracefully when the ML prediction service is unavailable — pages still render with last-known data and a "prediction temporarily unavailable" placeholder.
- **NFR-R4**: Cache misses do not cascade into origin overload — origin requests are coalesced per cache key.
- **NFR-R5**: Recovery time objective (RTO) for a complete outage is < 4 hours.

### Accessibility

- **NFR-A1**: Public site meets WCAG 2.1 AA across all primary page templates.
- **NFR-A2**: Keyboard navigation operates all interactive surfaces (comparison, filter, save, custom views).
- **NFR-A3**: Color contrast meets AA against background variants on all load-bearing text and UI elements.
- **NFR-A4**: Charts and visualizations provide text-equivalent summaries accessible to screen readers.
- **NFR-A5**: Reduced-motion user preference is respected for animated content.

### Privacy & Compliance

- **NFR-PR1**: The system complies with GDPR for users in scope: cookie consent, data export on request, account deletion on request.
- **NFR-PR2**: The system complies with CCPA for users in scope.
- **NFR-PR3**: Personal data collected is limited to what is required for service operation (email, display name, OAuth subject identifier, follows list).
- **NFR-PR4**: Cookie consent is explicit and granular (essential vs analytics vs marketing).
- **NFR-PR5**: A privacy policy and terms of service are published and linked from every page.

### Observability

- **NFR-O1**: Core Web Vitals are collected from real users (RUM) and visible on an internal dashboard.
- **NFR-O2**: Funnel events (landing → prediction view → account creation → first follow) are tracked and visible on an internal dashboard.
- **NFR-O3**: Ingest job status, latency, and failure history are visible on an internal dashboard with alerting.
- **NFR-O4**: Application errors (frontend and backend) are captured to a centralized error tracking system.
- **NFR-O5**: Logs and metrics retain ≥ 30 days of history for incident investigation.

### Integration

- **NFR-I1**: Authentication integrates with Google OAuth at MVP; additional providers (Apple, Email) may be added in Growth.
- **NFR-I2**: Data ingest integrates with UFCStats at MVP behind a source abstraction that allows additional sources to be added without changes to downstream consumers.
- **NFR-I3**: Payment integration (Growth) uses a PCI-DSS compliant processor; webhook handling is idempotent.
- **NFR-I4**: Email delivery (Growth, for digests) uses a transactional email provider with bounce/complaint handling.
