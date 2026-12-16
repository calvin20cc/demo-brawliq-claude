// @vitest-environment node
import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  withUserContext: vi.fn(),
  ensureUserRow: vi.fn(),
  buildTx: undefined as undefined | (() => ReturnType<typeof Object>),
  executes: [] as unknown[],
  selectResults: [] as unknown[],
  selectWheres: [] as unknown[],
  inserted: [] as unknown[],
  updates: [] as Array<{ set: unknown; where: unknown }>,
  insertReturning: [] as unknown[],
  updateReturning: [] as unknown[],
  auditInsert: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/app/lib/db/with-user-context", () => ({
  withUserContext: m.withUserContext,
  ensureUserRow: m.ensureUserRow,
}));
vi.mock("@/app/lib/db/client", () => ({
  // Writes run as the server through the plain `db` (claim = a transaction, mark* = updates).
  db: {
    insert: () => ({ values: m.auditInsert }),
    transaction: (fn: (tx: unknown) => unknown) => fn(m.buildTx!()),
    update: (table: unknown) => (m.buildTx!() as { update: (t: unknown) => unknown }).update(table),
  },
}));

import {
  AUDIT_ACTION_EXPORT_REQUESTED,
  claimExportRequest,
  getLatestExportRequest,
  isPreparing,
  markExportFailed,
  markExportReady,
  nextAllowedAt,
  recordExportAudit,
  type LatestExportRequest,
} from "./exportRequests";

const dialect = new PgDialect();
const render = (q: unknown) => dialect.sqlToQuery(q as SQL);

const USER = "123e4567-e89b-12d3-a456-426614174000";
const HOUR = 60 * 60 * 1000;
const CREATED = new Date("2026-12-15T10:00:00.000Z");

function buildTx() {
  return {
    execute: (q: unknown) => {
      m.executes.push(q);
      return Promise.resolve();
    },
    select: () => {
      const chain: Record<string, unknown> = {};
      for (const name of ["from", "orderBy", "limit"]) chain[name] = () => chain;
      chain.where = (arg: unknown) => {
        m.selectWheres.push(arg);
        return chain;
      };
      chain.then = (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) =>
        Promise.resolve(m.selectResults.shift() ?? []).then(res, rej);
      return chain;
    },
    insert: () => ({
      values: (v: unknown) => {
        m.inserted.push(v);
        return { returning: () => Promise.resolve(m.insertReturning) };
      },
    }),
    update: () => ({
      set: (set: unknown) => ({
        where: (where: unknown) => {
          m.updates.push({ set, where });
          return { returning: () => Promise.resolve(m.updateReturning) };
        },
      }),
    }),
  };
}

m.buildTx = buildTx as never;

beforeEach(() => {
  vi.clearAllMocks();
  m.executes = [];
  m.selectResults = [];
  m.selectWheres = [];
  m.inserted = [];
  m.updates = [];
  m.insertReturning = [{ id: "req-1", createdAt: CREATED }];
  m.updateReturning = [{ id: "req-1" }];
  m.withUserContext.mockImplementation(async (_id: string, fn: (tx: unknown) => unknown) =>
    fn(buildTx())
  );
  m.auditInsert.mockResolvedValue(undefined);
});

