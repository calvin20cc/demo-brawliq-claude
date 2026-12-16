// @vitest-environment node
import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  results: [] as unknown[],
  selects: 0,
  wheres: [] as unknown[],
  txResults: [] as unknown[],
  txWheres: [] as unknown[],
  withUserContext: vi.fn(),
  getUserById: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/app/lib/db/with-user-context", () => ({ withUserContext: m.withUserContext }));
vi.mock("@/app/lib/supabase/admin", () => ({
  createAdminClient: () => ({ auth: { admin: { getUserById: m.getUserById } } }),
}));
vi.mock("@/app/lib/db/client", () => {
  const chain: Record<string, unknown> = {};
  for (const name of ["from", "innerJoin", "orderBy", "limit"]) chain[name] = () => chain;
  chain.where = (arg: unknown) => {
    m.wheres.push(arg);
    return chain;
  };
  chain.then = (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) =>
    Promise.resolve(m.results.shift() ?? []).then(res, rej);
  return {
    db: {
      select: () => {
        m.selects++;
        return chain;
      },
    },
  };
});

import {
  EXPORT_NOTES,
  EXPORT_SCHEMA_VERSION,
  buildDataExport,
  serializeDataExport,
} from "./dataExport";

const dialect = new PgDialect();
const render = (q: unknown) => dialect.sqlToQuery(q as SQL);

const USER = "123e4567-e89b-12d3-a456-426614174000";
const NOW = new Date("2026-12-15T12:00:00.000Z");

const userRow = {
  id: USER,
  email: "fan@example.com",
  displayName: "Fan",
  createdAt: new Date("2026-01-01T00:00:00Z"),
  updatedAt: new Date("2026-02-01T00:00:00Z"),
};

