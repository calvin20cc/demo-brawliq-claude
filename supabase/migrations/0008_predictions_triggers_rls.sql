-- set_updated_at triggers for the two new ML prediction tables.
-- The set_updated_at() function was created in migration 0001 — do not recreate it.
CREATE TRIGGER trg_predictions_updated_at BEFORE UPDATE ON "predictions"
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
CREATE TRIGGER trg_prediction_outcomes_updated_at BEFORE UPDATE ON "prediction_outcomes"
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
-- RLS: enable for both tables. Public read allowed (no PII in either table).
-- The ML service writes via the service_role key, which bypasses RLS entirely,
-- so no explicit write policy is needed. Absence of a write policy for the anon
-- and authenticated roles implicitly denies writes from the web layer.
ALTER TABLE "predictions" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "predictions_public_read" ON "predictions"
  FOR SELECT USING (true);
--> statement-breakpoint
ALTER TABLE "prediction_outcomes" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "prediction_outcomes_public_read" ON "prediction_outcomes"
  FOR SELECT USING (true);
