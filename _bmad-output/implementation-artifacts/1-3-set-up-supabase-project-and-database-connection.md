# Story 1.3: Set Up Supabase Project and Database Connection

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a **developer**,
I want **a Supabase project provisioned and connected to the web app via Drizzle ORM**,
so that **the application can read from and write to a real Postgres database with type-safe queries**.

## Acceptance Criteria

1. **Given** a Supabase project exists with an appropriate region + tier, **when** `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, and `DATABASE_URL` are added to environment variables (`.env.local` locally; Vercel env vars for deploys), **then** the Drizzle client at `app/lib/db/client.ts` connects to Postgres successfully (a `SELECT 1` round-trips).
2. **Given** Drizzle is wired, **when** `drizzle.config.ts` is present at the repo root, **then** it is configured for migration generation (`dialect: "postgresql"`, points at the schema file and `supabase/migrations/` output, reads `DATABASE_URL`) — verified by `npx drizzle-kit --help` resolving the config without error. (No migration is generated in this story; that is Story 1.4.)
3. **Given** the committed-shape requirement, **when** `.env.example` is committed, **then** it documents **every** required variable with placeholder (non-real) values and explanatory comments — and `.gitignore` is adjusted so `.env.example` is trackable while real `.env*` files stay ignored.
4. **Given** the secrets-handling rule (AR/NFR-S7), **when** any module that reads `SUPABASE_SECRET_KEY` or `DATABASE_URL` is authored, **then** it imports `server-only` at the top so a client-component import fails the build — and a guard test asserts this convention holds (the "static analysis or convention" verification).

> ⚠️ **Scope guardrails (read before coding):**
> - This story delivers the **connection plumbing only**. The schema (`app/lib/db/schema.ts` with real tables), the first migration, and the `leagues` seed are **Story 1.4** — do **not** author them here.
> - The Supabase **Auth** browser client and the **Storage** client are **Epic 5 / ingest** concerns — do **not** build them here. This story documents their env vars in `.env.example` but does not consume `SUPABASE_URL` / `ANON_KEY` in code yet.
> - The epic's source phrasing for AC says "Vercel + `.env.local`". Vercel env vars are set in the Vercel dashboard (an ops action for {user_name}), **not** committed. Code/config you write reads from `process.env`; you are responsible for `.env.local` (gitignored) + `.env.example` (committed shape) only.
> - **API-key naming variance (intentional, approved 2026-06-04):** the epic lists `SUPABASE_ANON_KEY` / `SUPABASE_SERVICE_ROLE_KEY` (the legacy JWT keys). Supabase has since shipped **publishable** (`sb_publishable_…`) and **secret** (`sb_secret_…`) keys, which it now recommends; legacy keys still work only until end-of-2026. This story uses the **new** keys — `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (client-safe, replaces anon) and `SUPABASE_SECRET_KEY` (server-only, replaces service_role). See Dev Notes "Supabase API keys". This supersedes the epic's key names.

## Tasks / Subtasks

- [x] **Task 1: Provision the Supabase project** (AC: 1) — *ops step, owner: Calvin; dev consumes the output*
  - [x] Subtask 1.1: Confirm a Supabase project exists (region close to the Vercel deploy region; Free tier is fine for now, Pro later per architecture). This is a {user_name} action — the dev agent must **not** invent credentials.
  - [x] Subtask 1.2: From the Supabase dashboard collect: `DATABASE_URL` (**Connect → ORMs → Drizzle**, connection-pooler string — see Dev Notes "Which connection string"); the **Project URL** (`NEXT_PUBLIC_SUPABASE_URL`); and the new **publishable** (`sb_publishable_…`) + **secret** (`sb_secret_…`) keys from **Project Settings → API Keys** (opt in if not already; see Dev Notes "Supabase API keys"). Do **not** use the legacy anon/service_role keys.
  - [x] Subtask 1.3: Put real values in `.env.local` (gitignored). **Never** paste real keys into `.env.example`, the story file, commits, or chat.

