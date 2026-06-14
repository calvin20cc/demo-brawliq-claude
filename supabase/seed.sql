-- Seed data for BrawlIQ. Idempotent: safe to re-run in any environment.
-- Not run by `drizzle-kit migrate`; apply manually (Supabase SQL editor or
-- `psql "$DIRECT_URL" -f supabase/seed.sql`).

-- The single league for the MVP. id is auto-generated; slug is the natural key.
INSERT INTO leagues (slug, name)
VALUES ('ufc', 'UFC')
ON CONFLICT (slug) DO NOTHING;
