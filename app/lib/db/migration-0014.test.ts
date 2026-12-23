// @vitest-environment node
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// CI has no database, so — like migration-0012/0013 — guard the hand-authored admin-role migration
// (Story 6.1) at the text level. Live behaviour (grant → audit row, revoke → audit row, anon/
// authenticated denied) is verified manually against Supabase with the project owner's approval.

const migrationsDir = path.resolve(__dirname, "../../../supabase/migrations");
const sql = readFileSync(path.join(migrationsDir, "0014_admin_role_audit.sql"), "utf8");
const journal = JSON.parse(
  readFileSync(path.join(migrationsDir, "meta/_journal.json"), "utf8")
) as { entries: Array<{ idx: number; when: number; tag: string }> };

const code = sql
  .split("\n")
  .filter((line) => !line.trim().startsWith("--") || line.includes("statement-breakpoint"))
  .join("\n");

const fn = (name: string) => {
  const match = code.match(
    new RegExp(`CREATE OR REPLACE FUNCTION public\\.${name}\\([\\s\\S]*?\\n\\$\\$;`)
  );
  expect(match, `function ${name}`).not.toBeNull();
  return match![0];
};

describe("0014_admin_role_audit.sql — audit_log RLS", () => {
  it("enables RLS on audit_log and defines no policy for it (default deny)", () => {
    expect(code).toMatch(/ALTER TABLE "audit_log" ENABLE ROW LEVEL SECURITY;/);
    expect(code).not.toMatch(/CREATE POLICY[^;]*"audit_log"/);
  });
});

describe("0014_admin_role_audit.sql — audit trigger", () => {
  const body = () => fn("audit_admin_role_change");

  it("is SECURITY DEFINER with an empty search_path", () => {
    expect(body()).toMatch(/SECURITY DEFINER/);
    expect(body()).toMatch(/SET search_path = ''/);
  });

  it("never raises: failures become a WARNING", () => {
    expect(body()).toMatch(/EXCEPTION WHEN OTHERS THEN\s+RAISE WARNING/);
  });

  it("writes admin.role.granted / admin.role.revoked with from/to and no email", () => {
    expect(body()).toMatch(/'admin\.role\.granted'/);
    expect(body()).toMatch(/'admin\.role\.revoked'/);
    expect(body()).toMatch(/jsonb_build_object\('from', old_role, 'to', new_role\)/);
    expect(body().toLowerCase()).not.toContain("email");
  });

  it("only audits when the role actually changes and admin is involved", () => {
    expect(body()).toMatch(
      /old_role IS DISTINCT FROM new_role AND \(old_role = 'admin' OR new_role = 'admin'\)/
    );
  });

  it("records who acted (auth.uid) and falls back to 'system' outside a request", () => {
    expect(body()).toMatch(/auth\.uid\(\)/);
    expect(body()).toMatch(/'system'/);
  });

  it("targets the user row, not an email", () => {
    expect(body()).toMatch(/'users',\s+NEW\.id/);
  });

  it("is attached by two re-runnable triggers that fire only on a real role change", () => {
    expect(code).toMatch(/DROP TRIGGER IF EXISTS on_auth_user_admin_role_insert ON auth\.users;/);
    expect(code).toMatch(/DROP TRIGGER IF EXISTS on_auth_user_admin_role_update ON auth\.users;/);
    expect(code).toMatch(
      /CREATE TRIGGER on_auth_user_admin_role_insert\s+AFTER INSERT ON auth\.users[\s\S]*?WHEN \(NEW\.raw_app_meta_data ->> 'role' = 'admin'\)/
    );
    expect(code).toMatch(
      /CREATE TRIGGER on_auth_user_admin_role_update\s+AFTER UPDATE OF raw_app_meta_data ON auth\.users[\s\S]*?WHEN \(OLD\.raw_app_meta_data ->> 'role' IS DISTINCT FROM NEW\.raw_app_meta_data ->> 'role'\)/
    );
  });

  it("does not reference TG_OP in a WHEN clause (invalid in Postgres)", () => {
    expect(code).not.toMatch(/WHEN \([^)]*TG_OP/);
  });
});

describe("0014_admin_role_audit.sql — grant/revoke functions", () => {
  it.each(["grant_admin", "revoke_admin"])(
    "%s is SECURITY DEFINER, search_path '' and checks the user exists",
    (name) => {
      const body = fn(name);
      expect(body).toMatch(/SECURITY DEFINER/);
      expect(body).toMatch(/SET search_path = ''/);
      expect(body).toMatch(/IF NOT FOUND THEN\s+RAISE EXCEPTION/);
    }
  );

  it("grant_admin sets app_metadata.role (never user_metadata) and skips soft-deleted users", () => {
    const body = fn("grant_admin");
    expect(body).toMatch(
      /raw_app_meta_data = coalesce\(raw_app_meta_data, '\{\}'::jsonb\) \|\| '\{"role":"admin"\}'::jsonb/
    );
    expect(body).not.toMatch(/raw_user_meta_data/);
    expect(body).toMatch(/deleted_at IS NULL/);
  });

  it("revoke_admin removes the role key", () => {
    expect(fn("revoke_admin")).toMatch(/raw_app_meta_data, '\{\}'::jsonb\) - 'role'/);
  });

  it.each(["audit_admin_role_change()", "grant_admin(uuid)", "revoke_admin(uuid)"])(
    "revokes %s from public, anon and authenticated",
    (sig) => {
      const escaped = sig.replace(/[()]/g, "\\$&");
      expect(code).toMatch(
        new RegExp(`REVOKE ALL ON FUNCTION public\\.${escaped} FROM public, anon, authenticated;`)
      );
    }
  );

  it("grants execute on grant/revoke to service_role only", () => {
    expect(code).toMatch(/GRANT EXECUTE ON FUNCTION public\.grant_admin\(uuid\) TO service_role;/);
    expect(code).toMatch(/GRANT EXECUTE ON FUNCTION public\.revoke_admin\(uuid\) TO service_role;/);
    expect(code).not.toMatch(/GRANT EXECUTE[^;]*TO (public|anon|authenticated)/);
  });
});

describe("0014_admin_role_audit.sql — hygiene", () => {
  it("is re-runnable: no bare CREATE TRIGGER / CREATE FUNCTION without a guard", () => {
    for (const m of code.matchAll(/CREATE TRIGGER (\w+)/g)) {
      expect(code).toMatch(new RegExp(`DROP TRIGGER IF EXISTS ${m[1]} ON`));
    }
    expect(code).not.toMatch(/CREATE FUNCTION/);
  });

  it("has a journal entry whose `when` is strictly greater than 0013's", () => {
    const entry = journal.entries.find((e) => e.tag === "0014_admin_role_audit");
    const prev = journal.entries.find((e) => e.tag === "0013_account_deletion");
    expect(entry).toBeDefined();
    expect(entry!.when).toBeGreaterThan(prev!.when);
    expect(entry!.idx).toBe(prev!.idx + 1);
  });
});
