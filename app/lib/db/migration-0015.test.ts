// @vitest-environment node
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// CI has no database, so — like migration-0012/0013/0014 — guard the hand-authored lockdown
// migration at the text level. Live behaviour was verified in a rolled-back transaction before it
// was applied (see docs/runbook or the 6.2 story notes).

const migrationsDir = path.resolve(__dirname, "../../../supabase/migrations");
const sql = readFileSync(path.join(migrationsDir, "0015_lock_down_public_tables.sql"), "utf8");
const journal = JSON.parse(
  readFileSync(path.join(migrationsDir, "meta/_journal.json"), "utf8")
) as { entries: Array<{ idx: number; when: number; tag: string }> };

const code = sql
  .split("\n")
  .filter((line) => !line.trim().startsWith("--") || line.includes("statement-breakpoint"))
  .join("\n");

const LOCKED = [
  "events",
  "fighters",
  "fights",
  "leagues",
  "rounds",
  "ingest_runs",
  "revalidate_idempotency_keys",
];
const READ_ONLY_FOR_AUTHENTICATED = ["fighters", "fights", "events"];
const CLOSED = ["leagues", "rounds", "ingest_runs", "revalidate_idempotency_keys"];

describe("0015_lock_down_public_tables.sql", () => {
  it.each(LOCKED)("enables RLS on %s", (table) => {
    expect(code).toMatch(new RegExp(`ALTER TABLE "${table}" ENABLE ROW LEVEL SECURITY;`));
  });

  it("closes leagues/rounds/ingest_runs/revalidate_idempotency_keys completely (no policy, no grant)", () => {
    for (const t of CLOSED) {
      expect(code).not.toMatch(new RegExp(`CREATE POLICY[^;]*ON "${t}"`));
      expect(code).not.toMatch(new RegExp(`GRANT [^;]*ON TABLE[^;]*"${t}"`));
    }
    expect(code).toMatch(
      /REVOKE ALL ON TABLE "leagues", "rounds", "ingest_runs", "revalidate_idempotency_keys" FROM anon, authenticated;/
    );
  });

  it.each(READ_ONLY_FOR_AUTHENTICATED)(
    "keeps %s readable (SELECT only) by authenticated — followTarget's targetExists() runs as that role",
    (table) => {
      expect(code).toMatch(
        new RegExp(
          `CREATE POLICY "${table}_select_authenticated" ON "${table}" FOR SELECT TO authenticated USING \\(true\\);`
        )
      );
    }
  );

  it("grants authenticated nothing but SELECT on fighters/fights/events, and anon nothing", () => {
    expect(code).toMatch(
      /REVOKE ALL ON TABLE "fighters", "fights", "events" FROM anon, authenticated;/
    );
    expect(code).toMatch(/GRANT SELECT ON TABLE "fighters", "fights", "events" TO authenticated;/);
    const grants = [...code.matchAll(/GRANT ([^;]*?) ON TABLE[^;]*TO ([^;]*);/g)];
    for (const [, privs, to] of grants) {
      expect(privs.trim()).toBe("SELECT");
      expect(to).not.toMatch(/anon/);
    }
  });

  it("creates no policy that would let a write through", () => {
    for (const m of code.matchAll(/CREATE POLICY "[^"]+" ON "[^"]+" FOR (\w+)/g)) {
      expect(m[1]).toBe("SELECT");
    }
    expect(code).not.toMatch(/FOR (INSERT|UPDATE|DELETE|ALL)/);
  });

  it("removes TRUNCATE/REFERENCES/TRIGGER (which RLS cannot police) from the already-RLS tables", () => {
    expect(code).toMatch(
      /REVOKE TRUNCATE, REFERENCES, TRIGGER ON TABLE[\s\S]*?FROM anon, authenticated;/
    );
    for (const t of [
      "audit_log",
      "data_export_requests",
      "follows",
      "model_calibration",
      "prediction_outcomes",
      "predictions",
      "users",
    ]) {
      expect(code).toContain(`"${t}"`);
    }
  });

  it("does NOT strip the table access the follows/users RLS policies rely on", () => {
    expect(code).not.toMatch(/REVOKE ALL ON TABLE[^;]*"(follows|users|data_export_requests)"/);
    expect(code).not.toMatch(/REVOKE (SELECT|INSERT|UPDATE|DELETE)/);
  });

  it("is re-runnable: every CREATE POLICY has a DROP POLICY IF EXISTS", () => {
    for (const m of code.matchAll(/CREATE POLICY "([^"]+)" ON "([^"]+)"/g)) {
      expect(code).toContain(`DROP POLICY IF EXISTS "${m[1]}" ON "${m[2]}";`);
    }
  });

  it("has a journal entry strictly after 0014", () => {
    const entry = journal.entries.find((e) => e.tag === "0015_lock_down_public_tables");
    const prev = journal.entries.find((e) => e.tag === "0014_admin_role_audit");
    expect(entry).toBeDefined();
    expect(entry!.when).toBeGreaterThan(prev!.when);
    expect(entry!.idx).toBe(prev!.idx + 1);
  });
});