describe("claimExportRequest", () => {
  it("takes a per-user advisory lock first, then checks the 24h window for ready / fresh-pending requests", async () => {
    m.selectResults = [[{ deletedAt: null }], []];
    await claimExportRequest(USER);
    const lock = render(m.executes[0]);
    expect(lock.sql).toMatch(/pg_advisory_xact_lock\(hashtextextended\(/);
    expect(lock.params).toContain(`data_export:${USER}`);

    // selectWheres[0] is the deleted-account check; [1] is the 24h window.
    const { sql, params } = render(m.selectWheres[1]);
    expect(sql).toMatch(/"user_id" = /);
    expect(sql).not.toMatch(/"status" <> /); // failed rows never count
    expect(sql).toMatch(/"created_at" > now\(\) - make_interval\(hours => /);
    // ready rows count; pending rows count only while FRESH (stale pending = a crashed request)
    expect(sql).toMatch(/make_interval\(mins => /);
    expect(params).toEqual(expect.arrayContaining([USER, "ready", "pending", 24, 10]));
  });

  it("REFUSES a deleted account (tombstone): no window check, no insert", async () => {
    m.selectResults = [[{ deletedAt: new Date("2026-12-01T00:00:00Z") }]];
    await expect(claimExportRequest(USER)).resolves.toEqual({ claimed: false, deleted: true });
    expect(m.selectWheres).toHaveLength(1);
    expect(render(m.selectWheres[0]).params).toContain(USER);
    expect(m.inserted).toEqual([]);
  });

  it("claims a new pending request when nothing recent exists", async () => {
    m.selectResults = [[{ deletedAt: null }], []];
    await expect(claimExportRequest(USER)).resolves.toEqual({
      claimed: true,
      requestId: "req-1",
      createdAt: CREATED,
    });
    expect(m.inserted).toEqual([{ userId: USER, status: "pending" }]);
  });

  it("refuses (and inserts nothing) when a non-failed request exists inside 24h, reporting when to retry", async () => {
    const created = new Date("2026-12-15T10:00:00.000Z");
    m.selectResults = [[{ deletedAt: null }], [{ createdAt: created }]];
    const result = await claimExportRequest(USER);
    expect(result).toEqual({
      claimed: false,
      nextAllowedAt: new Date(created.getTime() + 24 * HOUR),
    });
    expect(m.inserted).toEqual([]);
  });

  it("runs as the SERVER (plain db transaction), self-healing the users row first — not under the user's role", async () => {
    m.selectResults = [[{ deletedAt: null }], []];
    let executesWhenEnsured = -1;
    m.ensureUserRow.mockImplementation(async () => {
      executesWhenEnsured = m.executes.length;
    });
    await claimExportRequest(USER);
    expect(m.ensureUserRow).toHaveBeenCalledWith(expect.anything(), USER);
    expect(executesWhenEnsured).toBe(0); // before the advisory lock statement
    expect(m.executes).toHaveLength(1); // …which ran afterwards
    expect(m.withUserContext).not.toHaveBeenCalled();
  });

  it("rejects a non-UUID user id before touching the database", async () => {
    await expect(claimExportRequest("not-a-uuid")).rejects.toThrow("userId must be a UUID");
    expect(m.executes).toEqual([]);
  });
});

describe("markExportReady / markExportFailed", () => {
  it("marks ready with the path, size and expiry, scoped to the request AND the user", async () => {
    const expiresAt = new Date("2026-12-16T10:00:00Z");
    await markExportReady(USER, "req-1", {
      storagePath: `${USER}/req-1.json`,
      bytes: 42,
      expiresAt,
    });
    expect(m.updates[0].set).toEqual({
      status: "ready",
      storagePath: `${USER}/req-1.json`,
      bytes: 42,
      expiresAt,
      error: null,
    });
    const { params } = render(m.updates[0].where);
    expect(params).toEqual(expect.arrayContaining(["req-1", USER]));
  });

  it("throws when the update matches no row (the request vanished) instead of looking like success", async () => {
    m.updateReturning = [];
    await expect(
      markExportReady(USER, "req-1", { storagePath: "p", bytes: 1, expiresAt: new Date() })
    ).rejects.toThrow("not found when marking it ready");
    await expect(markExportFailed(USER, "req-1", "x")).rejects.toThrow(
      "not found when marking it failed"
    );
  });

  it("rejects a non-UUID user id before touching the database", async () => {
    await expect(markExportFailed("nope", "req-1", "x")).rejects.toThrow("userId must be a UUID");
    expect(m.updates).toEqual([]);
  });

  it("marks failed with a truncated, non-PII reason", async () => {
    await markExportFailed(USER, "req-1", "x".repeat(500));
    const set = m.updates[0].set as { status: string; error: string };
    expect(set.status).toBe("failed");
    expect(set.error).toHaveLength(200);
    expect(render(m.updates[0].where).params).toEqual(expect.arrayContaining(["req-1", USER]));
  });
});

describe("getLatestExportRequest", () => {
  it("returns the newest row for the user (ensureUser:false) or null", async () => {
    m.selectResults = [[]];
    await expect(getLatestExportRequest(USER)).resolves.toBeNull();
    expect(m.withUserContext).toHaveBeenCalledWith(USER, expect.any(Function), {
      ensureUser: false,
    });
    expect(render(m.selectWheres[0]).params).toContain(USER);

    const row = {
      id: "r",
      status: "ready",
      storagePath: "p",
      expiresAt: null,
      createdAt: new Date(),
    };
    m.selectResults = [[row]];
    await expect(getLatestExportRequest(USER)).resolves.toEqual(row);
  });
});

describe("nextAllowedAt", () => {
  const now = new Date("2026-12-15T12:00:00Z");
  const row = (over: Partial<LatestExportRequest>): LatestExportRequest => ({
    id: "r",
    status: "ready",
    storagePath: "p",
    expiresAt: null,
    createdAt: new Date("2026-12-15T06:00:00Z"),
    ...over,
  });

  it("is null when never requested", () => {
    expect(nextAllowedAt(null, now)).toBeNull();
  });
  it("is 24h after the last non-failed request while inside the window", () => {
    expect(nextAllowedAt(row({}), now)).toEqual(new Date("2026-12-16T06:00:00Z"));
    // A FRESH pending request (5 min old) holds the window; a stale one (crashed) does not.
    expect(
      nextAllowedAt(row({ status: "pending", createdAt: new Date("2026-12-15T11:55:00Z") }), now)
    ).toEqual(new Date("2026-12-16T11:55:00Z"));
  });
  it("ignores a STALE pending request (it never finished)", () => {
    expect(nextAllowedAt(row({ status: "pending" }), now)).toBeNull(); // 6h old
    expect(
      nextAllowedAt(row({ status: "pending", createdAt: new Date("2026-12-15T11:49:00Z") }), now)
    ).toBeNull(); // 11 min old
  });
  it("is null once 24h have passed", () => {
    expect(nextAllowedAt(row({ createdAt: new Date("2026-12-14T11:59:00Z") }), now)).toBeNull();
  });
  it("is null after a failed request (it doesn't consume the allowance)", () => {
    expect(nextAllowedAt(row({ status: "failed" }), now)).toBeNull();
  });
});

describe("isPreparing", () => {
  const now = new Date("2026-12-15T12:00:00Z");
  const row = (status: LatestExportRequest["status"], createdAt: string): LatestExportRequest => ({
    id: "r",
    status,
    storagePath: null,
    expiresAt: null,
    createdAt: new Date(createdAt),
  });
  it("is true only for a pending request younger than 10 minutes", () => {
    expect(isPreparing(row("pending", "2026-12-15T11:55:00Z"), now)).toBe(true);
    expect(isPreparing(row("pending", "2026-12-15T11:49:00Z"), now)).toBe(false);
    expect(isPreparing(row("ready", "2026-12-15T11:55:00Z"), now)).toBe(false);
    expect(isPreparing(row("failed", "2026-12-15T11:55:00Z"), now)).toBe(false);
    expect(isPreparing(null, now)).toBe(false);
  });
});

describe("recordExportAudit", () => {
  it("writes the specced audit row (no PII, no URL)", async () => {
    await recordExportAudit(USER, "req-1", { status: "ready", bytes: 42 });
    expect(m.auditInsert).toHaveBeenCalledWith({
      actorId: USER,
      actorRole: "user",
      action: AUDIT_ACTION_EXPORT_REQUESTED,
      targetTable: "users",
      targetId: USER,
      requestId: "req-1",
      payloadJsonb: { status: "ready", bytes: 42 },
    });
    expect(AUDIT_ACTION_EXPORT_REQUESTED).toBe("account.data_export.requested");
  });

  it("swallows a failed audit write and logs only a sanitised message (no raw error object)", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    m.auditInsert.mockRejectedValue(
      new Error("audit down https://x.supabase.co/sign?token=SECRET for fan@example.com")
    );
    await expect(recordExportAudit(USER, "req-1", { status: "ready" })).resolves.toBeUndefined();
    expect(spy).toHaveBeenCalledTimes(1);
    const logged = spy.mock.calls[0][1];
    expect(typeof logged).toBe("string"); // a sanitised message, not the raw Error + cause chain
    expect(logged).not.toMatch(/SECRET|fan@example/);
    spy.mockRestore();
  });
});
