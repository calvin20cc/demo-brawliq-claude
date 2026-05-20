---
stepsCompleted:
  - step-01-init
  - step-02-context
  - step-03-starter
  - step-04-decisions
  - step-05-patterns
  - step-06-structure
  - step-07-validation
  - step-08-complete
status: complete
lastStep: 8
completedAt: 2026-05-20
inputDocuments:
  - _bmad-output/planning-artifacts/prd.md
  - _bmad-output/planning-artifacts/ux-design-specification.md
workflowType: 'architecture'
project_name: 'demo-brawliq-claude'
user_name: 'Calvin'
date: '2026-05-19'
---

# Architecture Decision Document - demo-brawliq-claude

**Author:** Calvin
**Date:** 2026-05-19

_This document builds collaboratively through step-by-step discovery. Sections are appended as we work through each architectural decision together._

## Project Context Analysis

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

## Starter Template Evaluation

### Primary Technology Domain

Full-stack web app with peer services: web (Next.js, SSR), backend API (Next.js Route Handlers MVP / standalone API Growth+), ML prediction service (Python FastAPI), ingest worker (Python), database & auth (Supabase / Postgres), and admin dashboard (Next.js route group with RBAC).

### Selected Starter & Foundation Choices

#### Frontend — Next.js 16.2.6 (already scaffolded)

```bash
npx create-next-app@latest . --ts --tailwind --eslint --app \
  --no-src-dir --import-alias "@/*" --use-npm
```

Decides for us: TypeScript, ESLint 9, App Router, Turbopack, Tailwind v4, React Server Components default, Next.js Image / Font / Metadata APIs.

Added on top: `shadcn/ui` (via CLI), `next-themes`, `lucide-react`.

#### Backend (MVP)

Next.js Route Handlers + Server Actions. A standalone backend API service is deferred to Growth unless the ML service contract demands it sooner.

#### ML Prediction Service

Python 3.12+ with FastAPI, Pydantic v2, Uvicorn. Separate process, independently deployable; the web degrades gracefully when this service is unavailable (NFR-R3). Sets up cleanly for the CV pipeline in Vision tier.

#### Ingest Worker

Python, same project shape as the ML service. Uses `httpx` + `selectolax` for HTTP-and-parse (with Playwright kept as a fallback for JS-rendered content). Pydantic v2 for typed records. Scheduled via GitHub Actions cron in MVP.

#### Database & Auth — Supabase (Postgres + Auth + Storage)

- Managed Postgres with point-in-time recovery
- Auth with Google OAuth built-in (NFR-S2, NFR-I1, FR28)
- Row-Level Security available (future-proofs us)
- Storage for fighter portraits, event assets, and archived raw scrape HTML
- Built-in admin UI for inspecting data without building one

Fallback if Supabase is rejected: Neon (serverless Postgres) + Auth.js + AWS S3.

#### ORM — Drizzle ORM

With `drizzle-kit` for migrations. TypeScript-first, edge-compatible, lighter than Prisma. Alternative: Prisma if pre-existing familiarity.

### Supporting Tooling

| Concern | Choice |
|---|---|
| Unit/component testing | Vitest + Testing Library |
| E2E testing | Playwright |
| Component playground | Storybook (or Ladle) with visual regression |
| CI/CD | GitHub Actions; Vercel auto-deploy; Lighthouse CI gates CWV |
| Frontend hosting | Vercel |
| Python services hosting | Railway or Fly.io |
| Error tracking | Sentry |
| RUM / Web Vitals | Vercel Analytics + Speed Insights |
| Secrets | Vercel env vars (FE), Doppler or Railway env vars (BE) |

### Rationale

A small-team launch needs the smallest viable surface that doesn't foreclose the Vision-tier architecture. The chosen foundation:

- **Reuses what already exists** (Next.js scaffold, Tailwind, shadcn/ui).
- **Splits services along language boundaries** (TypeScript for web; Python for ML and ingest) — language-appropriate ecosystems on each side.
- **Bundles infra concerns into Supabase** so we don't spend MVP budget wiring auth/Postgres/storage separately.
- **Keeps the backend API layer minimal** until standalone services demand it; defers complexity to when it pays off (Growth/Vision).
- **Stays open** — no choice locks us into a particular hosting or database provider; Supabase is replaceable with Postgres-elsewhere, Vercel is replaceable with self-hosted Next.js.

**Note:** Project initialization with `create-next-app` was already done as the first implementation story at session start; the architecture takes this as a completed precondition.

## Core Architectural Decisions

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

## Implementation Patterns & Consistency Rules

### Naming Conventions

#### Database (PostgreSQL via Supabase)

