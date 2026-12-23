-- Elo rating engine and ratings tables (Story 7.1). Not betting data (FR27) — rankings only.
--
-- fighter_rating_history: one row per (fight, fighter) rating change, written by the ingest
-- worker's `python -m ingest.ratings` (packages/ingest/ingest/ratings.py).
-- fighter_ratings: one row per fighter, the current (latest full-recompute) rating.
--
-- Both are fact tables per AR7/AR8 (league_id + data_source), and both are replaced wholesale
-- on every run (full recompute, not incremental — AC2) via the replace_fighter_ratings()
-- function below, so a failure mid-run leaves the previous ratings intact (atomic per league).
--
-- Hand-authored (like 0008-0015), NOT drizzle-kit generated. Re-runnable where practical.
CREATE TABLE IF NOT EXISTS "fighter_rating_history" (
  "id"              uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "created_at"      timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at"      timestamp with time zone DEFAULT now() NOT NULL,
  "fight_id"        uuid NOT NULL REFERENCES "fights"("id"),
  "fighter_id"      uuid NOT NULL REFERENCES "fighters"("id"),
  "league_id"       uuid NOT NULL REFERENCES "leagues"("id"),
  "data_source"     text NOT NULL,
  "rating_before"   double precision NOT NULL,
  "rating_after"    double precision NOT NULL,
  "k_factor"        double precision NOT NULL,
  "rated_at"        timestamp with time zone
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "idx_fighter_rating_history_fight_id_fighter_id"
  ON "fighter_rating_history" ("fight_id", "fighter_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_fighter_rating_history_fighter_id_rated_at"
  ON "fighter_rating_history" ("fighter_id", "rated_at");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "fighter_ratings" (
  "id"              uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "created_at"      timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at"      timestamp with time zone DEFAULT now() NOT NULL,
  "fighter_id"      uuid NOT NULL REFERENCES "fighters"("id"),
  "league_id"       uuid NOT NULL REFERENCES "leagues"("id"),
  "data_source"     text NOT NULL,
  "rating"          double precision NOT NULL,
  "rated_fights"    integer NOT NULL DEFAULT 0,
  "last_fought_at"  timestamp with time zone
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "idx_fighter_ratings_fighter_id"
  ON "fighter_ratings" ("fighter_id");
--> statement-breakpoint
CREATE TRIGGER trg_fighter_rating_history_updated_at BEFORE UPDATE ON "fighter_rating_history"
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
CREATE TRIGGER trg_fighter_ratings_updated_at BEFORE UPDATE ON "fighter_ratings"
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
ALTER TABLE "fighter_rating_history" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "fighter_ratings" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "fighter_rating_history_public_read" ON "fighter_rating_history"
  FOR SELECT USING (true);
--> statement-breakpoint
CREATE POLICY "fighter_ratings_public_read" ON "fighter_ratings"
  FOR SELECT USING (true);
--> statement-breakpoint
-- Belt-and-suspenders (0015's posture, applied from this table's first migration): nothing in
-- this codebase needs direct PostgREST access to ratings data (the web app reads via
-- server-side Drizzle, which bypasses RLS), so anon/authenticated get no privileges at all —
-- not even the SELECT the public-read policy would otherwise expose to them through PostgREST.
REVOKE ALL ON TABLE "fighter_rating_history", "fighter_ratings" FROM anon, authenticated;
--> statement-breakpoint
-- Atomic per-league replace (AC2): supabase-py has no multi-statement transaction, so the
-- delete-then-insert happens inside a single Postgres function call instead of two round trips
-- from the client. Payloads are JSONB arrays built by ingest/db.py from elo.compute_ratings()'s
-- output.
CREATE OR REPLACE FUNCTION replace_fighter_ratings(
  p_league_id uuid,
  p_data_source text,
  p_history jsonb,
  p_ratings jsonb
) RETURNS void
LANGUAGE plpgsql
AS $$
BEGIN
  DELETE FROM "fighter_rating_history" WHERE "league_id" = p_league_id;
  DELETE FROM "fighter_ratings" WHERE "league_id" = p_league_id;

  INSERT INTO "fighter_rating_history"
    ("fight_id", "fighter_id", "league_id", "data_source",
     "rating_before", "rating_after", "k_factor", "rated_at")
  SELECT
    (r->>'fight_id')::uuid,
    (r->>'fighter_id')::uuid,
    p_league_id,
    p_data_source,
    (r->>'rating_before')::double precision,
    (r->>'rating_after')::double precision,
    (r->>'k_factor')::double precision,
    NULLIF(r->>'rated_at', '')::timestamp with time zone
  FROM jsonb_array_elements(p_history) AS r;

  INSERT INTO "fighter_ratings"
    ("fighter_id", "league_id", "data_source", "rating", "rated_fights", "last_fought_at")
  SELECT
    (r->>'fighter_id')::uuid,
    p_league_id,
    p_data_source,
    (r->>'rating')::double precision,
    (r->>'rated_fights')::integer,
    NULLIF(r->>'last_fought_at', '')::timestamp with time zone
  FROM jsonb_array_elements(p_ratings) AS r;
END;
$$;
--> statement-breakpoint
-- Same posture as 0011's handle_new_user: only the role the ingest worker authenticates as
-- (the SECRET key / service_role, which bypasses RLS and is not subject to this REVOKE) should
-- ever call this — it does a wholesale per-league delete+insert with no row-level authorization
-- of its own.
REVOKE ALL ON FUNCTION replace_fighter_ratings(uuid, text, jsonb, jsonb) FROM PUBLIC, anon, authenticated;
