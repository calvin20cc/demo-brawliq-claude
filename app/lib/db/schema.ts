import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

// Convention columns (AC#3) spread into every table so id/timestamps stay consistent.
// `defaultRandom()` emits `gen_random_uuid()` (UUID v4); native `uuidv7()` is Postgres 18+
// only, which Supabase does not yet run, so v4 satisfies the "v7 if supported, else v4" rule.
// `updated_at` is kept current by the `set_updated_at()` trigger (see the trigger migration),
// not an app-level hook, because the Python ingest worker writes outside Drizzle.
//
// IMPORTANT: triggers (set_updated_at, and the audit_log append-only exception that
// drops it) live ONLY in the hand-authored SQL migrations — drizzle-kit does not derive
// triggers from this schema. Do NOT regenerate migrations from scratch; doing so silently
// drops both behaviors. New migrations are additive on top of the existing ones.
const baseColumns = {
  id: uuid("id").primaryKey().defaultRandom(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
};

// Native Postgres enums (never stringly-typed columns) per the naming rules.
export const fightStatus = pgEnum("fight_status", ["scheduled", "completed", "cancelled"]);
export const ingestStatus = pgEnum("ingest_status", ["running", "success", "failed"]);
export const followTargetType = pgEnum("follow_target_type", ["fighter", "fight", "event"]);
export const dataExportStatus = pgEnum("data_export_status", ["pending", "ready", "failed"]);

// ── Dimension ───────────────────────────────────────────────────────────────
// `leagues` IS the league dimension, so it carries no league_id/data_source.
export const leagues = pgTable(
  "leagues",
  {
    ...baseColumns,
    slug: text("slug").notNull(),
    name: text("name").notNull(),
  },
  (t) => [uniqueIndex("idx_leagues_slug").on(t.slug)]
);

// ── Fact tables ───────────────────────────────────────────────────────────────
// Every fact table carries league_id (AR7) + data_source (AR8). Spread like
// baseColumns so the FK target and nullability stay identical across all four.
const factColumns = {
  leagueId: uuid("league_id")
    .notNull()
    .references(() => leagues.id),
  dataSource: text("data_source").notNull(),
};

// Natural key: one fighter per (league, slug).
export const fighters = pgTable(
  "fighters",
  {
    ...baseColumns,
    ...factColumns,
    slug: text("slug").notNull(),
    fullName: text("full_name").notNull(),
    nickname: text("nickname"),
    isActive: boolean("is_active").notNull().default(true),
    stance: text("stance"),
  },
  (t) => [uniqueIndex("idx_fighters_league_id_slug").on(t.leagueId, t.slug)]
);

// Natural key: one event per (league, slug).
export const events = pgTable(
  "events",
  {
    ...baseColumns,
    ...factColumns,
    slug: text("slug").notNull(),
    name: text("name").notNull(),
    eventDate: timestamp("event_date", { withTimezone: true }),
    location: text("location"),
  },
  (t) => [uniqueIndex("idx_events_league_id_slug").on(t.leagueId, t.slug)]
);

// Natural key: one fight per (event, fighter_a, fighter_b). winner_id is set post-fight.
export const fights = pgTable(
  "fights",
  {
    ...baseColumns,
    ...factColumns,
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id),
    fighterAId: uuid("fighter_a_id")
      .notNull()
      .references(() => fighters.id),
    fighterBId: uuid("fighter_b_id")
      .notNull()
      .references(() => fighters.id),
    weightClass: text("weight_class").notNull(),
    scheduledRounds: integer("scheduled_rounds").notNull(),
    boutOrder: integer("bout_order"),
    status: fightStatus("status").notNull().default("scheduled"),
    winnerId: uuid("winner_id").references(() => fighters.id),
    method: text("method"),
    endRound: integer("end_round"),
  },
  (t) => [
    // NOTE: this natural key is order-sensitive — the same bout ingested with fighter A/B
    // swapped will NOT collide here. Ingest (Story 1.7) must emit a canonical A/B ordering
    // (e.g. by fighter slug) for this index to dedupe rematches correctly.
    uniqueIndex("idx_fights_event_id_fighter_a_id_fighter_b_id").on(
      t.eventId,
      t.fighterAId,
      t.fighterBId
    ),
    index("idx_fights_event_id").on(t.eventId),
    // A bout is between two distinct fighters...
    check("fights_distinct_fighters", sql`${t.fighterAId} <> ${t.fighterBId}`),
    // ...and the winner, when recorded, must be one of those two.
    check(
      "fights_winner_is_participant",
      sql`${t.winnerId} IS NULL OR ${t.winnerId} IN (${t.fighterAId}, ${t.fighterBId})`
    ),
  ]
);