- **Tables:** `snake_case`, plural — `fighters`, `fights`, `events`, `rounds`, `predictions`.
- **Columns:** `snake_case` — `fighter_id`, `created_at`, `is_active`, `data_source`.
- **Primary keys:** `id` (UUID v7 where supported, else v4 — time-ordered helps query patterns).
- **Foreign keys:** `{referenced_table_singular}_id` — `fighter_id`, `event_id`.
- **Junction tables:** alphabetical — `fighter_follows`, not `follows_fighters`.
- **Timestamps:** `created_at`, `updated_at` of type `timestamptz`, default `now()`; updated by trigger.
- **Soft deletes:** `deleted_at timestamptz NULL`; partial unique indexes account for it.
- **Indexes:** `idx_{table}_{column[_column]}` — `idx_fighters_slug`, `idx_fights_event_id_fighter_a_id`.
- **Enums:** Postgres native `CREATE TYPE` for stable enums; never stringly-typed columns.

#### API

- **REST paths:** `/v1/{resource}` plural — `/v1/fighters`, `/v1/fights/{id}/predictions`.
- **Path parameters:** `{id}` (RFC 6570 style), not `:id`.
- **Query parameters:** `camelCase` — `?weightClass=145&limit=20`.
- **HTTP methods:** standard REST. No `200` with `success: false`.
- **Status codes:** `200`, `201`, `204`, `400`, `401`, `403`, `404`, `409`, `422`, `429`, `500` used per spec.
- **Headers:** lowercase — `authorization`, `content-type`, `idempotency-key`, `x-request-id`.

#### TypeScript / React code

- **Component files:** `PascalCase.tsx` — `FighterCard.tsx`.
- **Non-component files:** `kebab-case.ts` — `format-record.ts`, `use-fighter.ts`.
- **Next.js convention files:** `page.tsx`, `layout.tsx`, `loading.tsx`, `error.tsx`, `route.ts`, `actions.ts`, `middleware.ts` — verbatim.
- **Components:** `PascalCase`. **Functions / variables:** `camelCase`. **Constants:** `SCREAMING_SNAKE_CASE`.
- **Types / interfaces:** `PascalCase`, no `I` prefix.
- **Booleans:** prefix `is/has/can/should`. **Hooks:** prefix `use`. **Event handlers:** prop `on{Event}`, internal `handle{Event}`.

#### Python code

- **Files / functions / variables:** `snake_case`. **Classes:** `PascalCase`. **Constants:** `SCREAMING_SNAKE_CASE`.
- **Pydantic models:** `PascalCase` matching the schema entity — `Fighter`, `Fight`, `PredictionRequest`.

### Structure Patterns

#### Project Organization

```
demo-brawliq-claude/
├── app/                          # Next.js App Router
│   ├── (marketing)/             # Public marketing route group
│   ├── [league]/                # League-scoped product pages
│   │   ├── fighter/[slug]/
│   │   ├── event/[date-slug]/
│   │   └── fight/[event-slug]/[matchup-slug]/
│   ├── compare/[league]/[fighterA]/[fighterB]/
│   ├── home/                    # Authenticated home view
│   ├── admin/                   # RBAC-gated admin dashboard
│   ├── api/                     # Route Handlers
│   ├── components/
│   │   ├── ui/                  # shadcn/ui (copy-paste, customized)
│   │   ├── atomic/              # PredictionBar, StatRow, FollowButton
│   │   ├── composite/           # FightHero, ComparisonView
│   │   └── templates/           # Page-level compositions
│   ├── lib/
│   │   ├── db/                  # Drizzle schema + queries
│   │   ├── auth/                # Supabase server/client helpers
│   │   ├── ml/                  # ML service client
│   │   └── utils/               # Pure utilities
│   ├── hooks/                   # Custom React hooks
│   └── styles/                  # globals.css, theme tokens
├── packages/
│   ├── ingest/                  # Python ingest worker
│   └── ml-service/              # Python FastAPI ML service
├── supabase/
│   ├── migrations/              # Drizzle-generated SQL migrations
│   └── seed.sql
├── tests/
│   └── e2e/                     # Playwright specs
├── .github/workflows/           # CI + scheduled ingest
└── _bmad-output/                # Planning artifacts
```

#### File Structure Rules

- **Component co-location.** Sub-components used by only one feature live next to their parent; truly shared atomic components live in `app/components/atomic/`.
- **Tests are co-located** for units (`FighterCard.test.tsx`); E2E in `tests/e2e/`.
- **No `src/` directory** (scaffold used `--no-src-dir`); everything at `app/`.
- **Config at root.** `next.config.ts`, `tailwind.config.ts`, `tsconfig.json`, `eslint.config.mjs`, `postcss.config.mjs`, `.editorconfig`.
- **Server-only utilities** named `*.server.ts` or marked `"server-only"`; client-only in `*.client.ts` or `"use client"`.

### Format Patterns

#### API Response Formats

- **Success responses are unwrapped.** No `{ data: ... }` envelope; resource shape returned directly.
- **Pagination:** cursor-based `{ data: [...], nextCursor: string | null }`.
- **Errors follow RFC 7807** (Problem Details): `{ type, title, status, detail, instance? }` plus optional `errors: [{ path, message }]` for validation.
- **Idempotency:** mutations accept `idempotency-key` header; key valid for 24h.

#### Data Formats

