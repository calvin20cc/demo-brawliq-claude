# Story 4.2: Create Predictions and Prediction-Outcomes Tables

Status: done

## Story

As a **developer**,
I want **`predictions` and `prediction_outcomes` tables in the canonical schema**,
So that **the ML service can write predictions and the web can read them for display**.

## Acceptance Criteria

[Source: epics.md#Story-4.2]

1. **Given** the Drizzle schema convention is established (Story 1.4),
   **When** I generate a migration adding `predictions (fight_id FK, prob_fighter_a, confidence_band, model_version, generated_at, calibration_bucket)` and `prediction_outcomes (fight_id FK, actual_winner_id, completed_at)`,
   **Then** the migration applies cleanly via `drizzle-kit migrate`.

2. **And** `predictions` has a UNIQUE constraint on `(fight_id, model_version)` to allow A/B model rollouts later.

3. **And** the ML service can write rows via `supabase-py`; the web can read via Drizzle.

4. **And** RLS allows public read of `predictions` (no PII) and admin-only write.

## Scope Guardrails (read before coding)

**In scope (files to create or update):**
- `app/lib/db/schema.ts` — UPDATE: add `predictions` and `predictionOutcomes` table definitions
- `supabase/migrations/0007_xxx.sql` — NEW (auto-generated filename by `npm run db:generate`)
- `supabase/migrations/0008_predictions_triggers_rls.sql` — NEW (hand-authored: set_updated_at triggers + RLS policies)
- `supabase/migrations/meta/_journal.json` — UPDATE: add journal entry for the hand-authored 0008 migration

**Out of scope for 4.2:**
- Any ML model code, training, inference, or prediction endpoints — those are stories 4.3.x and 4.4
- `supabase-py` integration code in `packages/ml-service/` — add in the first story that actually writes predictions (4.4/4.5)
- `SUPABASE_URL` / `SUPABASE_SECRET_KEY` env vars in `packages/ml-service/config.py` — deferred to the story that first reads/writes DB (same pattern as 4.1 intentionally omitting them)
- UI components or Drizzle queries for displaying predictions — 4.6 and 4.7
- Fight result ingestion into `prediction_outcomes` — 4.5 (webhook listener)
- Applying the migration to the live Supabase instance — manual carry-forward step (same pattern as stories 1-4, 1-7)
- Adding explicit write policies beyond service_role — ML service uses service_role which bypasses RLS

## Tasks / Subtasks

- [x] **Task 1: Read existing schema and migration patterns** (AC 1, 2)
  - [x] 1.1 Read `app/lib/db/schema.ts` fully — understand `baseColumns`, `factColumns`, existing column types, CHECK constraint syntax, uniqueIndex/index patterns.
  - [x] 1.2 Read `supabase/migrations/0001_set_updated_at_trigger.sql` — this is the exact trigger pattern to replicate for the two new tables.
  - [x] 1.3 Read `supabase/migrations/meta/_journal.json` — understand the journal entry format (idx, version, when, tag, breakpoints) needed for the hand-authored migration.
  - [x] 1.4 Read `supabase/migrations/0000_naive_captain_cross.sql` — understand the DDL column format that drizzle-kit generates, to verify the generated 0007 SQL looks correct.

- [x] **Task 2: Update Drizzle schema** (AC 1, 2, 3)
  - [x] 2.1 In `app/lib/db/schema.ts`, add `doublePrecision` to the import from `"drizzle-orm/pg-core"`.
  - [x] 2.2 Add the `predictions` table export:
    - Spread `baseColumns` (id, created_at, updated_at) — do NOT spread `factColumns`; these are ML system tables, not fight-domain fact tables (no league_id/data_source needed, same precedent as `ingestRuns`, `auditLog`)
    - `fightId`: `uuid("fight_id").notNull().references(() => fights.id)` — FK to fights; no cascade delete (keep predictions even if fight row is modified)
    - `probFighterA`: `doublePrecision("prob_fighter_a").notNull()` — model's probability that fighter_a wins (0.0–1.0)
    - `confidenceBand`: `text("confidence_band").notNull()` — categorical label (e.g. "low"/"medium"/"high"); exact values defined by 4.3.x model training, text is the correct type here
    - `modelVersion`: `text("model_version").notNull()` — semver string (e.g. "1.0.0"); the per-(fight, model_version) UNIQUE constraint enables A/B rollout
    - `generatedAt`: `timestamp("generated_at", { withTimezone: true }).notNull()` — when the ML service generated this prediction
    - `calibrationBucket`: `text("calibration_bucket").notNull()` — probability bin label; exact values defined by 4.3.x
    - Table-level constraints (second argument to `pgTable`):
      - `uniqueIndex("idx_predictions_fight_id_model_version").on(t.fightId, t.modelVersion)` — one prediction row per (fight, model); enables upsert in 4.4
      - `index("idx_predictions_fight_id").on(t.fightId)` — for fetching all predictions for a given fight
      - `check("predictions_prob_range", sql\`\${t.probFighterA} >= 0 AND \${t.probFighterA} <= 1\`)` — guards against out-of-range ML output reaching the DB
  - [x] 2.3 Add the `predictionOutcomes` table export:
    - Spread `baseColumns` (id, created_at, updated_at)
    - `fightId`: `uuid("fight_id").notNull().references(() => fights.id)` — FK to fights
    - `actualWinnerId`: `uuid("actual_winner_id").references(() => fighters.id)` — nullable: NULL represents draw or no-contest
    - `completedAt`: `timestamp("completed_at", { withTimezone: true }).notNull()` — when the fight result was officially recorded
    - Table-level constraints:
      - `uniqueIndex("idx_prediction_outcomes_fight_id").on(t.fightId)` — at most one outcome row per fight (fight results are deterministic); enables the Story 4.5 webhook UPSERT pattern

- [x] **Task 3: Generate the Drizzle migration** (AC 1)
  - [x] 3.1 Run `npm run db:generate` from the project root. This produces `supabase/migrations/0007_<random-name>.sql`.
  - [x] 3.2 Open the generated SQL file and verify it contains:
    - `CREATE TABLE "predictions"` with all expected columns
    - `CREATE TABLE "prediction_outcomes"` with all expected columns
    - `CREATE UNIQUE INDEX "idx_predictions_fight_id_model_version"` and `"idx_prediction_outcomes_fight_id"`
    - `CREATE INDEX "idx_predictions_fight_id"`
    - The CHECK constraint on `prob_fighter_a`
    - FK constraints referencing `fights` and `fighters`
  - [x] 3.3 Run `npm run db:generate` a second time and confirm it exits 0 with no new files (confirms schema and generated SQL are in sync).

- [x] **Task 4: Hand-author RLS + triggers migration** (AC 4)
  - [x] 4.1 Create `supabase/migrations/0008_predictions_triggers_rls.sql` with:
    - `set_updated_at` triggers for both tables (same pattern as migration 0001 — the `set_updated_at()` function already exists, do not recreate it)
    - `ALTER TABLE "predictions" ENABLE ROW LEVEL SECURITY;`
    - `CREATE POLICY "predictions_public_read" ON "predictions" FOR SELECT USING (true);` — allows anon + authenticated roles to read; no PII in this table
    - `ALTER TABLE "prediction_outcomes" ENABLE ROW LEVEL SECURITY;`
    - `CREATE POLICY "prediction_outcomes_public_read" ON "prediction_outcomes" FOR SELECT USING (true);`
    - No explicit write policies: absence of an INSERT/UPDATE/DELETE policy for anon/authenticated implicitly denies. The ML service writes via `service_role` key (bypasses RLS entirely).
  - [x] 4.2 Add a journal entry to `supabase/migrations/meta/_journal.json`:
    ```json
    {
      "idx": 8,
      "version": "7",
      "when": <current epoch ms>,
      "tag": "0008_predictions_triggers_rls",
      "breakpoints": true
    }
    ```
    The `tag` must exactly match the filename (without `.sql`). Use the actual current epoch timestamp in ms.

- [x] **Task 5: Validate gates** (all ACs)
  - [x] 5.1 `npm run typecheck` — 0 TypeScript errors (schema.ts changes compile cleanly).
  - [x] 5.2 `npm run lint` — 0 lint errors (no unused imports, no format issues).
  - [x] 5.3 `npm run db:generate` — exits 0 with no new migration files (schema and generated SQL are in sync).
  - [x] 5.4 `npm test` — 510/510 tests pass (schema.test.ts EXPECTED_TABLES updated to include `predictions` and `predictionOutcomes`).

## Dev Notes

### Table category: ML operational — do NOT spread factColumns

`predictions` and `prediction_outcomes` are ML system output tables, not fight-domain fact tables. This is a critical distinction:

- **Do NOT spread `factColumns`** (`league_id`, `data_source`) — those fields track external data provenance (UFC Stats scraper etc.). ML model output originates from this system, not an external source.
- **DO spread `baseColumns`** (`id`, `created_at`, `updated_at`) — every table in this project uses these. The `set_updated_at()` trigger (defined in migration 0001) keeps `updated_at` current after each UPDATE.
- Precedent: `ingestRuns`, `revalidateIdempotencyKeys`, and `auditLog` are all operational tables without `factColumns`.

### Column types rationale

| Column | Drizzle type | Postgres DDL | Reason |
|---|---|---|---|
| `prob_fighter_a` | `doublePrecision` | `double precision` | ML models output Python `float` (64-bit IEEE 754); 8-byte PG double matches exactly |
| `confidence_band` | `text` | `text` | Categorical label; exact values ("low"/"medium"/"high") defined by 4.3.x feature engineering — use text to avoid premature enum lock-in |
| `model_version` | `text` | `text` | Semver string; text is correct — not an enum since versions change with every model release |
| `generated_at` | `timestamp` + `withTimezone: true` | `timestamptz` | ML inference time; always store timezone-aware timestamps |
| `calibration_bucket` | `text` | `text` | Probability bin label (e.g., "0.50-0.55"); values defined by 4.3.c calibration story |
| `actual_winner_id` | `uuid` (nullable, no `.notNull()`) | `uuid` | NULL = draw or no-contest; referencing `fighters.id` without `.notNull()` makes it optional |
| `completed_at` | `timestamp` + `withTimezone: true` | `timestamptz` | Fight completion time; timezone-aware |

### CHECK constraint on prob_fighter_a

Add a DB-level constraint: `prob_fighter_a >= 0 AND prob_fighter_a <= 1`. This protects against:
- A buggy model emitting values outside [0, 1]
- A misconfigured sigmoid/softmax producing NaN-adjacent floats
- A future A/B model accidentally writing a raw logit instead of a calibrated probability

The Python ML code should also validate before writing, but the DB constraint is the backstop. See the `fights` table for how `check()` is used in this schema.

### UNIQUE on predictions(fight_id, model_version)

This is the A/B rollout mechanism. Multiple model versions can coexist for the same fight:
- model v1.0.0 predicts fight X → row (fight_x, "1.0.0")
- model v2.0.0 predicts fight X → row (fight_x, "2.0.0")

The constraint enables idempotent UPSERT in Story 4.4:
```sql
INSERT INTO predictions (fight_id, model_version, ...) VALUES (...)
ON CONFLICT (fight_id, model_version) DO UPDATE SET prob_fighter_a = EXCLUDED.prob_fighter_a, ...
```

### UNIQUE on prediction_outcomes(fight_id)

A fight has exactly one result (or null for draw/no-contest). The Story 4.5 webhook will UPSERT:
```sql
INSERT INTO prediction_outcomes (fight_id, actual_winner_id, completed_at) VALUES (...)
ON CONFLICT (fight_id) DO UPDATE SET actual_winner_id = EXCLUDED.actual_winner_id, completed_at = EXCLUDED.completed_at
```
Making `fight_id` UNIQUE in `prediction_outcomes` enforces this invariant at the DB layer.

### RLS: service_role bypasses entirely; anon gets read-only

In Supabase:
- `anon` key (publishable key) → Supabase grants the `anon` Postgres role → blocked by RLS unless an explicit SELECT policy exists
- `service_role` key (secret key) → Supabase bypasses RLS entirely → ML service can always INSERT/UPDATE

Policy design for this story:
```sql
-- predictions: enable RLS, allow public read, no write for anon/authenticated
ALTER TABLE "predictions" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "predictions_public_read" ON "predictions"
  FOR SELECT USING (true);

-- prediction_outcomes: same pattern
ALTER TABLE "prediction_outcomes" ENABLE ROW LEVEL SECURITY;
CREATE POLICY "prediction_outcomes_public_read" ON "prediction_outcomes"
  FOR SELECT USING (true);
```

"Admin-only write" in this context means the ML service uses `service_role` — there is no human admin writing to these tables directly. Do not add an `authenticated` or `role=admin` JWT write policy in this story.

### Hand-authored migration: journal entry is mandatory

drizzle-kit tracks applied migrations in `supabase/migrations/meta/_journal.json`. When creating migration 0008 by hand, you must also add its entry to the journal. Without the journal entry, `npm run db:migrate` will not apply it. The journal entry format (from existing entries):

```json
{
  "idx": 8,
  "version": "7",
  "when": 1753056000000,
  "tag": "0008_predictions_triggers_rls",
  "breakpoints": true
}
```

Use the current epoch time in milliseconds for `when`. The `idx` must be the next sequential integer (the last existing entry is idx 6 for 0006). The `tag` must match the filename without `.sql`.

### CRITICAL: never regenerate existing migrations

From the `schema.ts` comment (line 21-25):
> IMPORTANT: triggers and the audit_log append-only exception live ONLY in hand-authored SQL migrations. Do NOT regenerate migrations from scratch; doing so silently drops both behaviors. New migrations are additive on top of the existing ones.

This means: run `npm run db:generate` exactly ONCE (Task 3.1) to generate the 0007 migration. Never run `drizzle-kit push` or delete/regenerate existing migration files. The generated file is committed as-is.

### set_updated_at trigger: function already exists

Migration 0001 created the `set_updated_at()` function for the initial tables. For migration 0008, you only need to CREATE the triggers — do NOT redefine the function:

```sql
-- Triggers for set_updated_at (function already exists from migration 0001)
CREATE TRIGGER trg_predictions_updated_at BEFORE UPDATE ON "predictions"
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
CREATE TRIGGER trg_prediction_outcomes_updated_at BEFORE UPDATE ON "prediction_outcomes"
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
```

### Applying to live Supabase (carry-forward)

Like stories 1-4, 1-7, and others, applying to the live Supabase instance is a manual follow-up step after this story is merged:
```
npm run db:migrate
```
This requires `.env.local` with valid `DATABASE_URL` and `DIRECT_URL`. Document this in Completion Notes.

### Downstream story dependencies

These two tables unblock several later stories — do not add extra columns speculatively for them:
- **Story 4.4** uses `predictions` (ML service writes prediction rows via supabase-py)
- **Story 4.5** uses `prediction_outcomes` (webhook UPSERT when fight results are ingested)
- **Story 4.6** reads `predictions` (UI components for prediction display)
- **Story 4.7** joins `predictions` + `prediction_outcomes` (fight hero section — predictions vs actuals)

### References

- [Source: epics.md#Story-4.2] — acceptance criteria and column specification
- [Source: app/lib/db/schema.ts] — existing table conventions (baseColumns, factColumns, check constraint pattern, uniqueIndex/index usage)
- [Source: supabase/migrations/0001_set_updated_at_trigger.sql] — trigger pattern to replicate for both new tables
- [Source: supabase/migrations/meta/_journal.json] — journal entry format for hand-authored migration
- [Source: supabase/migrations/0000_naive_captain_cross.sql] — drizzle-kit DDL format reference
- [Source: architecture/core-architectural-decisions.md] — RLS authorization model (service_role bypasses RLS; `anon` role for public reads)

## Dev Agent Record

### Agent Model Used

claude-sonnet-4-6 (story creation + implementation)

### Debug Log References

- `schema.test.ts` maintains an explicit `EXPECTED_TABLES` list. Adding two new tables caused the "defines all canonical tables (AC#1)" test to fail until `predictions` and `predictionOutcomes` were appended to the list.
- `drizzle-kit generate` automatically appended the 0007 journal entry to `_journal.json` during generation, so only the 0008 hand-authored entry needed to be added manually.

### Completion Notes List

- Added `doublePrecision` import to `app/lib/db/schema.ts` and appended `predictions` and `predictionOutcomes` table definitions. Neither table uses `factColumns` (no league_id/data_source) — correct, as ML output is system-provenance, not external-source data.
- `predictions` table: 6 columns beyond baseColumns; UNIQUE on `(fight_id, model_version)` enables A/B rollout + Story 4.4 UPSERT; CHECK `prob_fighter_a BETWEEN 0 AND 1` guards ML output; regular index on `fight_id` for fight-page queries.
- `predictionOutcomes` table: UNIQUE on `fight_id` enforces one outcome per fight; `actual_winner_id` nullable for draw/no-contest.
- Generated `supabase/migrations/0007_premium_marvel_zombies.sql` via `npm run db:generate`; verified all tables/indexes/FKs/CHECK present; confirmed second run exits 0 (no drift).
- Hand-authored `supabase/migrations/0008_predictions_triggers_rls.sql`: set_updated_at triggers for both tables (function from migration 0001 reused); RLS enabled with public SELECT policy; no write policy for anon/authenticated (implicit deny); service_role bypasses RLS.
- Updated `supabase/migrations/meta/_journal.json` with idx=8 entry for 0008.
- Updated `app/lib/db/schema.test.ts` EXPECTED_TABLES to include both new tables.
- Gates: typecheck 0 errors, lint 0 errors, db:generate no drift, 510/510 tests pass.
- **FOLLOW-UP (carry-forward):** Run `npm run db:migrate` after merging, with valid `.env.local` (DATABASE_URL + DIRECT_URL), to apply migrations 0007 and 0008 to the live Supabase instance.

### File List

app/lib/db/schema.ts
app/lib/db/schema.test.ts
supabase/migrations/0007_last_grandmaster.sql
supabase/migrations/0008_predictions_triggers_rls.sql
supabase/migrations/meta/_journal.json

### Review Findings

- [x] [Review][Patch] Redundant `idx_predictions_fight_id` — the composite UNIQUE index on `(fight_id, model_version)` already serves fight_id-only lookups via the leftmost prefix rule; the standalone index wastes storage and adds double maintenance cost on INSERT/UPDATE [app/lib/db/schema.ts]
- [x] [Review][Patch] No index on `prediction_outcomes.actual_winner_id` — FK column with no index will cause a full sequential scan for any query filtering by winner (e.g. "find all fights won by fighter X"); this FK join pattern is expected once Story 4.7 is implemented [app/lib/db/schema.ts]
- [x] [Review][Defer] `actual_winner_id` accepts any fighter, not just the fight participants — mirrors the gap in `fights.winner_id`; a DB-level guard requires a trigger (CHECK constraints cannot cross-reference other tables in PG); deferred to Story 4.5 when the webhook logic can validate the winner identity [app/lib/db/schema.ts] — deferred, requires trigger
- [x] [Review][Defer] `confidence_band` and `calibration_bucket` are unconstrained text — empty strings or out-of-vocabulary labels silently accepted; deferred to 4.3.x when valid value sets are defined [app/lib/db/schema.ts] — deferred, values not yet defined
- [x] [Review][Defer] `double precision` vs `numeric` for `prob_fighter_a` — intentional choice for ML float compatibility; `numeric(5,4)` gives exact decimal representation but ML models output Python float (64-bit); low severity, revisit if calibration drift observed [app/lib/db/schema.ts] — deferred, intentional design choice
- [x] [Review][Defer] `ON DELETE no action` for `fight_id` FK — inconsistent with rounds which got CASCADE in migration 0005; predictions and prediction_outcomes will block fight deletion; intentional per dev notes but asymmetric [app/lib/db/schema.ts] — deferred, intentional per dev notes
- [x] [Review][Defer] No draw probability column — `prob_fighter_a` implies `prob_fighter_b = 1 - prob_fighter_a`; draw probability is unrepresentable; calibration accuracy for drawn bouts is undefined; architectural limitation for the 4.x ML epic [app/lib/db/schema.ts] — deferred, out of scope for 4.2

### Change Log

- Applied code-review patches: removed redundant `idx_predictions_fight_id` (leftmost-prefix rule), added `idx_prediction_outcomes_actual_winner_id` (FK index for Story 4.7 winner queries); regenerated 0007 migration as `0007_last_grandmaster.sql`; gates: typecheck 0 errors, lint 0 errors, 510/510 tests pass (2026-07-21)
- Added `predictions` and `predictionOutcomes` Drizzle table definitions with migrations and RLS (2026-07-21)
