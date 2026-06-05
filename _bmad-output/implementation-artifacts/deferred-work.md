# Deferred Work

Items surfaced during reviews that are real but not actionable in their originating story.

## Deferred from: code review of story-1.1 (2026-06-03)

- **AC#4 "failure blocks merge" requires manual setup** — The `.github/workflows/ci.yml` workflow runs lint/format/typecheck/test, but does not gate merges by itself. The repo owner must enable branch protection (Settings → Branches → Require status checks) and mark the `Lint · Typecheck · Format · Test` check as required on `main` (and `dev`). Documented in CONTRIBUTING.md.
- **AC#3 commit-blocking not empirically verified** — lefthook pre-commit config would block a failing lint by inspection, but Task 4.4 deferred the actual smoke-commit test. Next developer should make a deliberately-failing commit to confirm the hook aborts it.
- **Naming-convention ESLint rules unenforced** — The architecture (`implementation-patterns-consistency-rules.md`) expects ESLint to warn on naming-convention violations (camelCase/PascalCase/SCREAMING_SNAKE_CASE, boolean `is/has/can/should` prefixes). Story 1.1 intentionally deferred type-aware / `@typescript-eslint/naming-convention` rules for lint performance. Revisit in a later story if convention drift appears in reviews.

## Deferred from: story-1.3 (2026-06-04)

- **`DATABASE_URL` uses the direct connection, not the transaction pooler** — Story 1.3 verified connectivity against the Supabase direct connection (`db.<ref>.supabase.co:5432`). For Vercel/serverless runtime the app should use the **transaction pooler** (`...pooler.supabase.com:6543`); `client.ts` already sets the required `prepare: false`. Action: set the runtime `DATABASE_URL` (Vercel env) to the pooler string before first deploy. Likely introduce a `DATABASE_URL` (pooler, runtime) + `DIRECT_URL` (direct/session, migrations) split in **Story 1.4**, since `drizzle-kit migrate` prefers a direct/session connection for DDL.
- **`npm audit` moderate advisories from drizzle-kit toolchain** — `drizzle-kit`'s transitive deps (esbuild et al.) report moderate advisories. Dev-only CLI, not shipped to runtime. Revisit on a drizzle-kit upgrade; do not `audit fix --force` (breaks pins).

## Deferred from: code review of story-1.3 (2026-06-04)

- **Direct connection + no migration/runtime URL split + env-load precedence** — Reinforces the dev-deferred pooler item above: (1) runtime `DATABASE_URL` must move to the transaction pooler before first Vercel deploy; (2) likely add a `DATABASE_URL` (pooler, runtime) + `DIRECT_URL` (direct, migrations) split in Story 1.4; (3) `@next/env` `loadEnvConfig(process.cwd())` in `drizzle.config.ts` loads `.env.local` only in dev — under `NODE_ENV=production` (CI migrations) it will skip `.env.local`, so CI migration runs need env supplied explicitly. Resolve in Story 1.4 when migrations go live.
- **Eager module-scope connection pool, no timeouts** — `app/lib/db/client.ts` constructs `postgres(connectionString, { prepare: false })` at import time with no `max`/`connect_timeout`/`idle_timeout`, and the missing-`DATABASE_URL` `throw` runs at import (not call) time. No module imports `db` yet, so this is latent. When the first route/query consumer lands (Story 1.5+), revisit: add connect/idle timeouts and consider a `globalThis`-cached lazy singleton to avoid connection storms on serverless cold starts.
