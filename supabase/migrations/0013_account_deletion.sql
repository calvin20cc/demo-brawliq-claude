-- Story 5.9: account deletion with 30-day anonymization.
--
-- Day 0 (app code): the user's follows + export requests are deleted, the `users` row becomes a
-- TOMBSTONE (deleted_at set, email anonymized, display_name cleared) and the Supabase Auth user is
-- SOFT-deleted. Day 30 (this migration's purge function, run by pg_cron): the audit-log rows are
-- anonymized, the auth user is HARD-deleted (which cascades the tombstone away) and a system audit
-- row is written.
--
-- Hand-authored (like 0008/0009/0011/0012), NOT drizzle-kit generated: snapshots exist only through
-- 0007, so `db:generate` would re-emit already-applied changes. Keep app/lib/db/schema.ts in sync by
-- hand.

ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "deleted_at" timestamp with time zone;
--> statement-breakpoint
-- The daily purge scans only tombstones.
CREATE INDEX IF NOT EXISTS "idx_users_deleted_at" ON "users" USING btree ("deleted_at") WHERE "deleted_at" IS NOT NULL;
--> statement-breakpoint
-- A deleted account must be INERT. getClaims() only validates the JWT signature, so an access token
-- issued before deletion keeps passing for up to ~1h; these policies make that token read and write
-- nothing. Only the `authenticated` role has policies; `anon` stays denied by default.
-- users: a deleted user can't read their own row, and (WITH CHECK) can never set deleted_at
-- themselves — only server code (plain `db`) marks an account deleted.
DROP POLICY IF EXISTS "users_select_own" ON "users";
--> statement-breakpoint
CREATE POLICY "users_select_own" ON "users"
  FOR SELECT TO authenticated
  USING ((select auth.uid()) = id AND deleted_at IS NULL);
--> statement-breakpoint
DROP POLICY IF EXISTS "users_update_own" ON "users";
--> statement-breakpoint
CREATE POLICY "users_update_own" ON "users"
  FOR UPDATE TO authenticated
  USING ((select auth.uid()) = id AND deleted_at IS NULL)
  WITH CHECK ((select auth.uid()) = id AND deleted_at IS NULL);
--> statement-breakpoint
-- follows / data_export_requests: the caller's own users row must exist AND be visible (the users
-- select policy above hides tombstones, so the EXISTS subquery is empty for a deleted account).
DROP POLICY IF EXISTS "follows_select_own" ON "follows";
--> statement-breakpoint
CREATE POLICY "follows_select_own" ON "follows"
  FOR SELECT TO authenticated
  USING (
    (select auth.uid()) = user_id
    AND EXISTS (SELECT 1 FROM public.users u WHERE u.id = (select auth.uid()))
  );
--> statement-breakpoint
DROP POLICY IF EXISTS "follows_insert_own" ON "follows";
--> statement-breakpoint
CREATE POLICY "follows_insert_own" ON "follows"
  FOR INSERT TO authenticated
  WITH CHECK (
    (select auth.uid()) = user_id
    AND EXISTS (SELECT 1 FROM public.users u WHERE u.id = (select auth.uid()))
  );
--> statement-breakpoint
DROP POLICY IF EXISTS "follows_update_own" ON "follows";
--> statement-breakpoint
CREATE POLICY "follows_update_own" ON "follows"
  FOR UPDATE TO authenticated
  USING (
    (select auth.uid()) = user_id
    AND EXISTS (SELECT 1 FROM public.users u WHERE u.id = (select auth.uid()))
  )
  WITH CHECK (
    (select auth.uid()) = user_id
    AND EXISTS (SELECT 1 FROM public.users u WHERE u.id = (select auth.uid()))
  );
--> statement-breakpoint
DROP POLICY IF EXISTS "follows_delete_own" ON "follows";
--> statement-breakpoint
CREATE POLICY "follows_delete_own" ON "follows"
  FOR DELETE TO authenticated
  USING (
    (select auth.uid()) = user_id
    AND EXISTS (SELECT 1 FROM public.users u WHERE u.id = (select auth.uid()))
  );
