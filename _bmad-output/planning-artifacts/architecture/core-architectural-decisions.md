# Core Architectural Decisions

### Decision Priority Analysis

**Already decided (Step 3 starter):**

- Frontend: Next.js 16.2.6 + Tailwind v4 + shadcn/ui (scaffolded)
- ML service: Python FastAPI
- Ingest worker: Python with `httpx` + `selectolax`
- DB + Auth + Storage: Supabase / Postgres
- ORM: Drizzle
- Testing: Vitest + Playwright
- Observability: Sentry + Vercel Analytics

**Decisions formalized in this step:** data validation strategy, schema migration tool, session token storage, RBAC for admin, API patterns between services, frontend state management, URL scheme, CI/CD pipeline shape.

### Data Architecture

| Decision | Choice | Rationale |
|---|---|---|
| DB engine | PostgreSQL 16+ (Supabase-managed) | Relational shape fits fighters↔fights joins; full SQL; tooling maturity |
| Schema migrations | `drizzle-kit` migrations in repo, applied via CI | Versioned, reviewable; works in dev + prod equally |
| Schema posture | League-agnostic from day one; `data_source` column on every fact table | Anticipates Bellator/PFL (Growth) and CV-derived rows (Vision); enables provenance tagging per FR10 |
| Data validation | Pydantic v2 at Python boundaries (ingest, ML); Zod at TS boundaries (Route Handlers, Server Actions) | Validate at every system edge; never trust upstream |
| Caching strategy | Vercel edge CDN + Next.js ISR (page-level); no Redis or in-app cache in MVP | Read-heavy site, infrequent writes, ISR fits naturally; defer Redis until proven necessary |
| Cache invalidation | `revalidatePath` and `revalidateTag` called from a signed `/api/revalidate` endpoint after ingest runs | Selective purge per FR6 and Journey 5 |
| Raw scrape archive | Supabase Storage at `raw-scrapes/{source}/{date}/{url-hash}.html`, 90-day retention (indefinite for events) | Parser-repair-without-rescrape; audit trail; legal-defensibility |

### Authentication & Security

| Decision | Choice | Rationale |
|---|---|---|
| Auth provider | Supabase Auth (Google OAuth at MVP; Apple/Email in Growth) | Delegated identity (NFR-S2); single integration; satisfies FR28 / NFR-I1 |
| Session storage | Supabase-issued JWT in HTTP-only, Secure, SameSite=Strict cookies | Satisfies NFR-S3; no client-side token exposure |
| Authorization model | Postgres Row-Level Security for user-scoped data (follows, saved views); custom JWT claim `role=admin` for admin routes | RLS enforces at DB layer — defense in depth |
| Admin gating | Next.js middleware checks JWT `role` claim → redirects non-admins; Supabase RLS blocks admin tables independently | Belt-and-braces; UI gate + data-layer gate |
| Secrets management | Vercel env vars (frontend); Doppler or Railway env vars (Python services); Supabase service-role key only in server contexts, never bundled to client | NFR-S7 satisfied |
| CORS | Tight per-environment allowlist on the ML service and any standalone API | No `*`; specific origins per env |
| CSRF | Next.js Server Actions handle CSRF natively via origin checks; Route Handlers rely on SameSite=Strict cookies | NFR-S6 (OWASP) |
| Rate limiting | Vercel edge middleware for the public site; Supabase has built-in rate limits on auth; standalone API service uses `slowapi` (FastAPI) | Prevents abuse; baseline DDoS protection |

### API & Communication Patterns

| Decision | Choice | Rationale |
|---|---|---|
| Web ↔ DB | Next.js Server Components read directly via Supabase JS client + Drizzle; Server Actions mutate via the same path | Eliminates an HTTP hop for SSR-fast pages |
| Web ↔ ML service | REST/JSON over HTTPS, narrow surface: `POST /predict`, `GET /predict?fight_id=`, `GET /calibration?weight_class=` | Simple, stable, easy to mock for tests |
| Web ↔ Ingest worker | No direct comms. Ingest writes to DB; web reads from DB. Ingest pings `/api/revalidate` on completion | Loose coupling; ingest doesn't need to know about web pages |
| ML service ↔ Ingest | ML service subscribes to Supabase webhook (`fights INSERT/UPDATE`) and generates predictions; poll-loop with `last_processed_id` as fallback | Webhook preferred; poll for resilience |
| API documentation | FastAPI's auto-generated OpenAPI for ML service and (Vision) public API; Drizzle types serve as documentation for internal queries | Spec lives with code; never goes stale |
| Error handling | Problem Details JSON format (RFC 7807) on all API error responses; uniform `{ type, title, status, detail }` shape | Predictable client handling; standardized |
| Versioning | Service URLs versioned (`/v1/predict`) from launch; reserves v2 path for breaking changes | Cheap insurance, enables incremental upgrades |
| Public API (Vision) | OpenAPI-documented REST behind API-key auth; rate-limited per key | FR38; modeled on Stripe/GitHub conventions |

