# Project Context Analysis

### Requirements Overview

**Functional Requirements.** 42 FRs across 7 capability areas: Data Pipeline & Operations, Content Discovery & Navigation, Fighter/Fight/Event Information, Prediction & Trust Layer, User Accounts & Personalization, Sharing & Public Views, and Customization & AI Exploration. Phase-tagged across MVP / Growth / Vision.

**Non-Functional Requirements.** ~35 NFRs across Performance, Security, Scalability, Reliability, Accessibility, Privacy, Observability, and Integration. Load-bearing constraints: CWV "Good" at p75 mobile, <150KB first-load JS, ≤500ms p95 ML prediction render, 24h ingest freshness, 10× fight-night traffic spike absorption, 99.5% monthly uptime, WCAG 2.1 AA.

**Scale & Complexity.**

- Domain complexity: low (no regulated surface).
- Technical complexity: medium (ML predictions, user-customizable visualizations, planned CV pipeline).
- Primary domain: full-stack web app with peer services (web/SSR, backend API, ML service, ingest worker).
- Architectural components: ~6–8 services in MVP, growing to ~14+ by Vision.

### Technical Constraints & Dependencies

- TLS 1.2+ everywhere; OAuth-delegated auth (Google MVP); session tokens in HTTP-only Secure cookies; secrets via secrets manager (NFR-S1–S7).
- PCI-DSS via processor (Growth) — BrawlIQ stores no card data (NFR-S8).
- 99.5% uptime; 4-hour RTO; ≥30 days log/metric retention (NFR-R1, R5, O5).
- UFCStats ingest is operationally accepted but legally grey; source-swap must be possible without downstream refactor (NFR-I2).
- Browser matrix: latest 2 majors of Chrome/Safari/Firefox/Edge; Safari 16+.
- Frontend stack already scaffolded: Next.js, Tailwind v4, shadcn/ui; Recharts (MVP) + Visx (Growth) for visualization.
- No real-time / no live in-fight data in MVP; 24h freshness acceptable.

### Cross-Cutting Concerns Identified

- **Data source abstraction** — ingest is plugin-shaped; UFCStats is one implementation; future sources (Bellator/PFL/ONE) and the CV pipeline reuse the same interface.
- **League-agnostic taxonomy** — every row carries a `league` field; URLs pattern as `/{league}/fighter/{slug}`; nothing UFC-hardcoded.
- **Cache invalidation** — keyed off ingest events; admin selective purge; mass-purge guarded.
- **Auth/identity propagation** — single OAuth+session model used across web, API, admin; RBAC for admin.
- **Model service contract** — stable API as model changes; graceful degradation when unavailable; calibration exposed with every prediction.
- **Observability & alerting** — Web Vitals RUM, ingest job status, application errors, prediction service health all visible in one operations view (per UX Journey 5).
- **Gambling-free architecture** — no sportsbook SDKs / affiliates / odds APIs anywhere in the dependency graph; a durable structural choice.
- **AI grounding** (Growth) — NL queries and narrative generation retrieve from the canonical DB before generation; refuse on insufficient grounding.
