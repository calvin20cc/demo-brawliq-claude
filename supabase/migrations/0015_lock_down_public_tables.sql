-- Hotfix (found while scoping Story 6.2): lock down the public-schema tables that were left wide open.
--
-- Supabase grants anon/authenticated full privileges on every table in `public` by default, and
-- exposes the schema through PostgREST with the PUBLISHABLE key — which ships in the browser bundle.
-- `events, fighters, fights, leagues, rounds, ingest_runs, revalidate_idempotency_keys` had RLS OFF,
-- so anyone could read, rewrite, or delete their rows (and forge ingest_runs / idempotency keys).
-- (audit_log had the same problem and was fixed in 0014.)
--
-- Who legitimately touches these tables:
--   * the Next.js app: Drizzle as `postgres` (bypasses RLS) — unaffected;
--   * the ingest worker: the SECRET key / service_role (bypasses RLS) — unaffected;
--   * ONE thing runs as `authenticated`: followTarget() -> targetExists() (app/lib/db/queries/follows.ts)
--     SELECTs id from fighters/fights/events inside withUserContext. So those three tables keep a
--     read-only SELECT policy for `authenticated`; everything else is denied by default.
--
-- Hand-authored (like 0008-0014), NOT drizzle-kit generated. Re-runnable.

-- 1. RLS on every table named above (no policies unless stated => default deny for anon/authenticated).
ALTER TABLE "events" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "fighters" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "fights" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "leagues" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "rounds" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "ingest_runs" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE "revalidate_idempotency_keys" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
-- 2. The one legitimate non-superuser reader: signed-in users checking a follow target exists.
DROP POLICY IF EXISTS "fighters_select_authenticated" ON "fighters";
--> statement-breakpoint
CREATE POLICY "fighters_select_authenticated" ON "fighters" FOR SELECT TO authenticated USING (true);
--> statement-breakpoint
DROP POLICY IF EXISTS "fights_select_authenticated" ON "fights";
--> statement-breakpoint
CREATE POLICY "fights_select_authenticated" ON "fights" FOR SELECT TO authenticated USING (true);
--> statement-breakpoint
DROP POLICY IF EXISTS "events_select_authenticated" ON "events";
--> statement-breakpoint
CREATE POLICY "events_select_authenticated" ON "events" FOR SELECT TO authenticated USING (true);
--> statement-breakpoint
-- 3. Privileges (defence in depth: RLS does not govern TRUNCATE, and grants are the first gate).
-- Fully closed to the publishable-key roles:
REVOKE ALL ON TABLE "leagues", "rounds", "ingest_runs", "revalidate_idempotency_keys" FROM anon, authenticated;
--> statement-breakpoint
-- fighters/fights/events: no access for anon; authenticated may only SELECT.
REVOKE ALL ON TABLE "fighters", "fights", "events" FROM anon, authenticated;
--> statement-breakpoint
GRANT SELECT ON TABLE "fighters", "fights", "events" TO authenticated;
--> statement-breakpoint
-- Every other public table keeps its existing RLS-governed access, but the privileges RLS cannot
-- police (TRUNCATE; plus REFERENCES/TRIGGER) are removed from the publishable-key roles.
REVOKE TRUNCATE, REFERENCES, TRIGGER ON TABLE
  "audit_log", "data_export_requests", "follows", "model_calibration",
  "prediction_outcomes", "predictions", "users"
FROM anon, authenticated;