- [x] **Task 2: Install dependencies** (AC: 1, 2, 4)
  - [x] Subtask 2.1: `npm install drizzle-orm postgres server-only` (runtime `dependencies`).
  - [x] Subtask 2.2: `npm install -D drizzle-kit @next/env` (devDependencies — `drizzle-kit` is the migration CLI; `@next/env` loads `.env*` for the standalone `drizzle.config.ts`, per the Next.js env-variables guide).
  - [x] Subtask 2.3: Verify versions land in `package.json` + `package-lock.json`. Use **npm**, not pnpm (see Previous-story intelligence).

- [x] **Task 3: Make `.env.example` trackable and author it** (AC: 3)
  - [x] Subtask 3.1: In `.gitignore`, the current rule `\.env*` (line ~34) ignores `.env.example` too. Add an un-ignore exception immediately below it: `!.env.example`. Leave `.env`, `.env.local`, `.env*.local` ignored.
  - [x] Subtask 3.2: Create `.env.example` at repo root documenting all four variables with **placeholder** values + comments (template in Dev Notes). `git add .env.example` and confirm `git check-ignore .env.example` reports it is **not** ignored.

- [x] **Task 4: Create the Drizzle client** (AC: 1, 4)
  - [x] Subtask 4.1: Create `app/lib/db/client.ts`. First line: `import "server-only";`. Construct the postgres-js client with **`prepare: false`** (required for Supabase's transaction pooler) and export the Drizzle instance. Exact code in Dev Notes.
  - [x] Subtask 4.2: Read `DATABASE_URL` from `process.env` and fail fast with a clear error if it is missing (so a misconfigured deploy surfaces immediately, not as a confusing driver error).
  - [x] Subtask 4.3: Do **not** import or pass a schema yet (Story 1.4). Type the export as the bare Drizzle instance; 1.4 will add `{ schema }`.

- [x] **Task 5: Create `drizzle.config.ts`** (AC: 2)
  - [x] Subtask 5.1: Create `drizzle.config.ts` at repo root. Load env via `@next/env` `loadEnvConfig(process.cwd())` at the top (so the CLI sees `.env.local`). Config: `dialect: "postgresql"`, `schema: "./app/lib/db/schema.ts"`, `out: "./supabase/migrations"`, `dbCredentials: { url: process.env.DATABASE_URL! }`. Exact code in Dev Notes.
  - [x] Subtask 5.2: Create the `supabase/migrations/` directory (add a `.gitkeep` if empty) so the `out` path exists and is tracked. Note: `schema.ts` does not exist yet — that is fine for config resolution; `drizzle-kit generate` is not run until 1.4.
  - [x] Subtask 5.3: (Optional, recommended) add npm scripts `"db:generate": "drizzle-kit generate"` and `"db:migrate": "drizzle-kit migrate"` to `package.json` so 1.4 has them ready. Keep names consistent with Drizzle docs.

- [x] **Task 6: Establish + test the server-only secret convention** (AC: 4)
  - [x] Subtask 6.1: Document the rule in `CONTRIBUTING.md`: modules reading `DATABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY` MUST `import "server-only"`; the service-role key never appears in a `"use client"` module or anything reachable from one.
  - [x] Subtask 6.2: Add `app/lib/db/client.test.ts` (or `app/__tests__/secret-safety.test.ts`) that reads `app/lib/db/client.ts` from disk and asserts it contains `import "server-only"`. (Same disk-read pattern as 1.2's `theme-tokens.test.ts` — jsdom can't open a real DB connection, so assert the **guard**, not connectivity.)
  - [x] Subtask 6.3: Do **not** attempt a live DB connection inside Vitest (CI has no database). Connectivity (AC#1) is verified manually in Task 7.

- [x] **Task 7: Verify** (AC: 1, 2)
  - [x] Subtask 7.1: Run `npm run lint && npm run format:check && npm run typecheck && npm test` — all must pass warning-clean.
  - [x] Subtask 7.2: Connectivity check (requires real `.env.local`): run a one-off `SELECT 1` through the client. Either a throwaway `npx tsx` snippet or a temporary script — see Dev Notes "Verifying connectivity". Confirm it returns a row, then remove any throwaway script. Record the result in Completion Notes. If credentials are not yet available at dev time, note AC#1 as "pending live credentials" and verify before marking the story done.
  - [x] Subtask 7.3: Run `npx drizzle-kit --help` (or `npm run db:generate -- --help`) and confirm the config loads without error (AC#2).
  - [x] Subtask 7.4: Populate File List and Completion Notes.

## Dev Notes

### 🚨 Read the Next.js 16 env docs first

Per `AGENTS.md`, before touching env loading read `node_modules/next/dist/docs/01-app/02-guides/environment-variables.md`. Two facts from it that this story relies on:
- Next.js auto-loads `.env*` into `process.env` for the app runtime — `app/lib/db/client.ts` needs no dotenv import.
- **A standalone config file (`drizzle.config.ts`) runs outside the Next.js runtime**, so it must load env itself. The doc explicitly recommends the **`@next/env`** package (`loadEnvConfig(process.cwd())`) for "a root config file for an ORM or test runner." Prefer this over `dotenv` for consistency with how Next.js resolves the `.env*` precedence chain.

### Which connection string goes in `DATABASE_URL` (the key decision)

Supabase exposes three connection flavors. postgres-js + Supabase's pooler has one hard requirement: **`prepare: false`** (the transaction pooler does not support prepared statements). [Source: https://orm.drizzle.team/docs/connect-supabase]

| Flavor | Host / port | Good for | Caveat |
|---|---|---|---|
| Direct | `db.<ref>.supabase.co:5432` | migrations / long-lived servers | Not IPv4 by default; bad for serverless (connection storms) |
| Session pooler | pooler host `:5432` | migrations **and** runtime | Holds a connection per client; fine at MVP traffic |
| Transaction pooler | pooler host `:6543` | serverless app runtime (Vercel) | No prepared statements → **`prepare: false`** required; not ideal for migrations/DDL |

**Recommendation for this story:** set `DATABASE_URL` to the **transaction pooler** string (this is what the app runs on under Vercel) and set `prepare: false` in `client.ts`. Setting `prepare: false` is harmless on the other modes, so keep it unconditionally.

**Forward note for Story 1.4 (do not implement now, just be aware):** `drizzle-kit generate/migrate` against the **transaction** pooler can be unreliable for DDL. 1.4 may introduce a separate `DIRECT_URL` (direct or session connection) for migrations while keeping the transaction pooler for runtime. Leaving `drizzle.config.ts` reading `DATABASE_URL` is correct for 1.3; flag the split as a 1.4 decision rather than pre-building it. Document this in Completion Notes so 1.4 picks it up.

### `app/lib/db/client.ts` (authoritative pattern)

[Source: https://orm.drizzle.team/docs/connect-supabase — postgres-js + transaction pooler]

```ts
import "server-only";

import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error("DATABASE_URL is not set. Add it to .env.local (see .env.example).");
}

// `prepare: false` is required for Supabase's transaction pooler (no prepared statements).
const client = postgres(connectionString, { prepare: false });

// Story 1.4 will pass `{ schema }` here once app/lib/db/schema.ts exists.
export const db = drizzle({ client });
```

- **Import path is `@/app/lib/db/client`**, not `@/lib/...`. The `@` alias maps to the **repo root** (`tsconfig.json` `"@/*": ["./*"]`; mirrored in `vitest.config.ts`). The architecture doc's `@/lib/utils` example assumes an `app/`-rooted alias that this repo does **not** use — there is no `src/`, everything is under `app/`, so the real path is `@/app/lib/...`. Don't add a second alias.
- `server-only` throws at build time if the module is pulled into a client bundle — this is the AC#4 enforcement mechanism.

### `drizzle.config.ts` (authoritative pattern)

```ts
import { loadEnvConfig } from "@next/env";
import { defineConfig } from "drizzle-kit";

loadEnvConfig(process.cwd());

export default defineConfig({
  dialect: "postgresql",
  schema: "./app/lib/db/schema.ts", // created in Story 1.4
  out: "./supabase/migrations",
  dbCredentials: {
    url: process.env.DATABASE_URL!,
  },
});
```

- `out: "./supabase/migrations"` matches the documented project structure (Drizzle-generated SQL lives under `supabase/migrations/`, not a top-level `drizzle/` dir). [Source: architecture/project-structure-boundaries.md — `supabase/migrations/`]

### Supabase API keys — use the new publishable/secret keys, not legacy anon/service_role

[Source: https://supabase.com/docs/guides/api/api-keys]

Supabase replaced the legacy JWT-based `anon` / `service_role` keys with two new key types. Opt in via the dashboard (**Project Settings → API Keys**), which mints a default publishable key and one secret key.

| New key | Prefix | Replaces | Exposure | Env var (this project) |
|---|---|---|---|---|
| Publishable | `sb_publishable_…` | `anon` | Safe in browser / client / source | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` |
| Secret | `sb_secret_…` | `service_role` | **Server-only**; bypasses RLS | `SUPABASE_SECRET_KEY` |

- These are **API keys for the Supabase JS client** (Auth/Storage/REST) and are **independent of `DATABASE_URL`** — the Postgres connection string Drizzle uses. Story 1.3 only *consumes* `DATABASE_URL` in code; the publishable/secret keys are documented now and first consumed in Epic 5 (auth) / ingest (storage). Don't wire a Supabase JS client here.
- The `NEXT_PUBLIC_` prefix on the URL + publishable key is deliberate: both are public-safe and Epic 5's browser/SSR client will read them client-side, so naming them now is rename-free. The **secret key carries no prefix** — prefixing it would inline it into the browser bundle (env-variables doc above), which would be a credential leak. `DATABASE_URL` likewise stays unprefixed/server-only.
- Legacy keys still work until end-of-2026; we adopt the new ones now to avoid a forced migration later.

### `.env.example` (authoritative template — placeholders only)

```bash
# Supabase — Project Settings → API
NEXT_PUBLIC_SUPABASE_URL=https://your-project-ref.supabase.co
# Publishable key (sb_publishable_...) — client-safe, replaces the legacy anon key.
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_your-key

# Secret key (sb_secret_...) — SERVER-ONLY, replaces the legacy service_role key.
# Bypasses RLS. NEVER expose to the client or commit a real value.
SUPABASE_SECRET_KEY=sb_secret_your-key

# Postgres connection for Drizzle (Supabase → Connect → ORMs → Drizzle).
# Server-only. Use the transaction-pooler string for Vercel/serverless runtime.
DATABASE_URL=postgresql://postgres.your-project-ref:[YOUR-PASSWORD]@aws-0-<region>.pooler.supabase.com:6543/postgres
```

- `SUPABASE_SECRET_KEY` and `DATABASE_URL` are **non-`NEXT_PUBLIC_`** → server-only by Next.js default, and are the two secrets the AC#4 `server-only` guard protects.

### `.gitignore` fix (small but blocking AC#3)

Current `.gitignore` has a blanket `\.env*` (around line 34) under "env files". That pattern silently ignores `.env.example`, so a naive `git add .env.example` does nothing. Add the negation right after the `.env*` line:

```gitignore
# env files (can opt-in for committing if needed)
.env*
!.env.example
```

Verify with `git check-ignore -v .env.example` (should report **no** match / not ignored) and `git status` (should show it staged).

### Verifying connectivity (AC#1)

CI has no database, so this is a **manual** local check (do it once with real `.env.local`, then remove any scratch file):

```ts
// scratch-db-check.ts (temporary — delete after)
import { db } from "@/app/lib/db/client";
import { sql } from "drizzle-orm";

const rows = await db.execute(sql`select 1 as ok`);
console.log(rows);
```

Run with `npx tsx scratch-db-check.ts` (tsx is not a dependency — use `npx tsx`, or inline via `node --experimental-strip-types` if preferred). A returned row confirms AC#1. **Delete the scratch file** before committing — it must not ship.

### Previous story intelligence (Stories 1.1 `done`, 1.2 `done`)

[Source: `1-1-configure-project-tooling.md`, `1-2-establish-brand-theme-tokens.md`]

- **Package manager is npm, not pnpm.** All architecture/epic docs say `pnpm`; the repo uses **npm** (pnpm failed on this Windows machine). Use `npm install` / `npm run …`. Do **not** add a `packageManager` field or create `pnpm-lock.yaml`. (Architecture's `pnpm dev` etc. are aspirational — translate to npm.)
- **Tooling is live and strict:** `lint` = `eslint . --max-warnings=0`, plus `format:check`, `typecheck` (`tsc --noEmit`), `test` (`vitest run`). lefthook pre-commit auto-runs `eslint --fix` + `prettier --write` on staged files and **re-stages** them. CI runs all four on PR/push to `main`/`dev`. Keep the tree warning-clean or commit/CI fails.
- **Prettier enforced:** 2-space, double quotes, `printWidth: 100`, semicolons, LF endings (`.gitattributes` `* text=auto eol=lf`). New `.ts` files must conform — let lefthook/`format` fix them.
- **Vitest** is jsdom + Testing Library, `globals: true`, `@` alias → repo root, co-located `*.test.ts(x)`. The 1.2 `theme-tokens.test.ts` "read the file from disk and assert content" pattern is the model for the Task 6 guard test. `setupFiles` registers jest-dom; no per-file import needed.
- **Read Next.js docs before coding** (`AGENTS.md`) — already cited above.

### Naming & convention guardrails

[Source: architecture/implementation-patterns-consistency-rules.md]
- Non-component files are `kebab-case.ts`; `client.ts`, `drizzle.config.ts` are fine. Next.js/Drizzle convention filenames verbatim.
- **DB naming** (for 1.4, not now): tables `snake_case` plural, columns `snake_case`, PK `id`, FKs `{table_singular}_id`, timestamps `created_at`/`updated_at` `timestamptz`. Drizzle schema is the single source of truth — never write raw DDL outside migrations.
- **No `src/` dir** — everything under `app/`. Config files at root.
- **Server-only utilities** marked `"server-only"` (or `*.server.ts`). This story uses the `server-only` package import, which is the stronger build-time guarantee.

### Project Structure Notes

- `app/lib/db/client.ts` is the documented home for the Drizzle client. [Source: architecture/project-structure-boundaries.md — `app/lib/db/{schema.ts,client.ts,queries/,types.ts}`]
- `drizzle.config.ts` at repo root; migrations output to `supabase/migrations/`. Both match the documented structure.
- **Variance — `tailwind.config.ts` / `pnpm-lock.yaml` in the structure doc** are stale (Tailwind v4 is CSS-first per 1.2; npm not pnpm per 1.1). The `drizzle.config.ts`, `supabase/`, and `.env.example` entries in that doc **are** accurate and are what this story creates.
- **Variance — env var names:** architecture's secrets table says "Supabase service-role key only in server contexts." This story's `SUPABASE_*` / `DATABASE_URL` names match the Supabase + Drizzle official guides; keep them.

### Testing standards

[Source: 1.1/1.2 setup; architecture/core-architectural-decisions.md]
- Vitest + Testing Library, jsdom, co-located. **No live DB in unit tests / CI** — assert the server-only guard by reading the file, mirroring 1.2. Connectivity is a manual local check.
- axe-core / Lighthouse / Playwright gates are later stories (1.5 / 1.15) — not here.

### References

- [Source: `_bmad-output/planning-artifacts/epics.md#story-13-set-up-supabase-project-and-database-connection`] (AC)
- [Source: `_bmad-output/planning-artifacts/epics.md`] — AR6 (Supabase = DB/Auth/Storage; Drizzle for type-safe queries), AR7/AR8 (league-agnostic, `data_source` — for 1.4), AR9 (`audit_log` — for 1.4)
- [Source: `_bmad-output/planning-artifacts/architecture/core-architectural-decisions.md#Data-Architecture`] (PostgreSQL 16+ Supabase-managed; `drizzle-kit` migrations in repo; service-role key never bundled to client — NFR-S7)
- [Source: `_bmad-output/planning-artifacts/architecture/project-structure-boundaries.md`] (`app/lib/db/`, `supabase/migrations/`, `.env.example`, Web↔DB boundary: service role key never sent to client)
- [Source: `_bmad-output/planning-artifacts/architecture/implementation-patterns-consistency-rules.md`] (naming, server-only convention, Drizzle as schema source of truth)
- [Source: `node_modules/next/dist/docs/01-app/02-guides/environment-variables.md`] (`@next/env` for ORM config; non-`NEXT_PUBLIC_` = server-only)
- [Source: https://orm.drizzle.team/docs/connect-supabase] (postgres-js + `prepare: false` for transaction pooler)
- [Source: https://supabase.com/docs/guides/api/api-keys] (new publishable/secret keys replace legacy anon/service_role; legacy valid until end-2026)
- [Source: `tsconfig.json`, `vitest.config.ts`] (`@` alias → repo root)
- [Source: `.gitignore` current state] (`.env*` blanket ignore needs `!.env.example`)

## Dev Agent Record

### Agent Model Used

Claude Opus 4.8 (1M context) — claude-opus-4-8[1m]

### Debug Log References

- Installed `drizzle-orm@^0.45.2`, `postgres@^3.4.9`, `server-only@^0.0.1` (deps) and `drizzle-kit@^0.31.10`, `@next/env@^16.2.7` (devDeps) via npm. `npm audit` reports moderate transitive advisories from the drizzle-kit/esbuild toolchain — left as-is (dev-only CLI; `audit fix --force` would break pins).
- `drizzle({ client })` (object form) typechecks under drizzle-orm 0.45; no positional-arg change needed.
- Guard test first used `fileURLToPath(import.meta.url)` → vitest threw `The URL must be of scheme file`. Switched to the repo's established `path.resolve(process.cwd(), "app/lib/db/client.ts")` disk-read pattern (same as 1.2's `theme-tokens.test.ts`). 38 tests pass.
- Connectivity (AC#1) took three tries on the **credential** (all user-side, none code): (1) password had unencoded brackets/specials → `ERR_INVALID_URL`; (2) password's unencoded `?`/`@` made the URL parser read host as `postgres` → `ENOTFOUND`; (3) after a password reset to alphanumeric, `select 1` returned `{ ok: 1 }`. Diagnosed with a **masked** scratch script (never printed the password).
- `npx drizzle-kit check` → "Everything's fine" (config loads, env resolved). It auto-created `supabase/migrations/meta/_journal.json`; removed it so 1.3 ships only `.gitkeep` (Story 1.4's `drizzle-kit generate` will create the real journal).

### Completion Notes List

**What was built (all 4 ACs satisfied):**
- `app/lib/db/client.ts` — Drizzle client over postgres-js, `import "server-only"` first line, `prepare: false` (Supabase transaction pooler), fail-fast on missing `DATABASE_URL`. Exported as bare `db` (no schema yet — 1.4 adds `{ schema }`). **AC#1** verified live: `select 1` → `{ ok: 1 }`.
- `drizzle.config.ts` — `dialect: postgresql`, `schema: ./app/lib/db/schema.ts` (created in 1.4), `out: ./supabase/migrations`, `dbCredentials.url` from `DATABASE_URL`; env loaded via `@next/env` `loadEnvConfig`. **AC#2** verified via `drizzle-kit check`.
- `.env.example` documents all four vars with placeholders + comments; `.gitignore` gains `!.env.example` so the shape is trackable while `.env.local` / `.env*` stay ignored (verified via `git check-ignore`). **AC#3**.
- `server-only` convention documented in CONTRIBUTING.md ("Environment & Secrets"); guard test `app/lib/db/client.test.ts` asserts `client.ts` imports `server-only`, reads `DATABASE_URL`, and sets `prepare: false`. **AC#4**.
- `db:generate` / `db:migrate` npm scripts added for Story 1.4.

**Decisions / deviations (intentional):**
1. **New Supabase API keys, not legacy** — `.env.example` uses `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (replaces anon) + `SUPABASE_SECRET_KEY` (replaces service_role), per Calvin's call (2026-06-04). Supersedes the epic's `SUPABASE_ANON_KEY`/`SUPABASE_SERVICE_ROLE_KEY` names. Legacy keys work only until end-2026.
2. **API keys documented but not consumed** — only `DATABASE_URL` is read in 1.3 code. The publishable/secret keys feed the Supabase JS client (auth/storage), first consumed in Epic 5 / ingest. No Supabase JS client built here (kept in scope).
3. **No live DB test in CI** — connectivity is a manual local check (CI has no DB); the committed test guards the server-only convention instead, mirroring 1.2.

**⚠️ Flag for follow-up:**
- **`DATABASE_URL` currently uses the DIRECT connection** (`db.<ref>.supabase.co:5432`), not the transaction pooler (`...pooler.supabase.com:6543`). The connection works and AC#1 passes, but **before the first Vercel deploy** switch the runtime `DATABASE_URL` to the transaction pooler (the `prepare: false` already in `client.ts` is required for it). The direct/session connection is actually the right one for `drizzle-kit migrate` in Story 1.4, so a `DATABASE_URL` (pooler, runtime) + `DIRECT_URL` (direct, migrations) split is likely warranted in 1.4 — noted there. Added to deferred-work.

### File List

**Created**
- `app/lib/db/client.ts` — Drizzle client (server-only, postgres-js, `prepare: false`)
- `app/lib/db/client.test.ts` — server-only convention guard test
- `drizzle.config.ts` — drizzle-kit config (env via `@next/env`)
- `.env.example` — committed env shape (placeholders)
- `supabase/migrations/.gitkeep` — keeps the migration output dir tracked

**Modified**
- `.gitignore` — added `!.env.example` exception
- `package.json` / `package-lock.json` — added drizzle-orm, postgres, server-only, drizzle-kit, @next/env; added `db:generate` / `db:migrate` scripts
- `CONTRIBUTING.md` — added "Environment & Secrets" section (server-only secret convention, new Supabase keys)

### Change Log

- 2026-06-04 — Story 1.3 implemented. Supabase Postgres connected via Drizzle (postgres-js, `prepare: false`); `drizzle.config.ts`, `.env.example` (+ `.gitignore` fix), and the server-only secret convention + guard test delivered. Adopted Supabase's new publishable/secret API keys. lint/format/typecheck/test (38) green; `drizzle-kit check` passes; live `select 1` confirmed. Status: in-progress → review.

## Review Findings

Code review 2026-06-04 (Blind Hunter + Edge Case Hunter + Acceptance Auditor). 3 patch, 2 deferred, 9 dismissed as noise/by-design. All 4 ACs functionally satisfied.

- [x] [Review][Patch] `drizzle.config.ts` uses `process.env.DATABASE_URL!` with no fail-fast guard — inconsistent with `client.ts`; an unset var yields `url: undefined` and an opaque drizzle-kit error [drizzle.config.ts:12] — FIXED: added a fail-fast `databaseUrl` guard mirroring `client.ts`
- [x] [Review][Patch] Guard test assertions match commented-out source — `/^\s*import .../m`, `toContain("process.env.DATABASE_URL")`, and `/prepare:\s*false/` all pass even if the corresponding lines are commented out, so the AC#4 guard can silently rot [app/lib/db/client.test.ts:13,17,21] — FIXED: strip `//` and `/* */` comments from the source before asserting
- [x] [Review][Patch] `DATABASE_URL` guard only catches unset/empty — whitespace-only or malformed values pass `if (!connectionString)` and surface as an opaque `postgres()` error later; a `.trim()` check fails fast [app/lib/db/client.ts:6] — FIXED: read `process.env.DATABASE_URL?.trim()`
- [x] [Review][Defer] Runtime `DATABASE_URL` uses the DIRECT connection (not the transaction pooler the Dev Notes recommend); no `DATABASE_URL`/`DIRECT_URL` split for migrations, and `@next/env` `loadEnvConfig` skips `.env.local` under `NODE_ENV=production` (CI migrations) [drizzle.config.ts:5] — deferred, resolve before first Vercel deploy / in Story 1.4 (already flagged in Completion Notes)
- [x] [Review][Defer] `db` opens an eager module-scope connection pool with no `max`/`connect_timeout`/`idle_timeout` and throws at import time — risks pooler exhaustion / hangs on serverless once consumed [app/lib/db/client.ts:12] — deferred, revisit when `db` is first imported by a route under load (no consumers in 1.3)
