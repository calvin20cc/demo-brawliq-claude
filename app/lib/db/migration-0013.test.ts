// @vitest-environment node
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// CI has no database, so — like migration-0012.test.ts — guard the hand-authored account-deletion
// migration (Story 5.9) at the text level. Live behaviour (RLS, the purge function, pg_cron) is
// verified manually against Supabase with the project owner's approval.

const migrationsDir = path.resolve(__dirname, "../../../supabase/migrations");
const sql = readFileSync(path.join(migrationsDir, "0013_account_deletion.sql"), "utf8");
const journal = JSON.parse(
  readFileSync(path.join(migrationsDir, "meta/_journal.json"), "utf8")
) as { entries: Array<{ idx: number; when: number; tag: string }> };

// Strip SQL comments so assertions can't be satisfied (or tripped) by prose.
const code = sql
  .split("\n")
  .filter((line) => !line.trim().startsWith("--") || line.includes("statement-breakpoint"))
  .join("\n");

const policy = (name: string) => {
  const match = code.match(new RegExp(`CREATE POLICY "${name}" ON "[^"]+"[\\s\\S]*?;\\n`));
  expect(match, `policy ${name}`).not.toBeNull();
  return match![0];
};

describe("0013_account_deletion.sql — users.deleted_at", () => {
  it("adds a nullable timestamptz deleted_at column", () => {
    expect(code).toMatch(
      /ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "deleted_at" timestamp with time zone;/
    );
    expect(code).not.toMatch(/"deleted_at" timestamp with time zone NOT NULL/);
  });

  it("adds a PARTIAL index so the daily purge scans only tombstones", () => {
    expect(code).toMatch(
      /CREATE INDEX IF NOT EXISTS "idx_users_deleted_at" ON "users" USING btree \("deleted_at"\) WHERE "deleted_at" IS NOT NULL/
    );
  });
});

describe("0013_account_deletion.sql — deleted accounts are inert (RLS)", () => {
  it.each(["users_select_own", "users_update_own"])(
    "%s is recreated with a deleted_at IS NULL guard",
    (name) => {
      expect(policy(name)).toMatch(/deleted_at IS NULL/);
    }
  );

  it("users_update_own also guards WITH CHECK, so a user can never set deleted_at themselves", () => {
    const update = policy("users_update_own");
    expect(update).toMatch(/USING \(\(select auth\.uid\(\)\) = id AND deleted_at IS NULL\)/);
    expect(update).toMatch(/WITH CHECK \(\(select auth\.uid\(\)\) = id AND deleted_at IS NULL\)/);
  });

  it.each([
    "follows_select_own",
    "follows_insert_own",
    "follows_update_own",
    "follows_delete_own",
    "data_export_requests_select_own",
  ])("%s requires the caller's own (visible, i.e. not deleted) users row", (name) => {
    const p = policy(name);
    expect(p).toMatch(/\(select auth\.uid\(\)\) = user_id/);
    expect(p).toMatch(
      /EXISTS \(SELECT 1 FROM public\.users u WHERE u\.id = \(select auth\.uid\(\)\)\)/
    );
    expect(p).toMatch(/TO authenticated/);
  });

  it("drops every policy before recreating it (no duplicates) and adds none for anon/public", () => {
    const dropped = [...code.matchAll(/DROP POLICY IF EXISTS "([^"]+)"/g)].map((m) => m[1]).sort();
    const created = [...code.matchAll(/CREATE POLICY "([^"]+)"/g)].map((m) => m[1]).sort();
    expect(created).toEqual(dropped);
    // \bTO: `INSERT INTO public.audit_log` is not a policy target.
    expect(code).not.toMatch(/\bTO (anon|public)\b/i);
  });
});

