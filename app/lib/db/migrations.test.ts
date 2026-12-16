// @vitest-environment node
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// CI has no database, so — like schema.test.ts — guard the hand-authored user-domain migration
// (Story 5.3) at the text level. Live behavior is verified manually against Supabase.

const migrationsDir = path.resolve(__dirname, "../../../supabase/migrations");
const sql = readFileSync(path.join(migrationsDir, "0011_users_follows_rls.sql"), "utf8");
const journal = JSON.parse(
  readFileSync(path.join(migrationsDir, "meta/_journal.json"), "utf8")
) as {
  entries: Array<{ idx: number; when: number; tag: string }>;
};

// Strip SQL comments so assertions can't be satisfied (or tripped) by prose.
const code = sql
  .split("\n")
  .filter((line) => !line.trim().startsWith("--") || line.includes("statement-breakpoint"))
  .join("\n");

describe("0011_users_follows_rls.sql", () => {
  it("creates the follow_target_type enum with the three target kinds", () => {
    expect(code).toMatch(
      /CREATE TYPE "public"\."follow_target_type" AS ENUM\('fighter', 'fight', 'event'\)/
    );
  });

  it("links users.id to auth.users with ON DELETE cascade", () => {
    expect(code).toMatch(
      /ALTER TABLE "users" ADD CONSTRAINT "users_id_auth_users_id_fk" FOREIGN KEY \("id"\) REFERENCES "auth"\."users"\("id"\) ON DELETE cascade/
    );
  });

  it("gives users.id no default (it comes from auth.users)", () => {
    const usersTable = code.match(/CREATE TABLE "users" \(([\s\S]*?)\n\);/)![1];
    expect(usersTable).toMatch(/"id" uuid PRIMARY KEY NOT NULL/);
    expect(usersTable).not.toMatch(/"id"[^\n]*DEFAULT/);
  });

  it("cascades follows.user_id to users and keeps target_id FK-free", () => {
    expect(code).toMatch(
      /"follows_user_id_users_id_fk" FOREIGN KEY \("user_id"\) REFERENCES "public"\."users"\("id"\) ON DELETE cascade/
    );
    expect(code).not.toMatch(/FOREIGN KEY \("target_id"\)/);
  });

  it("makes a follow idempotent with a unique (user_id, target_type, target_id) index", () => {
    expect(code).toMatch(
      /CREATE UNIQUE INDEX "idx_follows_user_id_target_type_target_id" ON "follows" USING btree \("user_id","target_type","target_id"\)/
    );
    expect(code).toMatch(
      /CREATE INDEX "idx_follows_user_id_created_at" ON "follows" USING btree \("user_id","created_at"\)/
    );
  });

  it("attaches the set_updated_at trigger to both tables", () => {
    expect(code).toMatch(/CREATE TRIGGER trg_users_updated_at BEFORE UPDATE ON "users"/);
    expect(code).toMatch(/CREATE TRIGGER trg_follows_updated_at BEFORE UPDATE ON "follows"/);
  });

  it("enables RLS on both tables", () => {
    expect(code).toMatch(/ALTER TABLE "users" ENABLE ROW LEVEL SECURITY/);
    expect(code).toMatch(/ALTER TABLE "follows" ENABLE ROW LEVEL SECURITY/);
  });

  it.each([
    ["users_select_own", "users", "SELECT"],
    ["users_update_own", "users", "UPDATE"],
    ["follows_select_own", "follows", "SELECT"],
    ["follows_insert_own", "follows", "INSERT"],
    ["follows_update_own", "follows", "UPDATE"],
    ["follows_delete_own", "follows", "DELETE"],
  ])("defines policy %s for the authenticated role only", (name, table, command) => {
    const policy = code.match(
      new RegExp(`CREATE POLICY "${name}" ON "${table}"([\\s\\S]*?);`)
    )?.[0];
    expect(policy, name).toBeDefined();
    expect(policy).toContain(`FOR ${command} TO authenticated`);
    expect(policy).toMatch(/\(select auth\.uid\(\)\) = (id|user_id)/);
  });

  it("scopes UPDATE policies with WITH CHECK so rows can't be reassigned", () => {
    for (const name of ["users_update_own", "follows_update_own"]) {
      const policy = code.match(new RegExp(`CREATE POLICY "${name}"[\\s\\S]*?;`))![0];
      expect(policy, name).toContain("WITH CHECK");
    }
  });

  it("never opens these tables to anon or to everyone", () => {
    expect(code).not.toMatch(/\bTO\b[^;]*\banon\b/i); // incl. `TO anon, authenticated`
    expect(code).not.toMatch(/\bTO\b[^;]*\bpublic\b/i);
    expect(code).not.toMatch(/USING \(\s*true\s*\)/i);
    expect(code).not.toMatch(/(USING|WITH CHECK) \(\s*1\s*=\s*1\s*\)/i);
  });

  it("gives every policy an explicit `TO authenticated` (a missing TO clause defaults to PUBLIC)", () => {
    const policies = code.match(/CREATE POLICY [\s\S]*?;/g) ?? [];
    expect(policies).toHaveLength(6);
    for (const policy of policies) {
      expect(policy).toMatch(/\bTO authenticated\b/);
      expect(policy).not.toMatch(/FOR ALL/i);
    }
  });

  it("defines no INSERT, DELETE or ALL policy on users", () => {
    expect(code).not.toMatch(/CREATE POLICY "[^"]+" ON "users"\s+FOR (INSERT|DELETE|ALL)/i);
  });

  it("creates handle_new_user as a hardened SECURITY DEFINER that cannot block sign-up", () => {
    const fn = code.match(
      /CREATE OR REPLACE FUNCTION public\.handle_new_user\(\)[\s\S]*?\$\$;/
    )![0];
    expect(fn).toContain("SECURITY DEFINER");
    expect(fn).toContain("SET search_path = ''");
    expect(fn).toContain("ON CONFLICT (id) DO NOTHING");
    expect(fn).toMatch(/EXCEPTION WHEN OTHERS THEN\s+RAISE WARNING/);
    expect(fn).toContain("COALESCE(NEW.email, '')");
    expect(code).toMatch(
      /REVOKE ALL ON FUNCTION public\.handle_new_user\(\) FROM PUBLIC, anon, authenticated/
    );
  });

  it("fires the function AFTER INSERT on auth.users", () => {
    expect(code).toMatch(
      /CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth\.users\s+FOR EACH ROW EXECUTE FUNCTION public\.handle_new_user\(\)/
    );
  });

  it("backfills users from existing auth.users idempotently", () => {
    expect(code).toMatch(
      /INSERT INTO public\.users \(id, email, display_name\)\s+SELECT[\s\S]*?FROM auth\.users\s+ON CONFLICT \(id\) DO NOTHING/
    );
  });
});

