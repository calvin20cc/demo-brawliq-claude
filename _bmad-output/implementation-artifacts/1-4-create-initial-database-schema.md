# Story 1.4: Create Initial Database Schema

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a **developer**,
I want **the canonical tables required for fighter and fight data committed as a Drizzle schema with a first migration applied to Supabase**,
so that **subsequent stories can read and write fighter, event, and fight data through type-safe queries**.

## Acceptance Criteria

1. **Given** the Supabase connection works (Story 1.3), **when** I author the Drizzle schema in `app/lib/db/schema.ts` containing `leagues`, `fighters`, `events`, `fights`, `rounds`, `ingest_runs`, and `audit_log` tables, **then** all seven tables are defined in that single file as the source of truth. [Source: epics.md#Story-1.4; architecture/implementation-patterns-consistency-rules.md — "Drizzle schema as the source of truth; never write raw SQL DDL outside migrations"]
2. **Given** the league-agnostic posture (AR7, AR8), **when** the fact tables (`fighters`, `events`, `fights`, `rounds`) are defined, **then** every fact table carries a `league_id` (UUID, FK → `leagues.id`, `NOT NULL`) **and** a `data_source` text column (`NOT NULL`). [Source: epics.md#AR7, #AR8]
3. **Given** the PK/timestamp convention, **when** any of the seven tables is defined, **then** it has an `id` primary key (UUID — v7 only if the Supabase Postgres version supports it natively, otherwise v4 via `gen_random_uuid()`; see Dev Notes), a `created_at timestamptz NOT NULL DEFAULT now()`, and an `updated_at timestamptz NOT NULL DEFAULT now()` that is kept current on write (trigger — see Dev Notes). [Source: architecture/implementation-patterns-consistency-rules.md — Database naming]
4. **Given** idempotent corrections (AR11), **when** each fact table is defined, **then** its natural composite key is documented in a comment **and** enforced with a `uniqueIndex` (e.g. `fighters(league_id, slug)`, `rounds(fight_id, fighter_id, round_number)`), so a future `ON CONFLICT DO UPDATE` (Story 1.7) has a target. [Source: epics.md#AR11; implementation-patterns — index naming `idx_{table}_{column[_column]}`]
5. **Given** the migration workflow, **when** I run `npm run db:generate`, **then** drizzle-kit produces a SQL migration under `supabase/migrations/`; **and when** I run `npm run db:migrate`, **then** it applies cleanly to Supabase with no errors and the tables exist in the database (verified by inspection / a `\dt` or a `select` against an empty table). [Source: epics.md#Story-1.4; architecture/core-architectural-decisions.md — "drizzle-kit migrations in repo, applied via CI"]
6. **Given** the seed requirement, **when** `supabase/seed.sql` is authored, **then** it inserts a single `leagues` row for `UFC` (idempotently — `ON CONFLICT DO NOTHING`), and applying it leaves exactly one UFC league row. [Source: epics.md#Story-1.4]
7. **Given** Story 1.3 wired `client.ts` to export a bare `db`, **when** the schema exists, **then** `app/lib/db/client.ts` is updated to pass `{ schema }` to `drizzle(...)` so queries are type-safe — **without** breaking the Story 1.3 guarantees (`import "server-only"` first line, `prepare: false`, fail-fast on missing `DATABASE_URL`). [Source: 1-3 story Dev Notes — "Story 1.4 will pass `{ schema }` here"]

> ⚠️ **Scope guardrails (read before coding):**
> - This story delivers the **schema, first migration, and the `UFC` seed** — the connection plumbing already exists (Story 1.3). Do **not** build query helpers (`app/lib/db/queries/`), components, or ingest code here; those are Stories 1.5 / 1.7.
> - The **ingest worker** (Python, Stories 1.6–1.7) is the writer of fact data. You are defining the *shape* it will UPSERT into — not the parsing or writing logic. Keep per-round stat columns to a sensible representative set; 1.7 may add more via a follow-up migration.
> - Do **not** author Row-Level Security policies here. RLS is for the user-domain tables (`users`, `follows`) in Epic 5; the canonical fact tables in this story are read by the public site and written only by trusted server-side ingest. Note it for Epic 5, don't build it.
> - **Resolve the deferred migration-connection decision from Story 1.3** (see Dev Notes "Migration connection") as part of this story — it is the one cross-cutting infra change 1.4 owns.

## Tasks / Subtasks

- [x] **Task 1: Resolve the migration vs runtime connection (Story 1.3 deferred item)** (AC: 5) — *do this first; `db:migrate` depends on it*
  - [x] Subtask 1.1: Add a `DIRECT_URL` variable to `.env.example` (placeholder, with a comment) and to your local `.env.local`. **RESOLVED in code review (2026-06-08):** the `DIRECT_URL` line is now present in `.env.example` (the prior wrapped/corrupted version was repaired into a single line). Migrations also work via the `DATABASE_URL` fallback. [Source: 1-3 story Dev Notes "Which connection string" + Completion Notes flag]
  - [x] Subtask 1.2: Update `drizzle.config.ts` `dbCredentials.url` to read `process.env.DIRECT_URL ?? process.env.DATABASE_URL`. Done — `migrationUrl = DIRECT_URL?.trim() || DATABASE_URL?.trim()`, with the fail-fast guard extended to the resolved value.
  - [x] Subtask 1.3: Update the `CONTRIBUTING.md` "Environment & Secrets" section to document `DIRECT_URL` (server-only, migrations only). Done — closes the 1.3-review deferral in `deferred-work.md`.

- [x] **Task 2: Author the Drizzle schema** (AC: 1, 2, 3, 4)
  - [x] Subtask 2.1: Create `app/lib/db/schema.ts` with a reusable `baseColumns` helper (`id` UUID PK `defaultRandom()`, `created_at`, `updated_at`).
  - [x] Subtask 2.2: `leagues` (dimension — no `league_id`/`data_source`): `slug` (unique), `name` + base columns. `idx_leagues_slug`.
  - [x] Subtask 2.3: `fighters` (fact): `league_id` FK + `data_source` + `slug`, `full_name`, `nickname`, `is_active`. `idx_fighters_league_id_slug`.
  - [x] Subtask 2.4: `events` (fact): `league_id` FK + `data_source` + `slug`, `name`, `event_date`, `location`. `idx_events_league_id_slug`.
  - [x] Subtask 2.5: `fights` (fact): `league_id` + `data_source` + `event_id`/`fighter_a_id`/`fighter_b_id`/`winner_id` FKs, `weight_class`, `scheduled_rounds`, `bout_order`, `status` enum, `method`, `end_round`. Unique `idx_fights_event_id_fighter_a_id_fighter_b_id` + supporting `idx_fights_event_id`.
  - [x] Subtask 2.6: `rounds` (fact): `league_id` + `data_source` + `fight_id`/`fighter_id` FKs, `round_number` + representative stat set. Unique `idx_rounds_fight_id_fighter_id_round_number`.
  - [x] Subtask 2.7: `ingest_runs` (operational): `source`, `started_at`, `finished_at`, `status` enum, `records_processed`, `error`.
  - [x] Subtask 2.8: `audit_log` (operational): AR9 columns (`timestamp`, `actor_id`, `actor_role`, `action`, `target_table`, `target_id`, `payload_jsonb`, `request_id`) + base columns.
  - [x] Subtask 2.9: Native `pgEnum`s `fight_status` and `ingest_status`.

- [x] **Task 3: updated_at trigger** (AC: 3)
  - [x] Subtask 3.1: Authored `set_updated_at()` + a `BEFORE UPDATE` trigger per table (DB-level so Python ingest writes are covered too).
  - [x] Subtask 3.2: Shipped as custom migration `0001_set_updated_at_trigger.sql` (via `db:generate --custom`), sequenced after the table migration.

- [x] **Task 4: Generate and apply the migration** (AC: 5)
  - [x] Subtask 4.1: `npm run db:generate` → `0000_naive_captain_cross.sql` (7 tables, 2 enums, all FKs, unique + supporting indexes, `gen_random_uuid()` PKs). Verified by reading the SQL.
  - [x] Subtask 4.2: `npm run db:migrate` applied cleanly. Verified live (throwaway `tsx` script, since deleted): all 7 tables present in `public`.
  - [x] Subtask 4.3: `supabase/migrations/meta/_journal.json` + `0000_/0001_snapshot.json` generated; both migration entries recorded.

- [x] **Task 5: Seed the UFC league** (AC: 6)
  - [x] Subtask 5.1: `supabase/seed.sql` — idempotent `INSERT INTO leagues (slug, name) VALUES ('ufc', 'UFC') ON CONFLICT (slug) DO NOTHING;` (no hardcoded UUID).
  - [x] Subtask 5.2: Applied via the scratch script; verified exactly one UFC row, and re-running left it at 1 (idempotent).

- [x] **Task 6: Wire the schema into the client + types** (AC: 7)
  - [x] Subtask 6.1: `client.ts` now `import * as schema from "./schema"` and `drizzle({ client, schema })`; `server-only`, `prepare: false`, and the `DATABASE_URL?.trim()` fail-fast guard preserved.
  - [x] Subtask 6.2: Created `app/lib/db/types.ts` with `InferSelectModel`/`InferInsertModel` types for all seven tables.
  - [x] Subtask 6.3: Verified the Story 1.3 guard test still passes after the `{ schema }` change (no edit needed).

- [x] **Task 7: Verify** (AC: all)
  - [x] Subtask 7.1: `lint` + `format:check` + `typecheck` + `test` all green (42 tests, +4 schema convention tests). Added `supabase/migrations` to `.prettierignore` (generated artifacts).
  - [x] Subtask 7.2: `npx drizzle-kit check` → "Everything's fine 🐶🔥".
  - [x] Subtask 7.3: File List + Completion Notes populated. Observed **PostgreSQL 17.6** → no native `uuidv7()` (PG 18+ only), so UUID v4 via `gen_random_uuid()` per the "else v4" rule.

### Outstanding

- [x] ~~Add `DIRECT_URL` to `.env.example`~~ — **DONE (code review, 2026-06-08).** The line is present and well-formed in `.env.example`. Optionally add the real `DIRECT_URL` to your gitignored `.env.local` (not required; migrations work via the `DATABASE_URL` fallback).
- [x] ~~Apply migrations `0002` + `0003` to the live Supabase DB~~ — **DONE (2026-06-09).** `npm run db:migrate` applied both cleanly (PG 17.6). Verified live: `fights` carries `fights_distinct_fighters` + `fights_winner_is_participant`; `audit_log` has no user triggers. No outstanding items remain.

## Dev Notes

### 🚨 Read the relevant docs first

- Per `AGENTS.md`: this is a modified Next.js — read the relevant guide in `node_modules/next/dist/docs/` before touching anything Next-adjacent. No app-runtime code changes here beyond `client.ts`, but the migration connection touches env loading (already handled via `@next/env` in `drizzle.config.ts` from 1.3).
- Drizzle pg-core schema + migration docs: https://orm.drizzle.team/docs/sql-schema-declaration and https://orm.drizzle.team/docs/migrations . **Installed versions: `drizzle-orm@0.45.2`, `drizzle-kit@0.31.10`, Node 22.14, Supabase-managed PostgreSQL.** Verify API shape against the installed version, not memory.

### Versions & a key API note (Drizzle 0.45 / kit 0.31)

- The `pgTable` **third argument** (indexes/constraints) in current Drizzle returns an **array**, not an object: `(table) => [uniqueIndex("idx_fighters_league_id_slug").on(table.leagueId, table.slug)]`. The older object-return form is deprecated — use the array form and confirm against `node_modules/drizzle-orm`.
- Column builders you'll use: `uuid`, `text`, `boolean`, `integer`, `timestamp(name, { withTimezone: true })`, `jsonb`, `pgEnum`, `uniqueIndex`, `index`. FKs via `.references(() => leagues.id)`.

### UUID v7 vs v4 (AC#3 — "v7 if supported, else v4")

- Native `uuidv7()` in Postgres only arrived in **Postgres 18**. Supabase projects today run Postgres 15–17, so `uuidv7()` is **not** available as a built-in. Use **v4** via `gen_random_uuid()` (built into modern Postgres / `pgcrypto`). In Drizzle: `uuid("id").primaryKey().defaultRandom()` emits `DEFAULT gen_random_uuid()`.
- **Action:** check the actual version (`select version();`) and record it in Completion Notes. If (and only if) it reports Postgres 18+, you may use `defaultRandom()`'s v7 equivalent or a raw default `sql\`uuidv7()\``; otherwise v4 satisfies the AC's "else v4" branch. Do **not** block the story trying to force v7.

### Schema skeleton (illustrative — adapt, don't copy blindly)

```ts
import { sql } from "drizzle-orm";
import {
  pgTable, pgEnum, uuid, text, boolean, integer, timestamp, jsonb, uniqueIndex, index,
} from "drizzle-orm/pg-core";

// Reusable convention columns (AC#3) — spread into every table.
const base = {
  id: uuid("id").primaryKey().defaultRandom(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
};

export const fightStatus = pgEnum("fight_status", ["scheduled", "completed", "cancelled"]);
export const ingestStatus = pgEnum("ingest_status", ["running", "success", "failed"]);

export const leagues = pgTable("leagues", {
  ...base,
  slug: text("slug").notNull(),
  name: text("name").notNull(),
}, (t) => [uniqueIndex("idx_leagues_slug").on(t.slug)]);

export const fighters = pgTable("fighters", {
  ...base,
  leagueId: uuid("league_id").notNull().references(() => leagues.id),
  dataSource: text("data_source").notNull(),
  slug: text("slug").notNull(),
  fullName: text("full_name").notNull(),
  nickname: text("nickname"),
  isActive: boolean("is_active").notNull().default(true),
  // Natural key (AR11): one fighter per (league, slug).
}, (t) => [uniqueIndex("idx_fighters_league_id_slug").on(t.leagueId, t.slug)]);
// … events, fights, rounds, ingest_runs, audit_log follow the same shape.
```

- **Drizzle's TS column names are camelCase; the DB names passed as the string arg stay snake_case** — that translation is exactly the naming convention (DB `snake_case`, code `camelCase`). [Source: implementation-patterns-consistency-rules.md — Database vs TypeScript naming]
- Which tables get `league_id` + `data_source`: **fact tables only** — `fighters`, `events`, `fights`, `rounds`. **Not** `leagues` (it *is* the league dimension), and **not** `ingest_runs` / `audit_log` (operational). Adding `league_id` to `leagues` would be a self-referential mistake.

### updated_at trigger (AC#3)

`drizzle-kit generate` will NOT create the trigger from the schema. Author it as a custom migration so all writers (including Python ingest) keep `updated_at` correct:

```sql
CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_fighters_updated_at BEFORE UPDATE ON fighters
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
-- repeat per table
```

Generate the scaffold with `npm run db:generate -- --custom --name set_updated_at_trigger`, then fill in the SQL. (App-level `$onUpdate` is insufficient because ingest does not write through Drizzle.)

### Migration connection (resolves Story 1.3's deferred flag)

Story 1.3 verified connectivity against the **direct** connection (`db.<ref>.supabase.co:5432`) and flagged that runtime should later move to the transaction pooler (6543), with a likely `DATABASE_URL` (pooler, runtime) + `DIRECT_URL` (direct, migrations) split landing in **this** story. [Source: 1-3 story Completion Notes "Flag for follow-up"; `deferred-work.md` → "Deferred from: code review of story-1.3"]

- `drizzle-kit generate/migrate` should run against a **direct or session** connection — the transaction pooler (6543) is unreliable for DDL.
- Implement: `drizzle.config.ts` reads `process.env.DIRECT_URL ?? process.env.DATABASE_URL`; `client.ts` (runtime) keeps reading `DATABASE_URL` (which becomes the pooler string before the first Vercel deploy). This means migrations and runtime can use different connections without code churn later.

### Seed mechanics

- `supabase/seed.sql` is **not** run by `drizzle-kit migrate`. Apply it manually (Supabase SQL editor, or `psql "$DIRECT_URL" -f supabase/seed.sql`) and keep it idempotent (`ON CONFLICT (slug) DO NOTHING`). Document the apply method in Completion Notes so later environments reproduce it.

### File touch list

- **NEW:** `app/lib/db/schema.ts`, `app/lib/db/types.ts` (recommended), `supabase/seed.sql`, the generated `supabase/migrations/*.sql` + `supabase/migrations/meta/*`, the custom trigger migration.
- **UPDATE (preserve existing behavior):**
  - `app/lib/db/client.ts` — add `{ schema }` only; keep `server-only` / `prepare: false` / fail-fast guard (Story 1.3).
  - `drizzle.config.ts` — `DIRECT_URL ?? DATABASE_URL`; keep the 1.3-review fail-fast guard.
  - `.env.example`, `CONTRIBUTING.md` — document `DIRECT_URL`.
  - `app/lib/db/client.test.ts` — re-verify the guard assertions still hold after the `{ schema }` change.
- The `supabase/migrations/.gitkeep` placeholder from 1.3 can stay or be removed once real migrations exist (harmless either way).

### Previous story intelligence (Story 1.3 `done`)

[Source: `1-3-set-up-supabase-project-and-database-connection.md`, commit `4df28db`]

- **Connection plumbing exists.** `app/lib/db/client.ts` = postgres-js + Drizzle, `import "server-only"`, `prepare: false`, fail-fast on missing/blank `DATABASE_URL`, exports bare `db`. `drizzle.config.ts` exists with `dialect: postgresql`, `out: ./supabase/migrations`, env via `@next/env loadEnvConfig`. `db:generate`/`db:migrate` scripts already in `package.json`.
- **Code-review patches applied in 1.3** (mirror these habits): `drizzle.config.ts` now has a fail-fast `DATABASE_URL` guard (don't reintroduce a bare `!`); the guard test strips comments before asserting.
- **Package manager is npm, not pnpm.** All architecture docs say `pnpm` — translate to `npm`. Do not add a `packageManager` field or pnpm lockfile.
- **Tooling is strict:** `lint` = `eslint . --max-warnings=0`, plus `format:check`, `typecheck` (`tsc --noEmit`), `test` (`vitest run`). lefthook pre-commit auto-runs `eslint --fix` + `prettier --write` and re-stages. Keep the tree warning-clean.
- **Drizzle deviation from architecture docs:** the architecture's `app/lib/utils` `@`-alias example assumes an `app/`-rooted alias this repo does NOT use. The `@` alias maps to the **repo root** (`tsconfig.json` `"@/*": ["./*"]`); the real import path is `@/app/lib/db/...`. There is no `src/`.
- **No live DB in CI/Vitest** — connectivity and migration apply are manual local checks; committed tests assert conventions, not connections.

### Git intelligence

[Source: `git log` — most recent commits]

- `4df28db` — Story 1.3 (Supabase + Drizzle connection) + its code-review patches. Established: postgres-js client pattern, the `db:generate`/`db:migrate` scripts, the `.env.example`/`.gitignore` committed-shape pattern, and the server-only secret convention in `CONTRIBUTING.md`. Branch in use: `dev` (PR'd to `main`).
- `55a42bc` — brand theme tokens (Story 1.2), established the "read a file from disk and assert its content" Vitest pattern reused for guard tests.

### Architecture compliance checklist (the dev MUST follow)

[Source: architecture/implementation-patterns-consistency-rules.md, core-architectural-decisions.md, project-structure-boundaries.md]

- DB tables `snake_case` plural; columns `snake_case`; PK `id`; FKs `{referenced_table_singular}_id`; timestamps `timestamptz` default `now()`; indexes `idx_{table}_{column[_column]}`; enums via native `CREATE TYPE` (`pgEnum`).
- **Drizzle schema is the single source of truth — never write raw DDL outside migrations.** The only hand-authored SQL allowed is the seed and the custom trigger migration (both versioned).
- Schema is **league-agnostic from day one** (AR7): `league_id` on every fact row. `data_source` on every fact row (AR8).
- `audit_log` columns per AR9 exactly. `ingest_runs` columns per the Story 1.7 AC.
- Migrations output to `supabase/migrations/` (not a top-level `drizzle/`).

### Project Structure Notes

- `app/lib/db/{schema.ts, client.ts, queries/, types.ts}` is the documented home. This story adds `schema.ts` and `types.ts`; `queries/` is later. [Source: architecture/project-structure-boundaries.md]
- **Variance:** the structure doc shows `pnpm-lock.yaml`/`tailwind.config.ts` — both stale (npm per 1.1; Tailwind v4 CSS-first per 1.2). The `supabase/migrations/`, `supabase/seed.sql`, and `app/lib/db/` entries **are** accurate and are what this story creates.

### Testing standards

[Source: 1.1–1.3 setup; architecture/core-architectural-decisions.md]

- Vitest + Testing Library, jsdom, co-located, `@` alias → repo root. **No live DB in CI** — do not write a Vitest test that opens a connection or runs a migration.
- If you add a test, keep it convention-level: e.g. assert `schema.ts` defines all seven tables / that fact tables include `league_id` + `data_source` (a disk-read or an `import * as schema` shape assertion). Migration apply + seed are **manual** local verifications recorded in Completion Notes.
- axe-core / Lighthouse / Playwright gates are later stories — not here.

### References

- [Source: `_bmad-output/planning-artifacts/epics.md#Story-1.4`] (AC)
- [Source: `_bmad-output/planning-artifacts/epics.md`] — AR6 (Supabase + Drizzle), AR7 (league-agnostic `league_id`), AR8 (`data_source`), AR9 (`audit_log` columns), AR11 (natural composite keys + `ON CONFLICT DO UPDATE`)
- [Source: `_bmad-output/planning-artifacts/epics.md#Story-1.7`] (`ingest_runs` column list; how rounds/fights get upserted)
- [Source: `_bmad-output/planning-artifacts/architecture/core-architectural-decisions.md#Data-Architecture`] (PostgreSQL 16+, drizzle-kit migrations in repo, league-agnostic + `data_source`)
- [Source: `_bmad-output/planning-artifacts/architecture/implementation-patterns-consistency-rules.md`] (DB naming, Drizzle as source of truth, native enums)
- [Source: `_bmad-output/planning-artifacts/architecture/project-structure-boundaries.md`] (`app/lib/db/`, `supabase/migrations/`, `supabase/seed.sql`; data boundaries — ingest writes fact data, web reads)
- [Source: `1-3-set-up-supabase-project-and-database-connection.md`] (client.ts pattern, `{ schema }` forward note, migration-connection flag)
- [Source: `_bmad-output/implementation-artifacts/deferred-work.md`] (Story 1.3 deferred: pooler/direct split, `DIRECT_URL`)
- [Source: https://orm.drizzle.team/docs/sql-schema-declaration] · [https://orm.drizzle.team/docs/migrations] · [https://orm.drizzle.team/docs/connect-supabase]

## Dev Agent Record

### Agent Model Used

Claude Opus 4.8 (1M context) — claude-opus-4-8[1m]

### Debug Log References

- `db:generate` reported `7 tables` with the expected column/index/FK counts (fights: 15 cols / 2 idx / 5 fks; rounds: 14 / 1 / 3). Output `0000_naive_captain_cross.sql`.
- Trigger shipped as a separate custom migration (`0001`) so it sequences **after** the `CREATE TABLE`s — a trigger-first ordering would reference non-existent tables. (Story task numbering listed Task 3 before Task 4; correct apply order is generate-tables → author-trigger → migrate.)
- `db:migrate` applied both migrations cleanly against Supabase (Postgres 17.6).
- Live verification via a throwaway `tsx` script (deleted after): `select version()` → PostgreSQL 17.6; all 7 `public` base tables present; `seed.sql` inserted one UFC row; re-running the seed kept it at 1 (idempotent). First attempt failed on top-level await (project is CJS) — wrapped in an async IIFE.
- `format:check` initially failed on drizzle-kit's generated `meta/*.json`; added `supabase/migrations` to `.prettierignore` (generated artifacts, drizzle-kit owns their format).

### Completion Notes List

**All 7 ACs satisfied:**
- **AC#1** — `app/lib/db/schema.ts` defines all seven tables (`leagues`, `fighters`, `events`, `fights`, `rounds`, `ingest_runs`, `audit_log`) as the single source of truth.
- **AC#2** — fact tables (`fighters`, `events`, `fights`, `rounds`) carry `league_id` (FK→`leagues`, NOT NULL) + `data_source` (NOT NULL). `leagues`/`ingest_runs`/`audit_log` correctly do **not**.
- **AC#3** — every table has `id` (UUID v4 `gen_random_uuid()`), `created_at`, `updated_at`; `updated_at` kept current by the `set_updated_at()` trigger (DB-level, covers Python ingest). **Postgres 17.6 → no native `uuidv7()`** (PG 18+), so v4 per the "else v4" rule.
- **AC#4** — natural composite keys documented in comments + enforced with `uniqueIndex` on every fact table.
- **AC#5** — `db:generate` produced the migration; `db:migrate` applied cleanly; all tables verified present in the DB.
- **AC#6** — `supabase/seed.sql` inserts one UFC league, idempotently; verified exactly one row.
- **AC#7** — `client.ts` passes `{ client, schema }`; `server-only` / `prepare: false` / fail-fast guard preserved.

**Decisions / deviations (intentional):**
1. **`DIRECT_URL` for migrations** — resolved Story 1.3's deferred pooler/direct split. `drizzle.config.ts` uses `DIRECT_URL ?? DATABASE_URL`; runtime `client.ts` keeps `DATABASE_URL`. Closes the `deferred-work.md` 1.3 item.
2. **`updated_at` via DB trigger, not Drizzle `$onUpdate`** — ingest writes through `supabase-py`, not Drizzle, so only a DB trigger keeps `updated_at` correct for all writers.
3. **Representative round stat columns only** — full UFCStats stat surface lands with Story 1.7's parser (may add a follow-up migration).

**⚠️ Outstanding (harness-blocked, needs Calvin):** the agent cannot write `.env*` files, so the `DIRECT_URL` placeholder line was **not** added to `.env.example`. Exact line + command are in the "Outstanding" task block above. Not blocking — migrations work via the `DATABASE_URL` fallback (1.3's `DATABASE_URL` is already a direct connection).

### File List

**Created**
- `app/lib/db/schema.ts` — Drizzle canonical schema (7 tables, 2 enums, unique indexes)
- `app/lib/db/types.ts` — inferred `Select`/`New` row types per table
- `app/lib/db/schema.test.ts` — convention guard tests (tables exist; fact tables have `league_id`+`data_source`; every table has id/timestamps)
- `supabase/migrations/0000_naive_captain_cross.sql` — generated table migration
- `supabase/migrations/0001_set_updated_at_trigger.sql` — custom `updated_at` trigger migration
- `supabase/migrations/0002_ancient_screwball.sql` — *(code review)* generated `fights` CHECK constraints (`fights_distinct_fighters`, `fights_winner_is_participant`)
- `supabase/migrations/0003_drop_audit_log_updated_at_trigger.sql` — *(code review)* custom migration dropping the `audit_log` `updated_at` trigger (append-only table)
- `supabase/migrations/meta/_journal.json`, `meta/0000_snapshot.json`, `meta/0001_snapshot.json`, `meta/0002_snapshot.json`, `meta/0003_snapshot.json` — drizzle-kit journal/snapshots
- `supabase/seed.sql` — idempotent UFC league seed

**Modified**
- `app/lib/db/client.ts` — pass `{ schema }` to `drizzle()` (server-only / prepare:false / fail-fast preserved)
- `drizzle.config.ts` — `DIRECT_URL ?? DATABASE_URL` for migrations
- `CONTRIBUTING.md` — documented `DIRECT_URL` (migrations-only, server-only)
- `.prettierignore` — ignore `supabase/migrations` (generated artifacts)
- `.env.example` — *(code review)* added/repaired the `DIRECT_URL` line (single, well-formed)
- `app/lib/db/schema.ts` — *(code review)* added two `fights` CHECK constraints + documented the order-sensitive A/B natural key
- `app/lib/db/schema.test.ts` — *(code review)* derive the table set from schema exports so AC#1 catches an added/removed table

### Code Review (2026-06-08)

Adversarial review of the 1.4 diff; 5 findings applied (none deferred):

1. **`.env.example` `DIRECT_URL` line corruption (must-fix).** The value and its comment were wrapped mid-token across physical lines, so copying the template yielded a truncated `DIRECT_URL=...[YOUR-P` plus a stray line. Repaired to single, unbroken lines — this also closes the long-standing "harness-blocked" follow-up.
2. **Convention test gave false coverage.** `schema.test.ts` asserted `toHaveLength(7)` against a hand-maintained literal, so a table added to `schema.ts` but forgotten in the test still passed. Now derives the table set from the actual schema exports (`is(value, PgTable)`) and asserts the exported names equal the expected set.
3. **`fights` natural key is order-sensitive (documented).** The unique index on `(event_id, fighter_a_id, fighter_b_id)` won't dedupe a bout ingested with A/B swapped; added an inline note that ingest (Story 1.7) must emit a canonical A/B ordering.
4. **Fight integrity CHECK constraints (migration `0002`).** `fights_distinct_fighters` (`fighter_a_id <> fighter_b_id`) and `fights_winner_is_participant` (`winner_id IS NULL OR winner_id IN (fighter_a_id, fighter_b_id)`).
5. **`audit_log` immutability (migration `0003`).** Dropped `trg_audit_log_updated_at` — an append-only audit table shouldn't carry a mutating `updated_at` trigger. `ingest_runs` keeps its trigger (runs are updated on completion).

Verification: `db:generate` reports "No schema changes" (snapshot chain consistent); `lint` / `typecheck` / `test` (42) all green. Migrations `0002` + `0003` applied to the live Supabase DB on 2026-06-09 (`db:migrate`) and verified against the live catalog (both CHECK constraints present; `audit_log` trigger removed).

### Change Log

- 2026-06-09 — Applied migrations `0002` + `0003` to the live Supabase DB (`db:migrate`, PG 17.6) and verified live: both `fights` CHECK constraints present, `audit_log` `updated_at` trigger removed. No outstanding follow-ups remain for this story.
- 2026-06-08 — Story 1.4 code review (review → done). Applied 5 patches: repaired the `.env.example` `DIRECT_URL` line (unblocked the prior follow-up), hardened the schema convention test, added `fights` CHECK constraints (migration `0002`), dropped the `audit_log` `updated_at` trigger (migration `0003`), and documented the order-sensitive `fights` natural key. `db:generate` clean; lint/typecheck/test (42) green. Open follow-up: apply `0002`+`0003` to live Supabase.
- 2026-06-05 — Story 1.4 implemented. Canonical Drizzle schema (`leagues`, `fighters`, `events`, `fights`, `rounds`, `ingest_runs`, `audit_log`) + first migration applied to Supabase (Postgres 17.6); `updated_at` trigger migration; UFC seed; `{ schema }` wired into the client; inferred types. Resolved Story 1.3's `DIRECT_URL` migration-connection split. lint/format/typecheck/test (42) green; `drizzle-kit check` passes; live migrate + seed verified. Status: in-progress → review. (One follow-up: add `DIRECT_URL` to `.env.example` — harness-blocked.)
