-- Story 5.8: personal-data export requests (job record + 1-per-24h rate limit) and the private
-- Storage bucket that holds the generated files.
--
-- Hand-authored (like 0008/0009/0011), NOT drizzle-kit generated: snapshots exist only through 0007,
-- so `db:generate` would re-emit the already-applied 0008-0011 changes. Keep app/lib/db/schema.ts in
-- sync by hand. The set_updated_at() function was created in 0001 — do not recreate it.

CREATE TYPE "public"."data_export_status" AS ENUM('pending', 'ready', 'failed');
--> statement-breakpoint
-- user_id cascades with users: deleting an account (Story 5.9) removes its request rows. Storage
-- OBJECTS do not cascade — Story 5.9 must call deleteUserExports(userId).
CREATE TABLE "data_export_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"user_id" uuid NOT NULL,
	"status" "data_export_status" DEFAULT 'pending' NOT NULL,
	"storage_path" text,
	"bytes" integer,
	"expires_at" timestamp with time zone,
	"error" text
);
--> statement-breakpoint
ALTER TABLE "data_export_requests" ADD CONSTRAINT "data_export_requests_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
-- "My latest requests" / the 24h rate-limit window.
CREATE INDEX "idx_data_export_requests_user_id_created_at" ON "data_export_requests" USING btree ("user_id","created_at");
--> statement-breakpoint
CREATE TRIGGER trg_data_export_requests_updated_at BEFORE UPDATE ON "data_export_requests"
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
--> statement-breakpoint
-- RLS (NFR-S5): owners may only READ their own rows. `anon` is denied by default. There is NO
-- insert / update / delete policy on purpose: every write is done by server code (plain `db`, scoped
-- by the verified user id), and a user-writable row would let someone edit `storage_path` /
-- `expires_at` and make the server sign a link to ANOTHER user's export (IDOR). Rows are removed by
-- the users cascade. (select auth.uid()) is wrapped so Postgres evaluates it once per statement.
ALTER TABLE "data_export_requests" ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE POLICY "data_export_requests_select_own" ON "data_export_requests"
  FOR SELECT TO authenticated USING ((select auth.uid()) = user_id);
--> statement-breakpoint
-- Private bucket for the export files. public = false and NO storage.objects policies: only server
-- code holding the secret key (which bypasses RLS) can write, list or sign these objects. If this
-- statement is rejected for the migration role, create a PRIVATE bucket named `data-exports` in the
-- Supabase dashboard instead (see docs/account-data.md). A pre-existing bucket with this id is forced
-- PRIVATE (DO UPDATE, not DO NOTHING — otherwise a public bucket would silently stay public). The
-- export is a few KB of JSON: cap the object size at 5 MiB and accept only application/json.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('data-exports', 'data-exports', false, 5242880, ARRAY['application/json'])
ON CONFLICT (id) DO UPDATE
  SET public = false,
      file_size_limit = EXCLUDED.file_size_limit,
      allowed_mime_types = EXCLUDED.allowed_mime_types;
