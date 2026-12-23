-- Story 6.1: admin role assignment + audit.
--
-- The admin marker is `auth.users.raw_app_meta_data ->> 'role' = 'admin'` (JWT: app_metadata.role).
-- It is writable only by the service role / dashboard / SQL — never by the user (unlike
-- user_metadata). The top-level JWT `role` claim is NOT used: it is the Postgres role Supabase
-- switches to for RLS.
--
-- Every grant/revoke is audited by a TRIGGER on auth.users, because role changes are made in the
-- dashboard or SQL editor where no app code runs. grant_admin()/revoke_admin() are convenience
-- wrappers; the trigger is the single audit path.
--
-- Hand-authored (like 0008-0013), NOT drizzle-kit generated: snapshots exist only through 0007, so
-- `db:generate` would re-emit already-applied changes. Re-runnable.

-- audit_log was created in 0000 without RLS. Enable it with NO policies: `anon` and `authenticated`
-- (the roles behind the publishable key) are denied everything by default; `postgres` (the Drizzle
-- client) and `service_role` bypass RLS, and purge_deleted_accounts() is SECURITY DEFINER.
ALTER TABLE "audit_log" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
-- Trigger function. NEVER raises: it runs inside sign-up / sign-in / admin transactions, and an
-- audit hiccup must not block authentication (same rule as on_auth_user_created in 0011). The
-- payload carries no email. auth.uid() is NULL in the SQL editor / dashboard / service role, so a
-- NULL actor_id means "changed outside an authenticated request".
CREATE OR REPLACE FUNCTION public.audit_admin_role_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  old_role text;
  new_role text;
BEGIN
  BEGIN
    IF TG_OP = 'INSERT' THEN
      old_role := NULL;
    ELSE
      old_role := OLD.raw_app_meta_data ->> 'role';
    END IF;
    new_role := NEW.raw_app_meta_data ->> 'role';

    IF old_role IS DISTINCT FROM new_role AND (old_role = 'admin' OR new_role = 'admin') THEN
      INSERT INTO public.audit_log (actor_id, actor_role, action, target_table, target_id, payload_jsonb)
      VALUES (
        auth.uid(),
        coalesce(nullif(auth.role(), ''), 'system'),
        CASE WHEN new_role = 'admin' THEN 'admin.role.granted' ELSE 'admin.role.revoked' END,
        'users',
        NEW.id,
        jsonb_build_object('from', old_role, 'to', new_role)
      );
    END IF;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'audit_admin_role_change: audit row skipped: %', SQLERRM;
  END;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
-- Two triggers because a trigger WHEN clause cannot reference TG_OP, and OLD does not exist on
-- INSERT. Both fire ONLY when the role actually changes (so ordinary sign-ins that touch
-- raw_app_meta_data for other reasons cost nothing).
DROP TRIGGER IF EXISTS on_auth_user_admin_role_insert ON auth.users;
--> statement-breakpoint
CREATE TRIGGER on_auth_user_admin_role_insert
  AFTER INSERT ON auth.users
  FOR EACH ROW
  WHEN (NEW.raw_app_meta_data ->> 'role' = 'admin')
  EXECUTE FUNCTION public.audit_admin_role_change();
--> statement-breakpoint
DROP TRIGGER IF EXISTS on_auth_user_admin_role_update ON auth.users;
--> statement-breakpoint
CREATE TRIGGER on_auth_user_admin_role_update
  AFTER UPDATE OF raw_app_meta_data ON auth.users
  FOR EACH ROW
  WHEN (OLD.raw_app_meta_data ->> 'role' IS DISTINCT FROM NEW.raw_app_meta_data ->> 'role')
  EXECUTE FUNCTION public.audit_admin_role_change();
--> statement-breakpoint
-- Convenience wrappers (run as postgres in the SQL editor, or via the service role). The trigger
-- writes the audit row. Each raises if the user does not exist.
CREATE OR REPLACE FUNCTION public.grant_admin(target uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  UPDATE auth.users
     SET raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"role":"admin"}'::jsonb
   WHERE id = target AND deleted_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'grant_admin: no such user';
  END IF;
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.revoke_admin(target uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  UPDATE auth.users
     SET raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) - 'role'
   WHERE id = target;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'revoke_admin: no such user';
  END IF;
END;
$$;
--> statement-breakpoint
-- Nobody reachable with the publishable key may call these (that would be privilege escalation).
REVOKE ALL ON FUNCTION public.audit_admin_role_change() FROM public, anon, authenticated;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.grant_admin(uuid) FROM public, anon, authenticated;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.revoke_admin(uuid) FROM public, anon, authenticated;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.grant_admin(uuid) TO service_role;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.revoke_admin(uuid) TO service_role;
