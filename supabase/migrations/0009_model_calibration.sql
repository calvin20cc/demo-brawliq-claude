-- Creates model_calibration table for per-bucket probability calibration data.
-- Wires the set_updated_at trigger (defined in migration 0001 — do not recreate).
-- RLS: public read allowed (no PII); ML service writes via service_role (bypasses RLS).
CREATE TABLE IF NOT EXISTS "model_calibration" (
  "id"              uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "created_at"      timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at"      timestamp with time zone DEFAULT now() NOT NULL,
  "model_version"   text NOT NULL,
  "weight_class"    text NOT NULL,
  "gender"          text NOT NULL,
  "bin_min"         double precision NOT NULL,
  "bin_max"         double precision NOT NULL,
  "predicted_mean"  double precision NOT NULL,
  "realized_rate"   double precision NOT NULL,
  "sample_size"     integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX "idx_model_calibration_model_version"
  ON "model_calibration" ("model_version");
--> statement-breakpoint
CREATE INDEX "idx_model_calibration_weight_class_gender"
  ON "model_calibration" ("weight_class", "gender");
--> statement-breakpoint
CREATE TRIGGER trg_model_calibration_updated_at BEFORE UPDATE ON "model_calibration"
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
ALTER TABLE "model_calibration" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "model_calibration_public_read" ON "model_calibration"
  FOR SELECT USING (true);
