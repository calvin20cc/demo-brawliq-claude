# Implementation Patterns & Consistency Rules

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
