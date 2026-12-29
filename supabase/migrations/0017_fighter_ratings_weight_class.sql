-- Add weight_class to the ratings tables (Story 7.5, Task 2 — schema half of per-division
-- ratings; the engine itself still computes one global rating per fighter until Task 3 lands the
-- actual segmentation math. This migration is written to be safe and complete on its own:
--
--  * fighter_rating_history gets weight_class as a straight denormalization from the fight it
--    belongs to (a fight has exactly one division, so this is a pure backfill, no judgment call).
--  * fighter_ratings gets weight_class backfilled using the SAME "most recent rated fight's
--    division" heuristic `app/lib/db/queries/rankings.ts` already uses as its display filter —
--    so today's single-global-rating data lands in the new, final column/key shape with a
--    sensible value, rather than a placeholder. Task 3's full recompute (replace_fighter_ratings
--    always deletes-then-reinserts per league) overwrites this interim value with the real
--    per-division rows; nothing here is load-bearing past that point.
--
-- Hand-authored (like 0008-0016), NOT drizzle-kit generated.
ALTER TABLE "fighter_rating_history" ADD COLUMN IF NOT EXISTS "weight_class" text;
--> statement-breakpoint
UPDATE "fighter_rating_history" AS h
SET "weight_class" = f."weight_class"
FROM "fights" AS f
WHERE f."id" = h."fight_id" AND h."weight_class" IS NULL;
--> statement-breakpoint
ALTER TABLE "fighter_rating_history" ALTER COLUMN "weight_class" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "fighter_ratings" ADD COLUMN IF NOT EXISTS "weight_class" text;
--> statement-breakpoint
UPDATE "fighter_ratings" AS r
SET "weight_class" = (
  SELECT h."weight_class"
  FROM "fighter_rating_history" AS h
  WHERE h."fighter_id" = r."fighter_id"
  ORDER BY h."rated_at" DESC NULLS LAST
  LIMIT 1
)
WHERE r."weight_class" IS NULL;
--> statement-breakpoint
ALTER TABLE "fighter_ratings" ALTER COLUMN "weight_class" SET NOT NULL;
--> statement-breakpoint
-- The old one-row-per-fighter uniqueness is no longer correct: Task 3 will store one row per
-- (fighter, weight_class) they've actually competed in (e.g. Islam Makhachev at both Lightweight
-- and Welterweight simultaneously), each a real, independently rated number.
DROP INDEX IF EXISTS "idx_fighter_ratings_fighter_id";
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "idx_fighter_ratings_fighter_id_weight_class"
  ON "fighter_ratings" ("fighter_id", "weight_class");
--> statement-breakpoint
-- replace_fighter_ratings (0016) now reads/writes weight_class on both tables. Signature is
-- unchanged (still 4 params) — only the column lists inside change.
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
     "rating_before", "rating_after", "k_factor", "rated_at", "weight_class")
  SELECT
    (r->>'fight_id')::uuid,
    (r->>'fighter_id')::uuid,
    p_league_id,
    p_data_source,
    (r->>'rating_before')::double precision,
    (r->>'rating_after')::double precision,
    (r->>'k_factor')::double precision,
    NULLIF(r->>'rated_at', '')::timestamp with time zone,
    r->>'weight_class'
  FROM jsonb_array_elements(p_history) AS r;

  INSERT INTO "fighter_ratings"
    ("fighter_id", "league_id", "data_source", "rating", "rated_fights", "last_fought_at",
     "weight_class")
  SELECT
    (r->>'fighter_id')::uuid,
    p_league_id,
    p_data_source,
    (r->>'rating')::double precision,
    (r->>'rated_fights')::integer,
    NULLIF(r->>'last_fought_at', '')::timestamp with time zone,
    r->>'weight_class'
  FROM jsonb_array_elements(p_ratings) AS r;
END;
$$;