--> statement-breakpoint
DROP POLICY IF EXISTS "data_export_requests_select_own" ON "data_export_requests";
--> statement-breakpoint
CREATE POLICY "data_export_requests_select_own" ON "data_export_requests"
  FOR SELECT TO authenticated
  USING (
    (select auth.uid()) = user_id
    AND EXISTS (SELECT 1 FROM public.users u WHERE u.id = (select auth.uid()))
  );
--> statement-breakpoint
-- The day-30 purge. SECURITY DEFINER + search_path '' + fully qualified names (same hardening as
-- handle_new_user): without the REVOKE below it would be callable over the Data API and could delete
-- arbitrary accounts. It never raises for a single bad row (that row is skipped with a WARNING and
-- retried tomorrow), is bounded per run, is idempotent, and its own audit row carries NO user id.
-- audit_log is append-only by convention; nulling actor_id/target_id here is the one sanctioned
-- mutation (anonymization) — the compliance trail is kept without identifying anyone.
CREATE OR REPLACE FUNCTION public.purge_deleted_accounts(batch integer DEFAULT 100)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  rec record;
  purged integer := 0;
  deleted_rows integer;
BEGIN
  FOR rec IN
    SELECT id
    FROM public.users
    WHERE deleted_at IS NOT NULL
      AND deleted_at < now() - interval '30 days'
    ORDER BY deleted_at
    LIMIT batch
    FOR UPDATE SKIP LOCKED
  LOOP
    BEGIN
      UPDATE public.audit_log SET actor_id = NULL WHERE actor_id = rec.id;
      UPDATE public.audit_log SET target_id = NULL WHERE target_id = rec.id;
      -- Hard-deleting the auth user cascades the tombstone (users.id -> auth.users ON DELETE CASCADE).
      DELETE FROM auth.users WHERE id = rec.id;
      GET DIAGNOSTICS deleted_rows = ROW_COUNT;
      IF deleted_rows = 0 THEN
        -- The auth user is already gone but the tombstone survived (manual removal, or a cascade
        -- that did not run): remove the orphan, or it would be re-selected — and a "purged" audit
        -- row written — on every daily run.
        DELETE FROM public.users WHERE id = rec.id;
      END IF;
      INSERT INTO public.audit_log (action, actor_role, target_table, payload_jsonb)
      VALUES ('account.deletion.purged', 'system', 'users', '{}'::jsonb);
      purged := purged + 1;
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'purge_deleted_accounts: one account was skipped: %', SQLERRM;
    END;
  END LOOP;
  -- The returned count is not recorded by pg_cron (cron.job_run_details keeps only the status), so
  -- log it explicitly.
  RAISE LOG 'purge_deleted_accounts: purged % account(s)', purged;
  RETURN purged;
END;
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.purge_deleted_accounts(integer) FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
-- Schedule it daily with pg_cron. Supabase enables the extension from the dashboard (Database ->
-- Extensions); if the migration role can't create it, this block warns instead of failing the whole
-- migration, and the schedule step below is skipped until pg_cron is enabled (re-run this migration's
-- last statement, or `select cron.schedule(...)`, afterwards — see docs/account-deletion.md).
DO $$
BEGIN
  CREATE EXTENSION IF NOT EXISTS pg_cron;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'pg_cron could not be enabled by this migration (%). Enable it in the Supabase dashboard, then schedule the purge job (docs/account-deletion.md).', SQLERRM;
END;
$$;
--> statement-breakpoint
-- Idempotent: any existing job with this name is replaced, never duplicated. A permission error on
-- the cron schema only WARNS (it must not fail the whole migration and leave RLS half-rewritten).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule(jobid) FROM cron.job WHERE jobname = 'purge-deleted-accounts';
    PERFORM cron.schedule('purge-deleted-accounts', '17 3 * * *', 'select public.purge_deleted_accounts()');
  ELSE
    RAISE WARNING 'pg_cron is not enabled: the purge-deleted-accounts job was NOT scheduled.';
  END IF;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'could not schedule purge-deleted-accounts (%). Schedule it manually (docs/account-deletion.md).', SQLERRM;
END;
$$;
