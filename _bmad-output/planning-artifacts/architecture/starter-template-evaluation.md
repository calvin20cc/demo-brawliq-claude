# Starter Template Evaluation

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
