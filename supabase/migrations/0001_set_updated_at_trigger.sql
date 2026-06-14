-- Keep updated_at current on every UPDATE, for ALL writers (incl. the Python ingest
-- worker, which does not go through Drizzle). drizzle-kit does not emit triggers from
-- the schema, so this is authored as a custom migration.
CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER trg_leagues_updated_at BEFORE UPDATE ON "leagues"
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
CREATE TRIGGER trg_fighters_updated_at BEFORE UPDATE ON "fighters"
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
CREATE TRIGGER trg_events_updated_at BEFORE UPDATE ON "events"
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
CREATE TRIGGER trg_fights_updated_at BEFORE UPDATE ON "fights"
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
CREATE TRIGGER trg_rounds_updated_at BEFORE UPDATE ON "rounds"
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
CREATE TRIGGER trg_ingest_runs_updated_at BEFORE UPDATE ON "ingest_runs"
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
CREATE TRIGGER trg_audit_log_updated_at BEFORE UPDATE ON "audit_log"
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
