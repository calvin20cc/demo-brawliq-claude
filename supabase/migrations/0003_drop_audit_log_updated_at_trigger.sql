-- audit_log is append-only: an updated_at trigger on it is semantically wrong — it would
-- rewrite the timestamp on any mutation and mask tampering. Drop it. The updated_at column
-- itself is kept for AC#3 shape consistency. ingest_runs keeps its trigger (runs are updated
-- on completion). Authored by hand because drizzle-kit does not manage triggers.
DROP TRIGGER IF EXISTS trg_audit_log_updated_at ON "audit_log";