- **JSON field naming over the wire:** `camelCase`. DB stays `snake_case`; translation happens at the I/O layer (Pydantic `alias_generator=to_camel`).
- **Dates:** ISO 8601 strings with timezone. Never Unix timestamps. Never naive datetimes.
- **Booleans:** `true` / `false`. Never `0`/`1`.
- **Nulls:** explicit `null` for known-absent values; omit optional fields.
- **IDs:** UUID strings.

### Communication Patterns

#### Service-to-service

- **No event bus in MVP.** HTTP + Supabase webhooks for cross-service comms.
- **Request tracing:** every cross-service call carries `x-request-id` (UUID v7). Sentry and logs propagate it.
- **Retries:** idempotent operations retry with exponential backoff (max 3); non-idempotent retry only on connection failures.

#### State Management (frontend)

- **Server state:** RSC + Next.js fetch caching for SSR; React Query for client-fetched data.
- **Client state:** `useState`/`useReducer` for local; Zustand for cross-component.
- **URL state:** filters and viewing state encoded in search params; read via `useSearchParams`.
- **Updates are immutable.** Action naming in Zustand: `set{Thing}`, `toggle{Thing}`, `clear{Thing}`.

### Process Patterns

#### Error Handling

- **Server side (Next.js):** errors handled by `error.tsx` route boundaries; Route Handlers throw → formatted to RFC 7807.
- **Client side:** React Error Boundaries per major surface plus a root fallback.
- **Python services:** FastAPI exception handlers convert exceptions to RFC 7807. Domain errors are typed exceptions.
- **User-facing messages:** generic message plus request ID for correlation; never expose stack traces.
- **Logging vs user message:** separate concerns — always log full context, surface friendly text.

#### Loading States

- **Route-level:** `loading.tsx` for instant page-skeleton.
- **Component-level:** `<Suspense>` boundaries with skeleton fallbacks matching final layout.
- **Client interactions:** optimistic UI — toggle visible state immediately, revert on error.
- **Spinners only for action buttons** (mutations); never for content surfaces (use skeletons).

#### Authentication Flow

- Server Component / Server Action calls `getSession()`; throws `redirect` to OAuth if anonymous.
- After OAuth: redirect back to originating page via `?next=...` query param; never a generic "welcome."
- Admin gating in Next.js middleware checks JWT `role` claim before allowing `/admin/*` access.

#### Validation

- **Single source of truth per type.** A Zod schema is defined once and reused by Server Actions, Route Handlers, and client forms (via React Hook Form). Mirrored in Pydantic on Python services.
- **"Parse, don't validate."** Convert raw input into typed value at every boundary.
- **Timing.** Server validates before any DB call. Client forms validate on blur first, live thereafter.

#### Logging

- **Format:** structured JSON, one event per line.
- **Required fields:** `timestamp` (ISO 8601), `level`, `message`, `service`, `request_id`, plus context.
- **Levels:** `debug` · `info` · `warn` · `error`.
- **No PII.** User IDs only — never emails, names, or content. Sentry breadcrumbs follow the same rule.

### Enforcement Guidelines

**All contributors (human or AI) MUST:**

- Run `pnpm lint && pnpm typecheck` (or equivalent) before submitting code.
- Use Drizzle schema as the source of truth for DB shape — never write raw SQL DDL outside migrations.
- Reference this document and `CONTRIBUTING.md` for conventions; propose additions rather than improvise.
- Co-locate tests with implementation (units); keep E2E in `tests/e2e/`.

**Tooling enforces conventions:**

- `.editorconfig` — line endings, indentation.
- ESLint (Next.js + TypeScript-strict) — TS conventions, import order, hooks rules.
- Ruff + Black + mypy — Python conventions and types.
- Drizzle schema — DB naming.
- Prettier (or Biome) — formatting.
- lefthook or husky pre-commit — lint + format on staged files.
- CI runs full lint + typecheck + tests on every PR; failures block merge.

### Pattern Examples

**Good examples:**

```typescript
// app/components/atomic/PredictionBar.tsx
import { cn } from "@/lib/utils";

export interface PredictionBarProps {
  probability: number;
  isFavored: boolean;
  confidenceWidthPct?: number;
}

export function PredictionBar({ probability, isFavored, confidenceWidthPct }: PredictionBarProps) {
  return <div className={cn("h-1 rounded", isFavored && "bg-brand-gold")} />;
}
```

```python
# packages/ingest/ingest/parsers/ufcstats.py
from pydantic import BaseModel

class ParsedFight(BaseModel):
    event_id: str
    fighter_a_slug: str
    fighter_b_slug: str
    scheduled_rounds: int
    weight_class: str

def parse_fight_row(html: bytes) -> ParsedFight: ...
```

```sql
CREATE TABLE fighters (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  league_id UUID NOT NULL REFERENCES leagues(id),
  slug TEXT NOT NULL,
  full_name TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  data_source TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX idx_fighters_league_slug ON fighters(league_id, slug);
```

**Anti-patterns to avoid:**

