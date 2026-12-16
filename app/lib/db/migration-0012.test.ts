// @vitest-environment node
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// CI has no database, so — like migrations.test.ts for 0011 — guard the hand-authored data-export
// migration (Story 5.8) at the text level. Live behaviour (RLS, the bucket) is verified manually
// against Supabase with the project owner's approval.

const migrationsDir = path.resolve(__dirname, "../../../supabase/migrations");
const sql = readFileSync(path.join(migrationsDir, "0012_data_export_requests.sql"), "utf8");

// Strip SQL comments so assertions can't be satisfied (or tripped) by prose.
const code = sql
  .split("\n")
  .filter((line) => !line.trim().startsWith("--") || line.includes("statement-breakpoint"))
  .join("\n");

describe("0012_data_export_requests.sql", () => {
  it("creates the data_export_status enum (pending | ready | failed)", () => {
    expect(code).toMatch(
      /CREATE TYPE "public"\."data_export_status" AS ENUM\('pending', 'ready', 'failed'\)/
    );
  });

  it("creates the table with the specced columns and defaults", () => {
    expect(code).toMatch(/CREATE TABLE "data_export_requests"/);
    for (const col of [
      /"id" uuid PRIMARY KEY DEFAULT gen_random_uuid\(\) NOT NULL/,
      /"created_at" timestamp with time zone DEFAULT now\(\) NOT NULL/,
      /"updated_at" timestamp with time zone DEFAULT now\(\) NOT NULL/,
      /"user_id" uuid NOT NULL/,
      /"status" "data_export_status" DEFAULT 'pending' NOT NULL/,
      /"storage_path" text,/,
      /"bytes" integer,/,
      /"expires_at" timestamp with time zone,/,
      /"error" text/,
    ]) {
      expect(code).toMatch(col);
    }
  });

  it("links user_id to users with ON DELETE cascade (so account deletion removes the rows)", () => {
    expect(code).toMatch(
      /FOREIGN KEY \("user_id"\) REFERENCES "public"\."users"\("id"\) ON DELETE cascade/
    );
  });

  it("indexes (user_id, created_at) for the rate-limit window", () => {
    expect(code).toMatch(
      /CREATE INDEX "idx_data_export_requests_user_id_created_at" ON "data_export_requests" USING btree \("user_id","created_at"\)/
    );
  });

  it("keeps updated_at current with the existing set_updated_at() trigger (not recreated)", () => {
    expect(code).toMatch(
      /CREATE TRIGGER trg_data_export_requests_updated_at BEFORE UPDATE ON "data_export_requests"\s+FOR EACH ROW EXECUTE FUNCTION set_updated_at\(\)/
    );
    expect(code).not.toMatch(/CREATE (OR REPLACE )?FUNCTION set_updated_at/);
  });

  it("enables RLS", () => {
    expect(code).toMatch(/ALTER TABLE "data_export_requests" ENABLE ROW LEVEL SECURITY/);
  });

  it("gives the owner READ-ONLY access: a single SELECT policy scoped to auth.uid()", () => {
    const policies = [
      ...code.matchAll(/CREATE POLICY "([^"]+)" ON "data_export_requests"\s+FOR (\w+) TO (\w+)/g),
    ];
    expect(policies.map((m) => [m[2], m[3]])).toEqual([["SELECT", "authenticated"]]);
    // The policy compares the row owner to the caller (wrapped select so it's evaluated once).
    expect(code.match(/\(select auth\.uid\(\)\) = user_id/g)?.length).toBe(1);
  });

  it("has NO insert/update/all policy: a user must not be able to edit storage_path / expires_at (IDOR)", () => {
    expect(code).not.toMatch(/FOR (INSERT|UPDATE|ALL)/i);
  });

  it("has NO delete policy and NO policy for anon/public", () => {
    expect(code).not.toMatch(/FOR DELETE/);
    expect(code).not.toMatch(/TO (anon|public)\b/i);
    expect(code).not.toMatch(/GRANT /i);
  });

  it("creates a PRIVATE `data-exports` bucket and no storage.objects policies", () => {
    expect(code).toMatch(
      /INSERT INTO storage\.buckets \(id, name, public, file_size_limit, allowed_mime_types\)\s+VALUES \('data-exports', 'data-exports', false, 5242880, ARRAY\['application\/json'\]\)/
    );
    expect(code).not.toMatch(/storage\.objects/);
    expect(code).not.toMatch(/'data-exports', 'data-exports', true/);
  });

  it("forces a pre-existing bucket PRIVATE (DO UPDATE, never DO NOTHING) with a size cap and JSON-only mime type", () => {
    expect(code).toMatch(/ON CONFLICT \(id\) DO UPDATE\s+SET public = false/);
    expect(code).toMatch(/file_size_limit = EXCLUDED\.file_size_limit/);
    expect(code).toMatch(/allowed_mime_types = EXCLUDED\.allowed_mime_types/);
    expect(code).not.toMatch(/ON CONFLICT \(id\) DO NOTHING/);
  });

  it("separates multi-statement migrations with statement-breakpoints", () => {
    const statements = code.split("--> statement-breakpoint").filter((s) => s.trim());
    const bare = statements.filter((s) => (s.match(/;/g) ?? []).length > 1);
    expect(bare).toEqual([]);
  });
});