// Natural key: one row per (fight, fighter, round). Stat columns are a representative
// set; Story 1.7's UFCStats parser may add more via a follow-up migration.
export const rounds = pgTable(
  "rounds",
  {
    ...baseColumns,
    ...factColumns,
    fightId: uuid("fight_id")
      .notNull()
      .references(() => fights.id, { onDelete: "cascade" }),
    fighterId: uuid("fighter_id")
      .notNull()
      .references(() => fighters.id),
    roundNumber: integer("round_number").notNull(),
    knockdowns: integer("knockdowns"),
    sigStrikesLanded: integer("sig_strikes_landed"),
    sigStrikesAttempted: integer("sig_strikes_attempted"),
    takedownsLanded: integer("takedowns_landed"),
    takedownsAttempted: integer("takedowns_attempted"),
    controlTimeSeconds: integer("control_time_seconds"),
  },
  (t) => [
    uniqueIndex("idx_rounds_fight_id_fighter_id_round_number").on(
      t.fightId,
      t.fighterId,
      t.roundNumber
    ),
    index("idx_rounds_fighter_id").on(t.fighterId),
  ]
);

// ── Operational tables ──────────────────────────────────────────────────────
// No league_id/data_source — these track system activity, not fight facts.

// Columns per Story 1.7's ingest contract.
export const ingestRuns = pgTable("ingest_runs", {
  ...baseColumns,
  source: text("source").notNull(),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
  status: ingestStatus("status").notNull().default("running"),
  recordsProcessed: integer("records_processed").notNull().default(0),
  error: text("error"),
});

// ── ML prediction tables ─────────────────────────────────────────────────────
// Not fact tables — no league_id/data_source. ML output has system provenance,
// not external-source provenance. Same category as ingest_runs / audit_log.

// One row per (fight, model_version). The UNIQUE constraint enables A/B rollouts
// and idempotent UPSERT in Story 4.4.
export const predictions = pgTable(
  "predictions",
  {
    ...baseColumns,
    fightId: uuid("fight_id")
      .notNull()
      .references(() => fights.id),
    // Probability that fighter_a wins (0.0–1.0). Checked at DB layer as backstop.
    probFighterA: doublePrecision("prob_fighter_a").notNull(),
    // Categorical label (e.g. "low"/"medium"/"high"); exact values defined by 4.3.x.
    confidenceBand: text("confidence_band").notNull(),
    // Semver string (e.g. "1.0.0"); identifies which model produced this prediction.
    modelVersion: text("model_version").notNull(),
    // When the ML service generated this prediction.
    generatedAt: timestamp("generated_at", { withTimezone: true }).notNull(),
    // Probability bin label (e.g. "0.50-0.55"); values defined by 4.3.c calibration.
    calibrationBucket: text("calibration_bucket").notNull(),
    // Whether the model is confident in this prediction (added in 4.4).
    confident: boolean("confident").notNull().default(true),
    // Human-readable one-liner derived from top SHAP contribution (nullable).
    oneLine: text("one_line"),
  },
  (t) => [
    uniqueIndex("idx_predictions_fight_id_model_version").on(t.fightId, t.modelVersion),
    // No standalone idx on fight_id — the composite UNIQUE index above covers it via leftmost prefix.
    check("predictions_prob_range", sql`${t.probFighterA} >= 0 AND ${t.probFighterA} <= 1`),
  ]
);

// At most one outcome row per fight (fight results are deterministic). The UNIQUE
// constraint enables the Story 4.5 webhook UPSERT pattern.
export const predictionOutcomes = pgTable(
  "prediction_outcomes",
  {
    ...baseColumns,
    fightId: uuid("fight_id")
      .notNull()
      .references(() => fights.id),
    // Nullable: NULL represents draw or no-contest.
    actualWinnerId: uuid("actual_winner_id").references(() => fighters.id),
    completedAt: timestamp("completed_at", { withTimezone: true }).notNull(),
  },
  (t) => [
    uniqueIndex("idx_prediction_outcomes_fight_id").on(t.fightId),
    // FK column — PG does not auto-index FKs; needed for winner-centric queries in Story 4.7.
    index("idx_prediction_outcomes_actual_winner_id").on(t.actualWinnerId),
  ]
);