- `prediction-bar.tsx` (kebab-case for a component file)
- `interface IFighter { ... }` (I-prefix)
- `const followed = true;` (boolean without `is/has/can` prefix)
- `useStore.setState({ type: "TOGGLE_FOLLOW" })` (Redux-style dispatch in Zustand)
- `def parseUFCStatsFightRow(html):` (camelCase function in Python)
- `CREATE TABLE Fighter (Id UUID, fullName TEXT)` (singular table, camelCase columns)

## Project Structure & Boundaries

### Complete Project Directory Structure

```
demo-brawliq-claude/
├── README.md
├── CLAUDE.md
├── AGENTS.md
├── CONTRIBUTING.md                    # Conventions; points at this doc
├── package.json
├── pnpm-lock.yaml
├── pnpm-workspace.yaml                # monorepo packages: packages/*
├── tsconfig.json
├── tsconfig.base.json
├── next.config.ts
├── tailwind.config.ts
├── postcss.config.mjs
├── eslint.config.mjs
├── biome.json
├── .editorconfig
├── .env.example
├── .env.local                         # gitignored
├── .gitignore
├── lefthook.yml                       # pre-commit hooks
├── drizzle.config.ts
├── playwright.config.ts
├── vitest.config.ts
│
├── .github/
│   └── workflows/
│       ├── ci.yml                     # lint + typecheck + test on PR
│       ├── lighthouse.yml             # CWV regression check
│       ├── e2e.yml                    # Playwright nightly + pre-deploy
│       ├── deploy-ingest.yml          # Build/deploy ingest worker
│       ├── deploy-ml.yml              # Build/deploy ML service
│       └── cron-ingest-daily.yml      # Scheduled UFCStats ingest
│
├── app/                               # Next.js App Router
│   ├── layout.tsx
│   ├── page.tsx                       # Unauthenticated marketing home
│   ├── error.tsx
│   ├── not-found.tsx
│   ├── globals.css
│   ├── middleware.ts                  # Auth + admin gating + rate limiting
│   ├── robots.ts
│   ├── sitemap.ts                     # FR16
│   │
│   ├── (marketing)/
│   │   ├── about/page.tsx
│   │   ├── methodology/page.tsx
│   │   ├── privacy/page.tsx
│   │   └── terms/page.tsx
│   │
│   ├── [league]/                      # FR14
│   │   ├── page.tsx
│   │   ├── fighter/
│   │   │   ├── page.tsx               # FR11, FR12
│   │   │   └── [slug]/
│   │   │       ├── page.tsx           # FR17, FR18
│   │   │       └── loading.tsx
│   │   ├── event/
│   │   │   ├── page.tsx               # FR13
│   │   │   └── [date-slug]/
│   │   │       ├── page.tsx           # FR20
│   │   │       └── loading.tsx
│   │   └── fight/
│   │       └── [event-slug]/
│   │           └── [matchup-slug]/
│   │               ├── page.tsx       # FR21, FR22-26
│   │               └── loading.tsx
│   │
│   ├── compare/
│   │   └── [league]/[fighterA]/[fighterB]/
│   │       └── page.tsx               # FR19, FR36
│   │
│   ├── home/                          # FR32
│   │   ├── page.tsx
│   │   └── loading.tsx
│   ├── search/
│   │   └── page.tsx
│   │
│   ├── admin/                         # RBAC-gated
│   │   ├── layout.tsx
│   │   ├── page.tsx
│   │   ├── ingest/page.tsx            # Journey 5, FR3-7
│   │   ├── audit/page.tsx             # FR7
│   │   └── cache/page.tsx             # FR6
│   │
│   ├── api/
│   │   ├── revalidate/route.ts
│   │   ├── ml/predict/route.ts
│   │   ├── follows/route.ts           # FR30, FR31
│   │   └── search/suggestions/route.ts
│   │
│   ├── auth/
│   │   ├── callback/route.ts
│   │   └── signout/route.ts
│   │
│   ├── actions/
│   │   ├── follow.ts
│   │   ├── share.ts
│   │   └── admin.ts
│   │
│   ├── components/
│   │   ├── ui/                        # shadcn/ui (themed)
│   │   ├── atomic/                    # UX Step 11 atoms
│   │   │   ├── PredictionBar.tsx
│   │   │   ├── PredictionWhy.tsx
│   │   │   ├── CalibrationLine.tsx
│   │   │   ├── StatRow.tsx
│   │   │   ├── StatGrid.tsx
│   │   │   ├── FollowButton.tsx
│   │   │   ├── FighterAvatar.tsx
│   │   │   ├── ProbabilityBadge.tsx
│   │   │   ├── NoConfidentPick.tsx
│   │   │   └── ShareableLinkCopy.tsx
│   │   ├── composite/
│   │   │   ├── FighterCard.tsx
│   │   │   ├── FightCard.tsx
│   │   │   ├── EventCard.tsx
│   │   │   ├── FightHero.tsx
│   │   │   ├── ComparisonView.tsx
│   │   │   ├── PerRoundTimeline.tsx
│   │   │   ├── SituationalSplits.tsx
│   │   │   └── AdminJobStatus.tsx
│   │   ├── templates/
│   │   │   ├── FighterPageTemplate.tsx
│   │   │   ├── FightPageTemplate.tsx
│   │   │   ├── EventPageTemplate.tsx
│   │   │   └── HomeViewTemplate.tsx
│   │   ├── nav/
│   │   │   ├── TopNav.tsx
│   │   │   ├── BottomTabBar.tsx
│   │   │   └── SearchCommandMenu.tsx
│   │   └── theme/
│   │       └── ThemeProvider.tsx
│   │
│   ├── lib/
│   │   ├── db/
│   │   │   ├── schema.ts              # Drizzle canonical schema
│   │   │   ├── client.ts
│   │   │   ├── queries/               # fighters / fights / events / predictions / follows
│   │   │   └── types.ts
│   │   ├── auth/
│   │   │   ├── server.ts
│   │   │   ├── client.ts
│   │   │   ├── middleware.ts
│   │   │   └── roles.ts
│   │   ├── ml/
│   │   │   ├── client.ts
│   │   │   └── types.ts
│   │   ├── revalidate/
│   │   │   └── signed-token.ts
│   │   ├── search/index.ts
│   │   ├── seo/
│   │   │   ├── metadata.ts
│   │   │   └── jsonld.ts
│   │   └── utils/
│   │       ├── cn.ts
│   │       ├── format.ts
│   │       ├── slug.ts
│   │       └── league.ts
│   │
│   ├── hooks/                         # use-fighter, use-compare, use-follow, ...
│   ├── stores/                        # Zustand stores
│   └── styles/tokens.css
│
├── packages/
│   ├── ingest/                        # Python ingest worker (FR1-FR10)
│   │   ├── pyproject.toml
│   │   ├── Dockerfile
│   │   ├── ingest/
│   │   │   ├── run.py                 # CLI entrypoint
│   │   │   ├── config.py
│   │   │   ├── sources/               # base.py · ufcstats.py · tapology.py (Growth)
│   │   │   ├── parsers/
│   │   │   ├── models.py              # Pydantic schemas
│   │   │   ├── db.py
│   │   │   ├── storage.py
│   │   │   ├── revalidate.py
│   │   │   └── observability.py
│   │   └── tests/
│   │
│   └── ml-service/                    # Python FastAPI
│       ├── pyproject.toml
│       ├── Dockerfile
│       ├── ml_service/
│       │   ├── api.py
│       │   ├── schemas.py
│       │   ├── config.py
│       │   ├── db.py
│       │   ├── models/                # predictor.py, features.py, artifacts/
│       │   ├── calibration.py
│       │   ├── webhook_listener.py
│       │   └── observability.py
│       └── tests/
│
├── supabase/
│   ├── migrations/                    # Drizzle-generated SQL
│   ├── seed.sql
│   └── functions/                     # Supabase Edge Functions (if needed)
│
├── tests/
│   ├── e2e/                           # Playwright + axe specs
│   └── helpers/
│
├── public/
│   └── assets/
│       └── brawlIQlogoMar2022v3.png
│
└── _bmad-output/
    └── planning-artifacts/
        ├── prd.md
        ├── ux-design-specification.md
        ├── ux-design-directions.html
        └── architecture.md            # This document
```