### Frontend Architecture

| Decision | Choice | Rationale |
|---|---|---|
| Rendering | React Server Components by default; `"use client"` only on interactive islands | NFR-P1 + NFR-P2; minimizes JS to ship |
| State management | Server state via RSC; client state via React hooks; cross-component client state via Zustand (~3KB) | No Redux, no Recoil; Zustand sized for our needs |
| Server-state caching (client) | React Query / TanStack Query for client-fetched data (search suggestions, infinite lists) | Best-in-class caching, refetching, mutations |
| URL is source of truth | Filters, comparison selections, viewing state encoded in URL params | UX Step 12 "no deep-link breaks"; FR36/37 shareable URLs |
| Canonical URL scheme | `/[league]/fighter/[slug]` · `/[league]/event/[date-slug]` · `/[league]/fight/[event-slug]/[matchup-slug]` · `/compare/[league]/[fighter-a]/[fighter-b]` · `/home` (authenticated) · `/admin/*` (gated) | Stable, hierarchical, SEO-friendly; league-agnostic |
| Theming | CSS custom properties driven by Tailwind tokens; `next-themes` for dark/light mode; dark is default | UX Step 8 |
| Forms | React Hook Form for the few forms we have (custom-view naming, search); Zod for validation schemas | Standard pairing; works well with Server Actions |
| Performance gates | Lighthouse CI in PRs blocks regressions below CWV "Good" (NFR-P5); `@next/bundle-analyzer` reports on every PR | Forcing function |

### Infrastructure & Deployment

| Decision | Choice | Rationale |
|---|---|---|
| Frontend hosting | Vercel (Production + Preview deploys per PR) | Native Next.js; edge CDN; analytics + speed insights integrated |
| Python services hosting | Railway (preferred) or Fly.io — Docker-based deploys | Cheap, simple, no Kubernetes overhead |
| DB + Auth + Storage | Supabase (Pro tier when traffic warrants) | Single managed surface |
| Scheduled jobs | GitHub Actions cron for daily ingest (MVP); migrate to Railway cron when sub-hourly windows are needed | Free, observable, simple |
| Domain & DNS | Vercel-managed DNS for `brawliq.com`; subdomain `api.brawliq.com` to ML service (Growth) | Standard |
| Environments | local · preview (per PR) · staging (long-running pre-prod branch) · production | Standard four-tier |
| CI/CD | GitHub Actions: lint + typecheck + Vitest + axe-core per PR; Playwright + Lighthouse nightly + pre-deploy; Vercel auto-deploys on merge to main; Python services build → push Docker → Railway/Fly deploys on tag | Automated, fast, gates the quality-bar NFRs |
| Monitoring & alerting | Sentry (FE + BE errors), Vercel Analytics + Speed Insights (RUM), Supabase Dashboard (DB metrics), Railway logs (BE); Slack alerts via Sentry integration | NFR-O1–O5 satisfied |
| Scaling strategy | Vercel and Supabase auto-scale; Railway/Fly autoscale Python services; CDN absorbs 10× fight-night spikes via ISR caching (NFR-SC1) | Reads dominate; cache absorbs most traffic |
| Disaster recovery | Supabase point-in-time recovery (30-day window on Pro); raw scrape archive in Storage as secondary source-of-truth | 4-hour RTO target met (NFR-R5) |

### Decision Impact Analysis

**Implementation Sequence:**

1. Database schema (Drizzle schema in repo; first migration applied to Supabase).
2. Ingest worker MVP (UFCStats scraper, lands data in canonical tables).
3. Page templates (web) rendered from DB — static + SEO-ready.
4. Auth + Follow system (Supabase Auth + `users`, `follows` tables, home view).
5. ML prediction service (initial model trained on UFC backtests; `/predict` endpoint; calibration tracking).
6. Cache invalidation pipeline (`/api/revalidate` route handler; ingest worker calls on completion).
7. Admin dashboard (Journey 5 surface — ingest status, manual re-run, selective cache purge).
8. Component playground + visual regression (Storybook with UX Step 11 components).

**Cross-Component Dependencies:**

- Predictions require fight data → ingest before ML (1 → 2 → 5).
- Page templates require schema → tightly coupled with ingest output (1 ↔ 2 ↔ 3).
- Follow system requires auth (4 before home-view personalization).
- Cache invalidation makes ingest visible (6 before "freshness" guarantees).

### Deferred to Post-MVP

- Redis or in-app caching layer — defer until we observe a real cache-miss problem
- Standalone backend API service — defer until ML or future API/mobile demands it
- Public API gateway — Vision tier
- Multi-region deployment — Vision tier (single region fine for 100K MAU)
- Real-time / live in-fight features — Growth tier
