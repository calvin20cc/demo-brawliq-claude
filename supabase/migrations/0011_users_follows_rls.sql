-- Story 5.3: user-domain tables (users, follows) + RLS + auth-linked row creation.
--
-- Hand-authored (like 0008/0009), NOT drizzle-kit generated: snapshots exist only through 0007,
-- so `db:generate` would re-emit the already-applied 0008-0010 changes. Keep app/lib/db/schema.ts
-- in sync by hand. The set_updated_at() function was created in 0001 — do not recreate it.

CREATE TYPE "public"."follow_target_type" AS ENUM('fighter', 'fight', 'event');
--> statement-breakpoint
-- users.id IS auth.users.id (no default): rows are created by the on_auth_user_created trigger
-- below, and removed automatically when the auth user is deleted (Story 5.9 account deletion).
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"email" text NOT NULL,
	"display_name" text
);
--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_id_auth_users_id_fk" FOREIGN KEY ("id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
-- target_id is polymorphic (fighter | fight | event per target_type), so it deliberately has no FK.
CREATE TABLE "follows" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"user_id" uuid NOT NULL,
	"target_type" "follow_target_type" NOT NULL,
	"target_id" uuid NOT NULL
);
--> statement-breakpoint
ALTER TABLE "follows" ADD CONSTRAINT "follows_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
CREATE UNIQUE INDEX "idx_follows_user_id_target_type_target_id" ON "follows" USING btree ("user_id","target_type","target_id");
--> statement-breakpoint
CREATE INDEX "idx_follows_user_id_created_at" ON "follows" USING btree ("user_id","created_at");
--> statement-breakpoint
CREATE TRIGGER trg_users_updated_at BEFORE UPDATE ON "users"
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
CREATE TRIGGER trg_follows_updated_at BEFORE UPDATE ON "follows"
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
-- Create the public.users row when a Supabase Auth user is created (first Google sign-in).
-- SECURITY DEFINER: the auth system's role cannot write public.users directly.
-- search_path = '' + fully-qualified names: required hardening for definer functions.
-- Must NEVER raise: an exception in an auth.users trigger would block sign-up for everyone, so
-- any failure is downgraded to a WARNING. The row is self-healed by withUserContext()
-- (app/lib/db/with-user-context.ts) the next time that user touches user-domain data.
CREATE OR REPLACE FUNCTION public.handle_new_user() RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  BEGIN
    INSERT INTO public.users (id, email, display_name)
    VALUES (
      NEW.id,
      COALESCE(NEW.email, ''),
      COALESCE(NEW.raw_user_meta_data ->> 'full_name', NEW.raw_user_meta_data ->> 'name')
    )
    ON CONFLICT (id) DO NOTHING;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'handle_new_user failed for auth user %: %', NEW.id, SQLERRM;
  END;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
-- Trigger functions are not meant to be callable as RPC from the Data API.
REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
--> statement-breakpoint
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
--> statement-breakpoint
-- Backfill accounts that signed in before this migration (e.g. Story 5.1/5.2 testing).
INSERT INTO public.users (id, email, display_name)
SELECT
  id,
  COALESCE(email, ''),
  COALESCE(raw_user_meta_data ->> 'full_name', raw_user_meta_data ->> 'name')
FROM auth.users
ON CONFLICT (id) DO NOTHING;
--> statement-breakpoint
-- RLS (NFR-S5). Only the `authenticated` role gets policies; `anon` is denied by default, and the
-- service role (ingest / ML / admin tooling) bypasses RLS. (select auth.uid()) is wrapped so
-- Postgres evaluates it once per statement instead of once per row.
-- users: no INSERT policy (rows come from the trigger) and no DELETE policy (Story 5.9).
ALTER TABLE "users" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "users_select_own" ON "users"
  FOR SELECT TO authenticated USING ((select auth.uid()) = id);
--> statement-breakpoint
CREATE POLICY "users_update_own" ON "users"
  FOR UPDATE TO authenticated
  USING ((select auth.uid()) = id)
  WITH CHECK ((select auth.uid()) = id);
--> statement-breakpoint
ALTER TABLE "follows" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "follows_select_own" ON "follows"
  FOR SELECT TO authenticated USING ((select auth.uid()) = user_id);
--> statement-breakpoint
CREATE POLICY "follows_insert_own" ON "follows"
  FOR INSERT TO authenticated WITH CHECK ((select auth.uid()) = user_id);
--> statement-breakpoint
CREATE POLICY "follows_update_own" ON "follows"
  FOR UPDATE TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);
--> statement-breakpoint
CREATE POLICY "follows_delete_own" ON "follows"
  FOR DELETE TO authenticated USING ((select auth.uid()) = user_id);
