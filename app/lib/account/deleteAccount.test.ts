// @vitest-environment node
import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  executes: [] as unknown[],
  userRows: [] as unknown[],
  selectWheres: [] as unknown[],
  deletes: [] as Array<{ table: unknown; where: unknown }>,
  updates: [] as Array<{ set: Record<string, unknown>; where: unknown }>,
  inserts: [] as unknown[],
  order: [] as string[],
  deleteUserExports: vi.fn(),
  deleteUser: vi.fn(),
  updateUserById: vi.fn(),
  ensureUserRow: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/app/lib/account/exportStorage", () => ({ deleteUserExports: m.deleteUserExports }));
vi.mock("@/app/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    auth: { admin: { deleteUser: m.deleteUser, updateUserById: m.updateUserById } },
  }),
}));
vi.mock("@/app/lib/db/with-user-context", () => ({ ensureUserRow: m.ensureUserRow }));
vi.mock("@/app/lib/db/client", () => {
  const tx = {
    execute: (q: unknown) => {
      m.executes.push(q);
      m.order.push("execute");
      return Promise.resolve();
    },
    select: () => {
      const chain: Record<string, unknown> = {};
      chain.from = () => chain;
      chain.limit = () => chain;
      chain.where = (arg: unknown) => {
        m.selectWheres.push(arg);
        return chain;
      };
      chain.then = (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) =>
        Promise.resolve(m.userRows).then(res, rej);
      return chain;
    },
    delete: (table: unknown) => ({
      where: (where: unknown) => {
        m.deletes.push({ table, where });
        m.order.push("delete");
        return Promise.resolve();
      },
    }),
    update: () => ({
      set: (set: Record<string, unknown>) => ({
        where: (where: unknown) => {
          m.updates.push({ set, where });
          m.order.push("update");
          return Promise.resolve();
        },
      }),
    }),
    insert: () => ({
      values: (v: unknown) => {
        m.inserts.push(v);
        m.order.push("audit");
        return Promise.resolve();
      },
    }),
  };
  return { db: { transaction: (fn: (t: typeof tx) => unknown) => fn(tx) } };
});

import { dataExportRequests, follows } from "@/app/lib/db/schema";
import { exportLockKey } from "@/app/lib/account/lockKeys";

import { AUDIT_ACTION_DELETION_REQUESTED, deleteAccount } from "./deleteAccount";

const dialect = new PgDialect();
const render = (q: unknown) => dialect.sqlToQuery(q as SQL);

const USER = "123e4567-e89b-12d3-a456-426614174000";

beforeEach(() => {
  vi.clearAllMocks();
  m.executes = [];
  m.userRows = [{ id: USER, deletedAt: null }];
  m.selectWheres = [];
  m.deletes = [];
  m.updates = [];
  m.inserts = [];
  m.order = [];
  m.deleteUserExports.mockResolvedValue(0);
  m.deleteUser.mockResolvedValue({ data: {}, error: null });
  m.updateUserById.mockResolvedValue({ data: {}, error: null });
});

