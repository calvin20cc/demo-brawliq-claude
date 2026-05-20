# Project Scoping & Phased Development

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