// Idempotency-key store for the /api/revalidate Route Handler (AR18, Story 1.9).
// Rows are insert-only; cleanup deletes expired rows inline before each check.
// No league_id/data_source — operational utility table, same as ingest_runs / audit_log.
export const revalidateIdempotencyKeys = pgTable(
  "revalidate_idempotency_keys",
  {
    ...baseColumns,
    key: text("key").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (t) => [
    uniqueIndex("idx_revalidate_idempotency_keys_key").on(t.key),
    index("idx_revalidate_idempotency_keys_expires_at").on(t.expiresAt),
  ]
);

// Per-bucket calibration data written by ml_service.training.calibrate after Story 4.3.b.
// One row per (model_version × weight_class × gender × probability bin).
// No league_id/data_source — ML output, same provenance category as predictions.
export const modelCalibration = pgTable(
  "model_calibration",
  {
    ...baseColumns,
    // Semver-style version matching the predictor artifact (e.g. "predictor-<run-id>").
    modelVersion: text("model_version").notNull(),
    weightClass: text("weight_class").notNull(),
    gender: text("gender").notNull(),
    // Bin boundaries in probability space (e.g. 0.5 / 0.6 for the 50–60% bin).
    binMin: doublePrecision("bin_min").notNull(),
    binMax: doublePrecision("bin_max").notNull(),
    // Mean of model's predicted probabilities within this bucket.
    predictedMean: doublePrecision("predicted_mean").notNull(),
    // Fraction of fights actually won by fighter A in this bucket.
    realizedRate: doublePrecision("realized_rate").notNull(),
    sampleSize: integer("sample_size").notNull(),
  },
  (t) => [
    index("idx_model_calibration_model_version").on(t.modelVersion),
    index("idx_model_calibration_weight_class_gender").on(t.weightClass, t.gender),
  ]
);

// ── Elo ratings (Story 7.1) ─────────────────────────────────────────────────
// Fact tables per AR7/AR8 (league_id + data_source), like fighters/events/fights/rounds — but
// written by `packages/ingest/ingest/ratings.py`, not the scrape-upsert path, and always a
// wholesale replace (full recompute, AC2) via the `replace_fighter_ratings()` Postgres function
// (migration 0016), never a row-by-row upsert from this app. Not betting data (FR27).

// One row per (fight, fighter): the rating change that fight caused. `rated_at` mirrors the
// fight's event date, so point-in-time lookups (Story 7.4) don't need to join to events.
// `weightClass` denormalized straight from `fights.weight_class` (migration 0017, Story 7.5) —
// this fight's own division, not the fighter's current one.
export const fighterRatingHistory = pgTable(
  "fighter_rating_history",
  {
    ...baseColumns,
    ...factColumns,
    fightId: uuid("fight_id")
      .notNull()
      .references(() => fights.id),
    fighterId: uuid("fighter_id")
      .notNull()
      .references(() => fighters.id),
    weightClass: text("weight_class").notNull(),
    ratingBefore: doublePrecision("rating_before").notNull(),
    ratingAfter: doublePrecision("rating_after").notNull(),
    kFactor: doublePrecision("k_factor").notNull(),
    ratedAt: timestamp("rated_at", { withTimezone: true }),
  },
  (t) => [
    uniqueIndex("idx_fighter_rating_history_fight_id_fighter_id").on(t.fightId, t.fighterId),
    index("idx_fighter_rating_history_fighter_id_rated_at").on(t.fighterId, t.ratedAt),
  ]
);

// One row per (fighter, weight_class): the current rating in that division after the latest
// full recompute (Story 7.5, migration 0017 — previously one pound-for-pound row per fighter;
// see the 7.5 story's Decisions for why ratings are now segmented per division).
export const fighterRatings = pgTable(
  "fighter_ratings",
  {
    ...baseColumns,
    ...factColumns,
    fighterId: uuid("fighter_id")
      .notNull()
      .references(() => fighters.id),
    weightClass: text("weight_class").notNull(),
    rating: doublePrecision("rating").notNull(),
    ratedFights: integer("rated_fights").notNull().default(0),
    lastFoughtAt: timestamp("last_fought_at", { withTimezone: true }),
  },
  (t) => [uniqueIndex("idx_fighter_ratings_fighter_id_weight_class").on(t.fighterId, t.weightClass)]
);

// One row per (league, weight_class) that currently HAS a champion (migration 0018, Story 7.5
// Task 7). Hand-maintained by an admin (Task 8), not ingest-derived — deliberately carries no
// `data_source` (see the migration's comment for why) — and read by the rankings page (Task 9) to
// pin whoever holds the row to rank #1 regardless of their numeric rating. "Vacant" is modeled as
// no row for that (league, weight_class), not a nullable fighterId.
export const divisionChampions = pgTable(
  "division_champions",
  {
    ...baseColumns,
    leagueId: uuid("league_id")
      .notNull()
      .references(() => leagues.id),
    weightClass: text("weight_class").notNull(),
    fighterId: uuid("fighter_id")
      .notNull()
      .references(() => fighters.id),
    // No FK, matching auditLog.actorId's convention — this is who last set the champion, not a
    // referential-integrity requirement.
    updatedBy: uuid("updated_by"),
  },
  (t) => [
    uniqueIndex("idx_division_champions_league_id_weight_class").on(t.leagueId, t.weightClass),
    index("idx_division_champions_fighter_id").on(t.fighterId),
  ]
);

// Columns per AR9. `timestamp` is the event time; created_at/updated_at satisfy AC#3.
export const auditLog = pgTable("audit_log", {
  ...baseColumns,
  timestamp: timestamp("timestamp", { withTimezone: true }).notNull().defaultNow(),
  actorId: uuid("actor_id"),
  actorRole: text("actor_role"),
  action: text("action").notNull(),
  targetTable: text("target_table"),
  targetId: uuid("target_id"),
  payloadJsonb: jsonb("payload_jsonb"),
  requestId: uuid("request_id"),
});

// ── User domain (Story 5.3) ─────────────────────────────────────────────────────
// RLS-protected: each row is readable/writable only by its owner (policies live in the
// hand-authored 0011 migration — drizzle-kit does not derive them from this schema). The plain
// `db` client connects as `postgres` and BYPASSES RLS; use withUserContext() for these tables.

// `users.id` IS `auth.users.id` (FK + ON DELETE CASCADE added in migration 0011, since
// drizzle-kit can't reference the auth schema), so it deliberately has NO default.
// Rows are created by the `on_auth_user_created` trigger on first sign-in, not by app code.
export const users = pgTable("users", {
  id: uuid("id").primaryKey(),
  createdAt: baseColumns.createdAt,
  updatedAt: baseColumns.updatedAt,
  email: text("email").notNull(),
  displayName: text("display_name"),
  // Account deletion (Story 5.9): set when the user deletes their account. The row then stays as a
  // TOMBSTONE (email anonymized to deleted-<id>@brawliq.invalid, display_name cleared) until the
  // day-30 purge hard-deletes the auth user, which cascades it away. RLS (migration 0013) makes a
  // deleted account inert; only server code (plain `db`) ever sets this column.
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
});

// A user following a fighter, fight or event. `target_id` is polymorphic (which table it points
// at depends on `target_type`), so it has NO foreign key: orphans are possible if a target is
// ever hard-deleted — readers must INNER JOIN to the target table rather than assume it exists.
export const follows = pgTable(
  "follows",
  {
    ...baseColumns,
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    targetType: followTargetType("target_type").notNull(),
    targetId: uuid("target_id").notNull(),
  },
  (t) => [
    // Follow is idempotent: one row per (user, target).
    uniqueIndex("idx_follows_user_id_target_type_target_id").on(t.userId, t.targetType, t.targetId),
    // "My follows, newest first" for the Story 5.5 home view.
    index("idx_follows_user_id_created_at").on(t.userId, t.createdAt),
  ]
);

// One row per personal-data export request (Story 5.8). It is the "job" record AND the source of the
// 1-per-24h rate limit: failed attempts do not count. RLS-protected like users/follows (policies in
// the hand-authored 0012 migration): an owner can only READ their own rows — every write is done
// server-side through the plain `db`, so a user can never edit `storage_path` / `expires_at` (which
// the server uses to sign links). The export file lives in the private `data-exports` Storage bucket
// at `<user_id>/<id>.json` (the page DERIVES that path; storage_path is informational); the signed
// URL is NEVER stored (it is re-minted on render for the remaining lifetime).
export const dataExportRequests = pgTable(
  "data_export_requests",
  {
    ...baseColumns,
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    status: dataExportStatus("status").notNull().default("pending"),
    storagePath: text("storage_path"),
    bytes: integer("bytes"),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    // Short, non-PII failure reason for operators.
    error: text("error"),
  },
  (t) => [index("idx_data_export_requests_user_id_created_at").on(t.userId, t.createdAt)]
);
