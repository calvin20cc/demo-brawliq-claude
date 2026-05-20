# Project Structure & Boundaries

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