### Architectural Boundaries

#### API Boundaries

| Boundary | Endpoints | Auth |
|---|---|---|
| Web ↔ DB (internal, no HTTP) | Server Components + Server Actions call Drizzle directly via Supabase client | Server-side session via cookies; service role key never sent to client |
| Web ↔ ML service | `POST {ML_SERVICE_URL}/v1/predict` · `GET /v1/predict?fight_id=` · `GET /v1/calibration?weight_class=` | Internal API key in `authorization` header; rotated quarterly |
| Web → `/api/revalidate` | Signed HMAC token in `authorization`; called by ingest worker and admin dashboard | HMAC over `(timestamp, paths)`; 60-second TTL |
| Web → `/api/follows`, `/api/search/suggestions` | Browser → Next.js Route Handlers | Cookie-based session |
| Public API (Vision) | `GET /v1/fighters/{slug}` etc. | API-key auth with per-key rate limits |

#### Component Boundaries

| Layer | Owns | Doesn't own |
|---|---|---|
| `app/components/ui/` | shadcn/ui primitives, themed | Domain knowledge |
| `app/components/atomic/` | BrawlIQ-specific reusable atoms | Data fetching |
| `app/components/composite/` | Compositions of atoms | Routing, server state |
| `app/components/templates/` | Page-level compositions; bridge server data → composites | Side effects beyond rendering |
| `app/[route]/page.tsx` | Server Components that fetch data, pass to templates | Layout |
| `app/hooks/` | Reusable client-side logic | Server-side concerns |
| `app/stores/` | Zustand stores for cross-component client state | Server state (React Query) |

#### Service Boundaries