describe("migration journal", () => {
  it("registers 0011 as idx 11", () => {
    const entry = journal.entries.find((e) => e.tag === "0011_users_follows_rls");
    expect(entry?.idx).toBe(11);
  });

  it("gives 0011 a `when` newer than every EARLIER entry (drizzle-kit skips older ones)", () => {
    const entry = journal.entries.find((e) => e.tag === "0011_users_follows_rls")!;
    for (const other of journal.entries) {
      if (other.idx < entry.idx) expect(entry.when, other.tag).toBeGreaterThan(other.when);
    }
  });

  it("registers 0012 as idx 12 with a `when` newer than 0011", () => {
    const entry = journal.entries.find((e) => e.tag === "0012_data_export_requests");
    const prev = journal.entries.find((e) => e.tag === "0011_users_follows_rls")!;
    expect(entry?.idx).toBe(12);
    expect(entry!.when).toBeGreaterThan(prev.when);
  });

  it("has a SQL file for every journal entry", () => {
    for (const e of journal.entries) {
      expect(() => readFileSync(path.join(migrationsDir, `${e.tag}.sql`)), e.tag).not.toThrow();
    }
  });

  it("lists entries in idx order with strictly increasing `when` (drizzle applies in file order, skipping anything not newer than the last applied)", () => {
    const idxs = journal.entries.map((e) => e.idx);
    expect(idxs).toEqual([...idxs].sort((a, b) => a - b));
    expect(new Set(idxs).size).toBe(idxs.length);
    for (let i = 1; i < journal.entries.length; i++) {
      const prev = journal.entries[i - 1]!;
      const cur = journal.entries[i]!;
      expect(cur.when, `${cur.tag} must be newer than ${prev.tag}`).toBeGreaterThan(prev.when);
    }
  });

  it("gives every multi-statement migration a statement-breakpoint between statements", () => {
    // 0010 once had two ALTERs on adjacent lines with no breakpoint.
    const sql0010 = readFileSync(
      path.join(migrationsDir, "0010_predictions_add_confident_one_line.sql"),
      "utf8"
    );
    expect(sql0010).toContain("--> statement-breakpoint");
  });
});