// withUserContext runs the real callback against a tx whose results we queue.
function arrangeTx() {
  m.withUserContext.mockImplementation(async (_id: string, fn: (tx: unknown) => unknown) => {
    const tx = {
      select: () => {
        const chain: Record<string, unknown> = {};
        for (const name of ["from", "orderBy", "limit"]) chain[name] = () => chain;
        chain.where = (arg: unknown) => {
          m.txWheres.push(arg);
          return chain;
        };
        chain.then = (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) =>
          Promise.resolve(m.txResults.shift() ?? []).then(res, rej);
        return chain;
      },
    };
    return fn(tx);
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  m.results = [];
  m.selects = 0;
  m.wheres = [];
  m.txResults = [];
  m.txWheres = [];
  arrangeTx();
  m.getUserById.mockResolvedValue({
    data: {
      user: {
        email: "fan@example.com",
        created_at: "2026-01-01T00:00:00Z",
        last_sign_in_at: "2026-12-14T09:00:00Z",
        identities: [
          { provider: "google", identity_data: { secret: "x" } },
          { provider: "google" },
        ],
        app_metadata: { token: "SECRET" },
        user_metadata: { avatar: "x" },
        phone: "+100",
      },
    },
    error: null,
  });
});

describe("buildDataExport", () => {
  it("builds the specced shape for an account with no follows (and runs no lookups)", async () => {
    m.txResults = [[userRow], []];
    m.results = [[]]; // audit_log
    const out = await buildDataExport(USER, NOW);
    expect(out).toMatchObject({
      schemaVersion: EXPORT_SCHEMA_VERSION,
      generatedAt: NOW.toISOString(),
      user: {
        id: USER,
        email: "fan@example.com",
        displayName: "Fan",
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-02-01T00:00:00.000Z",
      },
      follows: [],
      auditLog: [],
    });
    expect(out.notes).toEqual([...EXPORT_NOTES]);
    expect(m.selects).toBe(1); // only the audit_log read — inArray([]) lookups are skipped
  });

  it("reads users/follows through withUserContext (ensureUser:false) scoped to the user", async () => {
    m.txResults = [[userRow], []];
    m.results = [[]];
    await buildDataExport(USER, NOW);
    expect(m.withUserContext).toHaveBeenCalledWith(USER, expect.any(Function), {
      ensureUser: false,
    });
    for (const where of m.txWheres) expect(render(where).params).toContain(USER);
    expect(m.txWheres).toHaveLength(2);
  });

  it("scopes the audit_log read to the user as actor (never another user's entries)", async () => {
    m.txResults = [[userRow], []];
    m.results = [[]];
    await buildDataExport(USER, NOW);
    const { sql, params } = render(m.wheres.at(-1));
    expect(sql).toMatch(/"actor_id" = /);
    expect(params).toContain(USER);
  });

  it("lists follows newest-first with resolved names, and orphans with a null target", async () => {
    m.txResults = [
      [userRow],
      [
        { targetType: "fighter", targetId: "f1", createdAt: new Date("2026-03-01T00:00:00Z") },
        {
          targetType: "event",
          targetId: "gone-event",
          createdAt: new Date("2026-02-01T00:00:00Z"),
        },
        { targetType: "fight", targetId: "x1", createdAt: new Date("2026-01-15T00:00:00Z") },
      ],
    ];
    m.results = [
      [{ id: "f1", slug: "jon-jones", fullName: "Jon Jones" }], // fighters
      [], // events: the followed one is gone
      [{ id: "x1", fighterAId: "a", fighterBId: "b", eventName: "UFC 300" }], // fights
      [
        { id: "a", fullName: "Alpha" },
        { id: "b", fullName: "Bravo" },
      ], // fight fighters
      [], // audit_log
    ];
    const out = await buildDataExport(USER, NOW);
    expect(out.follows).toEqual([
      {
        type: "fighter",
        targetId: "f1",
        followedAt: "2026-03-01T00:00:00.000Z",
        target: { name: "Jon Jones", slug: "jon-jones" },
      },
      {
        type: "event",
        targetId: "gone-event",
        followedAt: "2026-02-01T00:00:00.000Z",
        target: null,
      },
      {
        type: "fight",
        targetId: "x1",
        followedAt: "2026-01-15T00:00:00.000Z",
        target: { name: "Alpha vs. Bravo (UFC 300)", slug: null },
      },
    ]);
  });

  it("includes only a whitelisted slice of the auth identity — no tokens, metadata or phone", async () => {
    m.txResults = [[userRow], []];
    m.results = [[]];
    const out = await buildDataExport(USER, NOW);
    expect(out.authIdentity).toEqual({
      email: "fan@example.com",
      providers: ["google"],
      createdAt: "2026-01-01T00:00:00.000Z",
      lastSignInAt: "2026-12-14T09:00:00.000Z",
    });
    const text = serializeDataExport(out);
    expect(text).not.toMatch(/SECRET|identity_data|app_metadata|user_metadata|phone|\+100/);
  });

  it("whitelists fields: extra columns on rows never reach the file", async () => {
    m.txResults = [
      [{ ...userRow, passwordHash: "HASH", internalFlag: true }],
      [{ targetType: "fighter", targetId: "f1", createdAt: NOW, userId: "u", id: "row" }],
    ];
    m.results = [
      [{ id: "f1", slug: "s", fullName: "N", leagueSlug: "ufc", apiToken: "T" }],
      [
        {
          timestamp: NOW,
          action: "account.data_export.requested",
          targetTable: "users",
          requestId: "r1",
          payloadJsonb: { status: "ready", bytes: 10 },
          actorRole: "user",
          secret: "S",
        },
      ],
    ];
    const text = serializeDataExport(await buildDataExport(USER, NOW));
    expect(text).not.toMatch(/HASH|internalFlag|apiToken|"secret"|actorRole|"userId"|"id": "row"/);
  });

  it("includes the user's own audit entries", async () => {
    m.txResults = [[userRow], []];
    m.results = [
      [
        {
          timestamp: new Date("2026-12-01T00:00:00Z"),
          action: "account.data_export.requested",
          targetTable: "users",
          requestId: "r1",
          payloadJsonb: { status: "ready", bytes: 10 },
        },
      ],
    ];
    const out = await buildDataExport(USER, NOW);
    expect(out.auditLog).toEqual([
      {
        timestamp: "2026-12-01T00:00:00.000Z",
        action: "account.data_export.requested",
        targetTable: "users",
        requestId: "r1",
        payload: { status: "ready", bytes: 10 },
      },
    ]);
  });

  it("returns a null identity when the auth user is gone", async () => {
    m.getUserById.mockResolvedValueOnce({ data: { user: null }, error: null });
    m.txResults = [[userRow], []];
    m.results = [[]];
    expect((await buildDataExport(USER, NOW)).authIdentity).toBeNull();
  });

  it("degrades to a null identity plus a note (never blocks the export) when the Auth admin API fails", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    m.getUserById.mockResolvedValueOnce({ data: null, error: { message: "boom" } });
    m.txResults = [[userRow], []];
    m.results = [[]];
    const out = await buildDataExport(USER, NOW);
    expect(out.authIdentity).toBeNull();
    expect(out.notes.some((n) => /sign-in identity .* could not be read/.test(n))).toBe(true);
    expect(out.user.email).toBe("fan@example.com"); // the rest of the export is intact
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });

  it("notes when the audit log was truncated to the most recent 500 entries", async () => {
    m.txResults = [[userRow], []];
    const row = (i: number) => ({
      timestamp: new Date(2026, 0, 1, 0, 0, i),
      action: "account.data_export.requested",
      targetTable: "users",
      requestId: null,
      payloadJsonb: null,
    });
    m.results = [Array.from({ length: 501 }, (_, i) => row(i))];
    const out = await buildDataExport(USER, NOW);
    expect(out.auditLog).toHaveLength(500);
    expect(out.notes.some((n) => /most recent 500 audit entries/.test(n))).toBe(true);
  });

  it("adds no truncation note when the audit log fits", async () => {
    m.txResults = [[userRow], []];
    m.results = [[]];
    const out = await buildDataExport(USER, NOW);
    expect(out.notes.some((n) => /audit entries/.test(n))).toBe(false);
  });

  it("throws when there is no users row", async () => {
    m.txResults = [[], []];
    await expect(buildDataExport(USER, NOW)).rejects.toThrow("no users row");
  });

  it("serialises to pretty JSON that round-trips", async () => {
    m.txResults = [[userRow], []];
    m.results = [[]];
    const out = await buildDataExport(USER, NOW);
    const text = serializeDataExport(out);
    expect(text).toContain("\n  ");
    expect(JSON.parse(text)).toEqual(out);
  });
});