| Service | Responsibilities | Owned data |
|---|---|---|
| Web (Next.js) | Render pages, handle user interactions, call ML service, invoke cache invalidation | Sessions (via Supabase Auth) |
| Ingest worker (Python) | Scrape UFCStats, parse, write canonical tables, archive raw HTML, ping revalidate | `ingest_runs`, raw HTML in Storage |
| ML service (Python FastAPI) | Generate predictions, track calibration, expose stable HTTP contract | Trained model artifacts; `predictions` table writes |
| Supabase | Postgres + Auth + Storage | All canonical product data; user identities |

#### Data Boundaries

| Boundary | Pattern |
|---|---|
| Canonical tables (fighters/fights/events/rounds/predictions) | Writers: ingest worker (fact data), ML service (predictions). Readers: web, public API (Vision). |
| User-domain tables (users/follows/saved_views) | Writers: web (Server Actions). Readers: web only. RLS-protected. |
| `ingest_runs` | Writers: ingest worker. Readers: admin dashboard. |
| Raw HTML archive (Storage) | Writers: ingest worker. Readers: ingest worker (replays), admin dashboard (rare). |
| Trained model artifacts | Writers: training pipeline (offline). Readers: ML service. |

### Requirements to Structure Mapping

**Data Pipeline & Operations (FR1–FR10):**

- Scheduled ingest → `.github/workflows/cron-ingest-daily.yml` triggers `packages/ingest/ingest/run.py`
- Source abstractions → `packages/ingest/ingest/sources/`
- Parsers → `packages/ingest/ingest/parsers/`
- Admin surfaces (FR3, FR5, FR6) → `app/admin/ingest/`, `app/admin/cache/`
- Audit log (FR7) → `app/admin/audit/`

**Content Discovery & Navigation (FR11–FR16):**

- Search (FR11) → `app/components/nav/SearchCommandMenu.tsx` + `app/api/search/suggestions/route.ts`
- Browse (FR12, FR13) → `app/[league]/fighter/page.tsx`, `app/[league]/event/page.tsx`
- Canonical URLs (FR14) → `app/[league]/...` route structure
- SSR / indexable (FR15) → all `page.tsx` are Server Components by default
- Sitemap (FR16) → `app/sitemap.ts`

**Fighter, Fight & Event Information (FR17–FR21):**

- Fighter profile (FR17, FR18) → `app/[league]/fighter/[slug]/page.tsx` + `FighterPageTemplate`
- Comparison view (FR19) → `app/compare/[league]/[fighterA]/[fighterB]/page.tsx` + `ComparisonView`
- Event page (FR20) → `app/[league]/event/[date-slug]/page.tsx`
- Fight page (FR21) → `app/[league]/fight/[event-slug]/[matchup-slug]/page.tsx` + `FightHero`

**Prediction & Trust Layer (FR22–FR27):**

- Prediction component (FR22) → `PredictionBar.tsx`
- Calibration display (FR23) → `CalibrationLine.tsx`
- "Why" explanation (FR24) → `PredictionWhy.tsx`
- "No confident pick" (FR25) → `NoConfidentPick.tsx`
- Post-fight result (FR26) → `PredictionBar.tsx` "result" variant
- No-gambling (FR27) → enforced via dependency audit; no sportsbook/odds SDKs anywhere
- Prediction generation → `packages/ml-service/ml_service/models/predictor.py`

**User Accounts & Personalization (FR28–FR35):**

- OAuth (FR28) → `app/auth/callback/route.ts`
- Sessions (FR29) → `app/lib/auth/server.ts` + `middleware.ts`
- Follows (FR30, FR31) → `app/actions/follow.ts` + `app/api/follows/route.ts`
- Personalized home (FR32) → `app/home/page.tsx` + `HomeViewTemplate`
- Digest (FR33 Growth) → `packages/ingest/ingest/digest.py` + cron workflow
- Premium tier (FR34, FR35 Growth) → Stripe webhook → `app/api/stripe/webhook/route.ts`

**Sharing & Public Views (FR36–FR38):**

- Public comparison URLs (FR36) → the route IS the share URL; no auth on `/compare/...`
- Saved-view shares (FR37 Growth) → `/views/[id]` with public RLS policy
- Public API (FR38 Vision) → new `apps/public-api/` package or ml-service extension

**Customization & AI Exploration (FR39–FR42, Growth):**

- Custom analytics builder (FR39) → `CustomVizCanvas.tsx`; data in `saved_views` table
- Save/load (FR40) → `app/actions/saved-views.ts` + `custom-view-store.ts`
- NL queries (FR41) → `AskBrawlIQ.tsx` + `app/lib/ai/`
- Narrative explainer (FR42) → `NarrativeExplainer.tsx` + grounded-generation logic

### Integration Points

#### Internal Communication