describe("deleteAccount — day-0 database step", () => {
  it("takes the SAME advisory lock as the data-export claim, before anything else", async () => {
    await deleteAccount(USER);
    const lock = render(m.executes[0]);
    expect(lock.sql).toMatch(/pg_advisory_xact_lock\(hashtextextended\(/);
    expect(lock.params).toContain(`data_export:${USER}`);
    expect(exportLockKey(USER)).toBe(`data_export:${USER}`); // the one shared helper
    expect(m.order[0]).toBe("execute");
  });

  it("deletes follows + export requests, tombstones the row, and writes the audit row IN THE SAME transaction", async () => {
    const out = await deleteAccount(USER);
    expect(out.steps.database).toBe("done");

    expect(m.deletes.map((d) => d.table)).toEqual([follows, dataExportRequests]);
    for (const d of m.deletes) expect(render(d.where).params).toContain(USER);
    // lock → deletes → tombstone → audit, all inside the one transaction
    expect(m.order).toEqual(["execute", "delete", "delete", "update", "audit"]);

    const [{ set, where }] = m.updates;
    expect(render(where).params).toContain(USER);
    expect(set.displayName).toBeNull();
    expect(render(set.deletedAt).sql).toBe("now()");
    expect(render(set.email).sql).toMatch(/'deleted-' \|\| .*"id"::text \|\| '@brawliq\.invalid'/);

    expect(m.inserts).toEqual([
      {
        actorId: USER,
        actorRole: "user",
        action: AUDIT_ACTION_DELETION_REQUESTED,
        targetTable: "users",
        targetId: USER,
        payloadJsonb: { stage: "tombstoned", outcome: "done" },
      },
    ]);
    expect(AUDIT_ACTION_DELETION_REQUESTED).toBe("account.deletion.requested");
  });

  it("never uses ensureUserRow; a MISSING users row gets a tombstone INSERTED from the auth user (so the purge still finds it)", async () => {
    m.userRows = [];
    const out = await deleteAccount(USER);
    expect(out.steps.database).toBe("created");
    expect(m.ensureUserRow).not.toHaveBeenCalled();
    expect(m.updates).toEqual([]);

    // executes[0] is the lock; executes[1] is the tombstone insert … select from auth.users
    const insert = render(m.executes[1]);
    expect(insert.sql).toMatch(/insert into public\.users \(id, email, display_name, deleted_at\)/);
    expect(insert.sql).toMatch(/'deleted-' \|\| id::text \|\| '@brawliq\.invalid'/);
    expect(insert.sql).toMatch(
      /from auth\.users\s+where id = .*::uuid\s+on conflict \(id\) do nothing/
    );
    expect(insert.params).toContain(USER);

    expect(m.inserts).toHaveLength(1);
    expect((m.inserts[0] as { payloadJsonb: unknown }).payloadJsonb).toEqual({
      stage: "tombstoned",
      outcome: "created",
    });
    // …and storage + auth are still cleaned up.
    expect(m.deleteUserExports).toHaveBeenCalledWith(USER);
    expect(m.deleteUser).toHaveBeenCalledWith(USER, true);
  });

  it("is idempotent: an already-tombstoned account writes NOTHING (no second audit row) but still finishes storage + auth", async () => {
    m.userRows = [{ id: USER, deletedAt: new Date("2026-12-01T00:00:00Z") }];
    const out = await deleteAccount(USER);
    expect(out.steps.database).toBe("already-done");
    expect(m.deletes).toEqual([]);
    expect(m.updates).toEqual([]);
    expect(m.inserts).toEqual([]);
    expect(m.deleteUserExports).toHaveBeenCalledTimes(1);
    expect(m.deleteUser).toHaveBeenCalledTimes(1);
  });
});

describe("deleteAccount — storage and auth steps", () => {
  it("removes export objects, scrubs the auth user's PII, THEN soft-deletes it (never a hard delete at day 0)", async () => {
    const out = await deleteAccount(USER);
    expect(out.steps).toEqual({ database: "done", storage: "done", auth: "done" });
    expect(m.deleteUserExports).toHaveBeenCalledWith(USER);
    expect(m.updateUserById).toHaveBeenCalledWith(USER, {
      email: `deleted-${USER}@brawliq.invalid`,
      email_confirm: true,
      user_metadata: {},
    });
    expect(m.deleteUser).toHaveBeenCalledWith(USER, true);
    const order = (fn: { mock: { invocationCallOrder: number[] } }) =>
      fn.mock.invocationCallOrder[0];
    expect(order(m.deleteUserExports)).toBeLessThan(order(m.updateUserById));
    expect(order(m.updateUserById)).toBeLessThan(order(m.deleteUser));
  });

  it("a storage failure fails the whole deletion (the files hold PII), leaves auth untouched, and keeps the tombstone so a retry finishes", async () => {
    m.deleteUserExports.mockRejectedValue(new Error("list failed"));
    await expect(deleteAccount(USER)).rejects.toThrow("list failed");
    expect(m.updateUserById).not.toHaveBeenCalled();
    expect(m.deleteUser).not.toHaveBeenCalled();
    expect(m.updates).toHaveLength(1);
  });

  it("a failed PII scrub fails the deletion BEFORE the soft delete (never leave the email behind silently)", async () => {
    m.updateUserById.mockResolvedValue({ data: null, error: { status: 500, message: "boom" } });
    await expect(deleteAccount(USER)).rejects.toThrow("auth scrub failed");
    expect(m.deleteUser).not.toHaveBeenCalled();
  });

  it.each([
    ["status 404", { status: 404 }],
    ["user_not_found code", { code: "user_not_found" }],
  ])("an auth user that is already gone (%s) counts as success", async (_n, error) => {
    m.updateUserById.mockResolvedValue({ data: null, error });
    m.deleteUser.mockResolvedValue({ data: null, error });
    const out = await deleteAccount(USER);
    expect(out.steps.auth).toBe("already-deleted");
  });

  it.each([
    ["a 'Bucket not found' message", { status: 400, message: "Bucket not found" }],
    ["a generic 'not found' route error", { status: 500, message: "route not found" }],
    ["a bare message with no status/code", { message: "User not found" }],
  ])("%s is NOT treated as 'already deleted' (it fails so the user retries)", async (_n, error) => {
    m.deleteUser.mockResolvedValue({ data: null, error });
    await expect(deleteAccount(USER)).rejects.toThrow("auth soft-delete failed");
  });

  it("any other auth error fails without leaking the provider message", async () => {
    m.deleteUser.mockResolvedValue({
      data: null,
      error: { status: 500, message: "db exploded for fan@example.com" },
    });
    const error = await deleteAccount(USER).catch((e) => e);
    expect(error).toBeInstanceOf(Error);
    expect(error.message).toBe("auth soft-delete failed");
    expect(error.message).not.toContain("fan@example.com");
  });

  it("rejects a non-UUID user id before touching anything", async () => {
    await expect(deleteAccount("../../x")).rejects.toThrow("userId must be a UUID");
    expect(m.executes).toEqual([]);
    expect(m.deleteUserExports).not.toHaveBeenCalled();
    expect(m.deleteUser).not.toHaveBeenCalled();
    expect(m.updateUserById).not.toHaveBeenCalled();
  });
});