describe("0013_account_deletion.sql — purge_deleted_accounts()", () => {
  it("is SECURITY DEFINER with an empty search_path (definer-function hardening)", () => {
    expect(code).toMatch(
      /CREATE OR REPLACE FUNCTION public\.purge_deleted_accounts\(batch integer DEFAULT 100\)/
    );
    expect(code).toMatch(/SECURITY DEFINER\s+SET search_path = ''/);
  });

  it("is NOT callable over the Data API: revoked from PUBLIC, anon and authenticated", () => {
    expect(code).toMatch(
      /REVOKE ALL ON FUNCTION public\.purge_deleted_accounts\(integer\) FROM PUBLIC, anon, authenticated/
    );
    expect(code).not.toMatch(/GRANT EXECUTE/i);
  });

  it("only touches tombstones older than 30 days, bounded and lock-safe", () => {
    expect(code).toMatch(/deleted_at IS NOT NULL\s+AND deleted_at < now\(\) - interval '30 days'/);
    expect(code).toMatch(/LIMIT batch\s+FOR UPDATE SKIP LOCKED/);
  });

  it("anonymizes the user's audit rows (nulls the ids, keeps the rows) and never deletes them", () => {
    expect(code).toMatch(/UPDATE public\.audit_log SET actor_id = NULL WHERE actor_id = rec\.id/);
    expect(code).toMatch(/UPDATE public\.audit_log SET target_id = NULL WHERE target_id = rec\.id/);
    expect(code).not.toMatch(/DELETE FROM public\.audit_log/);
  });

  it("hard-deletes the auth user (which cascades the tombstone)", () => {
    expect(code).toMatch(/DELETE FROM auth\.users WHERE id = rec\.id/);
  });

  it("writes a system audit row that carries NO user id", () => {
    const insert = code.match(/INSERT INTO public\.audit_log[\s\S]*?;\n/)![0];
    expect(insert).toMatch(/'account\.deletion\.purged', 'system', 'users', '\{\}'::jsonb/);
    expect(insert).not.toMatch(/rec\.id|actor_id|target_id/);
  });

  it("never raises for one bad row: it skips with a WARNING and continues", () => {
    expect(code).toMatch(
      /EXCEPTION WHEN OTHERS THEN\s+RAISE WARNING 'purge_deleted_accounts: one account was skipped/
    );
    expect(code).toMatch(/RETURN purged/);
  });

  it("removes an ORPHAN tombstone when the auth user is already gone (ROW_COUNT = 0), so it isn't re-selected daily", () => {
    expect(code).toMatch(
      /DELETE FROM auth\.users WHERE id = rec\.id;\s+GET DIAGNOSTICS deleted_rows = ROW_COUNT;/
    );
    expect(code).toMatch(
      /IF deleted_rows = 0 THEN\s+[\s\S]*?DELETE FROM public\.users WHERE id = rec\.id;/
    );
  });

  it("logs the purged count (pg_cron doesn't keep the returned value)", () => {
    expect(code).toMatch(/RAISE LOG 'purge_deleted_accounts: purged % account\(s\)', purged/);
  });
});

describe("0013_account_deletion.sql — re-runnable", () => {
  it("uses IF [NOT] EXISTS on the column, the index and every policy drop", () => {
    expect(code).toMatch(/ADD COLUMN IF NOT EXISTS "deleted_at"/);
    expect(code).toMatch(/CREATE INDEX IF NOT EXISTS "idx_users_deleted_at"/);
    expect(code).not.toMatch(/DROP POLICY "/);
    expect(code).not.toMatch(/ADD COLUMN "deleted_at"/);
  });

  it("a permission error while scheduling only WARNS (it must not fail the whole migration)", () => {
    const schedule = code.match(/IF EXISTS \(SELECT 1 FROM pg_extension[\s\S]*?\$\$;/)![0];
    expect(schedule).toMatch(
      /EXCEPTION WHEN OTHERS THEN\s+RAISE WARNING 'could not schedule purge-deleted-accounts/
    );
  });
});

describe("0013_account_deletion.sql — pg_cron schedule", () => {
  it("tries to enable pg_cron but only WARNS if the migration role can't", () => {
    expect(code).toMatch(/CREATE EXTENSION IF NOT EXISTS pg_cron/);
    expect(code).toMatch(
      /EXCEPTION WHEN OTHERS THEN\s+RAISE WARNING 'pg_cron could not be enabled/
    );
  });

  it("schedules the purge daily, replacing (never duplicating) a job of the same name", () => {
    expect(code).toMatch(
      /cron\.unschedule\(jobid\) FROM cron\.job WHERE jobname = 'purge-deleted-accounts'/
    );
    expect(code).toMatch(
      /cron\.schedule\('purge-deleted-accounts', '17 3 \* \* \*', 'select public\.purge_deleted_accounts\(\)'\)/
    );
    expect(code).toMatch(/IF EXISTS \(SELECT 1 FROM pg_extension WHERE extname = 'pg_cron'\)/);
  });
});

describe("0013_account_deletion.sql — hygiene", () => {
  it("separates multi-statement migrations with statement-breakpoints (DO blocks and the function body excepted)", () => {
    const statements = code.split("--> statement-breakpoint").filter((s) => s.trim());
    const bare = statements.filter((s) => {
      if (/\$\$/.test(s)) return false; // a function / DO body legitimately contains semicolons
      return (s.match(/;/g) ?? []).length > 1;
    });
    expect(bare).toEqual([]);
  });

  it("registers 0013 as idx 13 with a `when` newer than every earlier entry", () => {
    const entry = journal.entries.find((e) => e.tag === "0013_account_deletion");
    expect(entry?.idx).toBe(13);
    for (const other of journal.entries) {
      if (other.idx < 13) expect(entry!.when, other.tag).toBeGreaterThan(other.when);
    }
  });
});