```mermaid
flowchart LR
    Web[Next.js Web<br/>Vercel] -->|drizzle / supabase-js| DB[(Supabase Postgres)]
    Web -->|REST/JSON| ML[ML Service<br/>FastAPI · Railway]
    Web -->|Supabase Auth| AUTH[Supabase Auth]
    Web -->|Storage SDK| ST[(Supabase Storage)]
    Ingest[Ingest Worker<br/>Python · GH Actions cron] -->|supabase-py| DB
    Ingest -->|HTTP POST + HMAC| Web
    Ingest -->|Storage SDK| ST
    Ingest -->|Sentry SDK| Sentry[Sentry]
    Web -->|Sentry SDK| Sentry
    ML -->|Sentry SDK| Sentry
    ML -->|webhook listener| DB
    ML -->|write predictions| DB
```

#### External Integrations

| Service | Touchpoint | Used by |
|---|---|---|
| UFCStats | HTTPS scrape | Ingest worker |
| Google OAuth | Supabase Auth provider | Web (sign-in) |
| Vercel | Hosting + CDN + RUM | Web |
| Railway / Fly.io | Hosting | Ingest, ML service |
| Sentry | Error tracking | All services |
| Stripe (Growth) | Payment processing | Web (premium) |
| Email provider (Growth) | Transactional email | Web (digests) |
| LLM provider (Growth) | NL queries + narrative generation | Web (AskBrawlIQ, NarrativeExplainer) |

#### Data Flow (one full cycle)

1. GH Actions cron fires `ingest/run.py` daily.
2. Ingest fetches UFCStats pages with `httpx`; archives raw HTML to Storage.
3. Parsers produce typed `ParsedFight` / `ParsedFighter` records.
4. Records UPSERT into canonical Postgres tables.
5. Ingest logs run metrics to `ingest_runs`.
6. Ingest calls `POST /api/revalidate` with affected URLs + signed HMAC.
7. Next.js Route Handler verifies HMAC, calls `revalidatePath()` / `revalidateTag()`.
8. Vercel CDN purges cached pages.
9. Supabase webhook fires on `fights INSERT/UPDATE`.
10. ML service receives webhook, generates predictions for affected upcoming fights.
11. ML service writes to `predictions` table.
12. ML service calls `/api/revalidate` again for affected fight pages.
13. Users see updated data on next request.

### File Organization Patterns

- Configuration files at root — never nested.
- Environment files: `.env.local` (gitignored, local dev), `.env.example` (committed shape).
- Documentation files at root; planning artifacts in `_bmad-output/planning-artifacts/`.
- Fighter portraits and event posters live in **Supabase Storage** with CDN URLs, not bundled in `public/`. Only static brand assets (logo, favicons, OG images) live in `public/assets/`.

### Development Workflow Integration

- **Dev (frontend):** `pnpm dev` → Next.js on `localhost:3000`. Hot reload.
- **Dev (ingest):** `cd packages/ingest && uv run python -m ingest.run --since 2025-01-01` for backfills.
- **Dev (ML service):** `cd packages/ml-service && uv run uvicorn ml_service.api:app --reload` on `localhost:8000`.
- **Dev (DB):** `supabase start` for offline emulator; or shared dev project.
- **Build:** `pnpm build` (Next.js); Python services containerized via Dockerfile.
- **Deploy:** push to `main` → Vercel auto-deploys web; tagged release → GH Actions builds and deploys Python services.

## Architecture Validation Results

### Coherence Validation

| Check | Result |
|---|---|
| Next.js 16 + Tailwind v4 + shadcn/ui versions compatible | ✓ Installed and verified at session start |
| React 19 + RSC + Server Actions | ✓ Standard App Router pattern; Next.js 16 ships React 19.2.4 |
| Supabase + Drizzle | ✓ First-class Postgres/Supabase support |
| Python services + Supabase | ✓ `supabase-py` provides DB + Storage + Auth |
| Web degrades on ML outage (NFR-R3) | ✓ Web reads cached predictions; ML writes ahead of user requests |
| Naming conventions consistent | ✓ snake_case DB · camelCase wire · PascalCase TS · snake_case Python |
| Structure supports patterns | ✓ ui → atomic → composite → templates maps to UX Step 11 component spec |
| No contradictory decisions | ✓ Patterns, structure, services all align |

### Requirements Coverage Validation

**Functional Requirements (42/42):** all FRs have explicit architectural support documented in the Requirements-to-Structure Mapping.

**Non-Functional Requirements (~35/35):** all NFR categories addressed across Performance, Security, Scalability, Reliability, Accessibility, Privacy, Observability, and Integration.

### Implementation Readiness Validation

- **Decision completeness:** every choice has a rationale; versions verified.
- **Pattern completeness:** naming, structure, format, communication, and process patterns defined with examples and anti-patterns.
- **Structure completeness:** complete directory tree; every FR mapped to a location.
- **Tooling enforcement:** ESLint, Ruff, Drizzle schema, lefthook pre-commit, CI gates.

### Gap Analysis Results

#### Important gaps (fixed inline)

**Gap 1: Audit log table (FR7).** Added to canonical schema: `audit_log (id, timestamp, actor_id, actor_role, action, target_table, target_id, payload_jsonb, request_id)`. Writers: ingest worker, admin Server Actions. Readers: admin dashboard. Indexed by `(timestamp DESC)` and `(actor_id, timestamp DESC)`.

