-- Story 7.5, Task 7 (Decision 4, reopened): a hand-maintained champion signal, separate from
-- `fighter_ratings`. Task 1's backtest found that neither segmentation (Task 3) nor recency decay
-- (Task 5) can, by themselves, put a long-reigning champion above a numerically-higher challenger
-- on a win streak (Brendan Allen vs. Dricus Du Plessis) -- that's a real property of a rating, not
-- a bug in one. This table lets an admin explicitly pin who holds a division's belt; Task 9 reads
-- it to override the rating-sorted order at #1, Task 8 is the UI that writes it.
--
-- One row per (league, weight_class) that currently HAS a champion -- "vacant" is modeled as "no
-- row", not a nullable fighter_id, so Task 9's query can treat "no match" as its own no-op case
-- (list stays rating-sorted) rather than needing to branch on a NULL column.
--
-- Deliberately does NOT carry `data_source` (AR8): AR7/AR8 describe fact tables populated by the
-- ingest pipeline, where "which scraper produced this row" is meaningful provenance. This table is
-- never written by ingest -- only by an admin via the UI in Task 8 -- so there is no ingest source
-- to record (same reasoning `model_calibration`, migration 0009, already follows for its own
-- non-ingested rows). `league_id` IS kept: the app is league-agnostic (AR7) and a champion is
-- meaningfully scoped to one league's version of a division, independent of provenance.
--
-- `updated_by` deliberately has NO foreign key, matching `audit_log.actor_id`'s existing
-- convention (migration 0014): admin actions are audited by inserting into `audit_log` from the
-- server action (Task 8), not by this table enforcing referential integrity on who acted.
--
-- Hand-authored (like 0008-0017), NOT drizzle-kit generated.
CREATE TABLE IF NOT EXISTS "division_champions" (
  "id"            uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "created_at"    timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at"    timestamp with time zone DEFAULT now() NOT NULL,
  "league_id"     uuid NOT NULL REFERENCES "leagues"("id"),
  "weight_class"  text NOT NULL,
  "fighter_id"    uuid NOT NULL REFERENCES "fighters"("id"),
  "updated_by"    uuid
);
--> statement-breakpoint
-- One champion per (league, division) at a time. Deliberately NOT unique on fighter_id alone: a
-- real fighter can hold belts in two divisions simultaneously ("champ-champ").
CREATE UNIQUE INDEX IF NOT EXISTS "idx_division_champions_league_id_weight_class"
  ON "division_champions" ("league_id", "weight_class");
--> statement-breakpoint
-- Task 9's rankings-page join looks up a champion by fighter_id within a league (to badge their
-- profile/row); this is the reverse direction from the unique index above.
CREATE INDEX IF NOT EXISTS "idx_division_champions_fighter_id"
  ON "division_champions" ("fighter_id");
--> statement-breakpoint
CREATE TRIGGER trg_division_champions_updated_at BEFORE UPDATE ON "division_champions"
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
ALTER TABLE "division_champions" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "division_champions_public_read" ON "division_champions"
  FOR SELECT USING (true);
--> statement-breakpoint
-- Same posture as `fighter_ratings` (0016): nothing needs direct PostgREST access (the web app
-- reads via server-side Drizzle and writes via a server action using the same client, both of
-- which bypass RLS), so anon/authenticated get no privileges at all -- not even the SELECT the
-- public-read policy would otherwise expose to them through PostgREST.
REVOKE ALL ON TABLE "division_champions" FROM anon, authenticated;
