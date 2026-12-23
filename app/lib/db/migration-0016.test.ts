// @vitest-environment node
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// CI has no database, so — like migration-0011/0012/0013/0014/0015 — guard the hand-authored
// ratings migration (Story 7.1) at the text level. Live behavior is verified manually against
// Supabase.

const migrationsDir = path.resolve(__dirname, "../../../supabase/migrations");
const sql = readFileSync(path.join(migrationsDir, "0016_fighter_ratings.sql"), "utf8");
const journal = JSON.parse(
  readFileSync(path.join(migrationsDir, "meta/_journal.json"), "utf8")
) as { entries: Array<{ idx: number; when: number; tag: string }> };

const code = sql
  .split("\n")
  .filter((line) => !line.trim().startsWith("--") || line.includes("statement-breakpoint"))
  .join("\n");

describe("0016_fighter_ratings.sql", () => {
  it("creates both tables with the fact-table id/timestamp columns", () => {
    for (const table of ["fighter_rating_history", "fighter_ratings"]) {
      expect(code).toMatch(new RegExp(`CREATE TABLE IF NOT EXISTS "${table}"`));
    }
  });

  it("gives fighter_rating_history the specced columns and FKs", () => {
    const table = code.match(
      /CREATE TABLE IF NOT EXISTS "fighter_rating_history" \(([\s\S]*?)\n\);/
    )![1];
    expect(table).toMatch(/"fight_id"\s+uuid NOT NULL REFERENCES "fights"\("id"\)/);
    expect(table).toMatch(/"fighter_id"\s+uuid NOT NULL REFERENCES "fighters"\("id"\)/);
    expect(table).toMatch(/"league_id"\s+uuid NOT NULL REFERENCES "leagues"\("id"\)/);
    expect(table).toMatch(/"data_source"\s+text NOT NULL/);
    expect(table).toMatch(/"rating_before"\s+double precision NOT NULL/);
    expect(table).toMatch(/"rating_after"\s+double precision NOT NULL/);
    expect(table).toMatch(/"k_factor"\s+double precision NOT NULL/);
    expect(table).toMatch(/"rated_at"\s+timestamp with time zone/);
  });

  it("gives fighter_ratings the specced columns, a unique fighter_id, and rated_fights default 0", () => {
    const table = code.match(/CREATE TABLE IF NOT EXISTS "fighter_ratings" \(([\s\S]*?)\n\);/)![1];
    expect(table).toMatch(/"fighter_id"\s+uuid NOT NULL REFERENCES "fighters"\("id"\)/);
    expect(table).toMatch(/"rating"\s+double precision NOT NULL/);
    expect(table).toMatch(/"rated_fights"\s+integer NOT NULL DEFAULT 0/);
    expect(table).toMatch(/"last_fought_at"\s+timestamp with time zone/);
  });

  it("indexes (fight_id, fighter_id) uniquely and (fighter_id, rated_at)", () => {
    expect(code).toMatch(
      /CREATE UNIQUE INDEX IF NOT EXISTS "idx_fighter_rating_history_fight_id_fighter_id"\s+ON "fighter_rating_history" \("fight_id", "fighter_id"\);/
    );
    expect(code).toMatch(
      /CREATE INDEX IF NOT EXISTS "idx_fighter_rating_history_fighter_id_rated_at"\s+ON "fighter_rating_history" \("fighter_id", "rated_at"\);/
    );
    expect(code).toMatch(
      /CREATE UNIQUE INDEX IF NOT EXISTS "idx_fighter_ratings_fighter_id"\s+ON "fighter_ratings" \("fighter_id"\);/
    );
  });

  it("attaches the set_updated_at trigger to both tables", () => {
    expect(code).toMatch(
      /CREATE TRIGGER trg_fighter_rating_history_updated_at BEFORE UPDATE ON "fighter_rating_history"/
    );
    expect(code).toMatch(
      /CREATE TRIGGER trg_fighter_ratings_updated_at BEFORE UPDATE ON "fighter_ratings"/
    );
  });

  it("enables RLS and a public SELECT-only policy on both tables, with no write policy", () => {
    for (const table of ["fighter_rating_history", "fighter_ratings"]) {
      expect(code).toMatch(new RegExp(`ALTER TABLE "${table}" ENABLE ROW LEVEL SECURITY;`));
    }
    for (const m of code.matchAll(/CREATE POLICY "[^"]+" ON "[^"]+" FOR (\w+)/g)) {
      expect(m[1]).toBe("SELECT");
    }
    expect(code).not.toMatch(/FOR (INSERT|UPDATE|DELETE|ALL)/);
  });

  it("revokes all anon/authenticated privileges on both tables (no re-GRANT, unlike fighters/fights/events)", () => {
    expect(code).toMatch(
      /REVOKE ALL ON TABLE "fighter_rating_history", "fighter_ratings" FROM anon, authenticated;/
    );
    expect(code).not.toMatch(/GRANT [^;]*ON TABLE[^;]*"fighter_rating/);
  });

  it("defines replace_fighter_ratings() doing a delete-then-insert per league, atomically", () => {
    const fn = code.match(/CREATE OR REPLACE FUNCTION replace_fighter_ratings\([\s\S]*?\$\$;/)![0];
    expect(fn).toContain('DELETE FROM "fighter_rating_history" WHERE "league_id" = p_league_id;');
    expect(fn).toContain('DELETE FROM "fighter_ratings" WHERE "league_id" = p_league_id;');
    expect(fn).toContain('INSERT INTO "fighter_rating_history"');
    expect(fn).toContain('INSERT INTO "fighter_ratings"');
    expect(fn).toContain("jsonb_array_elements(p_history)");
    expect(fn).toContain("jsonb_array_elements(p_ratings)");
  });

  it("revokes execute on replace_fighter_ratings from everyone but the service role", () => {
    expect(code).toMatch(
      /REVOKE ALL ON FUNCTION replace_fighter_ratings\(uuid, text, jsonb, jsonb\) FROM PUBLIC, anon, authenticated;/
    );
  });

  it("has a journal entry strictly after 0015", () => {
    const entry = journal.entries.find((e) => e.tag === "0016_fighter_ratings");
    const prev = journal.entries.find((e) => e.tag === "0015_lock_down_public_tables");
    expect(entry).toBeDefined();
    expect(entry!.when).toBeGreaterThan(prev!.when);
    expect(entry!.idx).toBe(prev!.idx + 1);
  });
});