**Gap 2: Privacy compliance surfaces (NFR-PR1, NFR-PR3, NFR-PR4).** Added to project structure:

- `app/account/data-export/page.tsx` + `app/account/data-export/route.ts` — user-initiated data export; processed asynchronously by `supabase/functions/data-export/`; emailed download link.
- `app/account/delete/page.tsx` + `app/actions/delete-account.ts` — user-initiated deletion; cascades through RLS-protected user-domain tables; queues 30-day anonymization for indirect references.
- `app/components/CookieConsent.tsx` — granular essential / analytics / marketing toggles; respected by analytics initialization in `app/layout.tsx`.

**Gap 3: NFR-R4 cache-miss coalescing.** Made explicit: Next.js App Router `fetch` cache deduplication handles request-level coalescing automatically. Vercel coalesces concurrent ISR regeneration requests per key. Defaults are acceptable; introduce Redis with `dataloader`-style batching only if coalescing problems emerge in production.

#### Minor items (documented as guidelines)

- **Stripe webhook idempotency (NFR-I3, Growth).** `stripe_events (stripe_event_id UNIQUE)` table; handler checks before processing.
- **Sub-hourly ingest path (Growth).** Migrate from GH Actions cron to Railway cron when fight-night freshness demands tighter windows.

### Architecture Completeness Checklist

**Requirements Analysis**

- [x] Project context thoroughly analyzed
- [x] Scale and complexity assessed
- [x] Technical constraints identified
- [x] Cross-cutting concerns mapped

**Architectural Decisions**

- [x] Critical decisions documented with versions
- [x] Technology stack fully specified
- [x] Integration patterns defined
- [x] Performance considerations addressed

**Implementation Patterns**

- [x] Naming conventions established
- [x] Structure patterns defined
- [x] Communication patterns specified
- [x] Process patterns documented

**Project Structure**

- [x] Complete directory structure defined
- [x] Component boundaries established
- [x] Integration points mapped
- [x] Requirements to structure mapping complete

All 16 items pass. Inline-fixed gaps from this step are absorbed into the relevant sections.

### Architecture Readiness Assessment

**Overall Status: READY FOR IMPLEMENTATION.**

**Confidence Level: High**, with the caveats:

- The ML model itself is a black box from the architecture's perspective; model quality is gated by the "≥ 5pp over naive baseline" rule from the PRD's Innovation Validation, not by this architecture.
- The UFCStats source dependency is a known legal-grey risk; the source-abstraction pattern is the architectural mitigation.
- Some Growth-tier surfaces (AI exploration, custom-viz builder, premium tier) are specified at the component level but their internal complexity will reveal itself in implementation.

**Key Strengths:**

1. **Reuses existing scaffold** — Next.js + Tailwind + shadcn/ui already installed and verified. Implementation starts immediately on Day 1.
2. **Service boundaries match language strengths** — TypeScript for web, Python for ML and ingest. No fighting the ecosystem on either side.
3. **Supabase bundles the boring infra** — auth, DB, storage, admin UI in one product, fitting a small team.
4. **League-agnostic from day one** — Vision-tier coverage expansion is not a refactor.
5. **Architectural negative space is explicit** — no gambling SDKs, no chatbot UI, no engagement-bait patterns; these "anti-decisions" are first-class architectural commitments.
6. **Honesty mechanisms are first-class** — calibration line, "no confident pick" state, and provenance tagging are not afterthoughts.

**Areas for Future Enhancement:**

- Redis or in-app caching layer — when ISR cache-miss patterns become a real bottleneck.
- Real-time / live in-fight data — Growth-tier addition; would require WebSockets/SSE.
- Standalone backend API service — when ML, mobile, or public API demand a stable contract beyond Route Handlers.
- Multi-region deployment — when latency outside the primary region becomes measurable.
- ML model training pipeline — explicitly out of scope; this architecture only consumes trained artifacts.

### Implementation Handoff

**Developer / AI Agent Guidelines:**

- Follow architectural decisions exactly; deviations must be proposed and accepted before implementation.
- Use implementation patterns consistently across all components; lint / type / format tooling enforces most.
- Respect project structure and boundaries; sub-components stay close to their parent; truly shared atomic components live in `app/components/atomic/`.
- Refer to this document and `CONTRIBUTING.md` for all architectural questions; propose additions rather than improvise.
- Every Growth- and Vision-tier feature has a documented home in the structure even if it isn't built yet.

**First Implementation Priority:**

The starter scaffold is already installed. The first three implementation steps:

1. **Initialize the database schema** — Drizzle schema in `app/db/schema.ts`; generate and apply the first migration; seed dev data.
2. **Stand up the ingest worker** — UFCStats data flowing into canonical tables on a daily cadence; verified via admin dashboard.
3. **Build the first SSR page template** — Fighter profile page rendering from the DB. Validates the whole vertical slice: ingest → DB → SSR → CDN.
