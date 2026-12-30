import { beforeEach, describe, expect, it, vi } from "vitest";

// ── Mocks (hoisted so factories can reference them) ───────────────────────────

const { mockSelectQueue, mockSelectDistinctQueue, whereCalls } = vi.hoisted(() => ({
  mockSelectQueue: [] as unknown[][],
  mockSelectDistinctQueue: [] as unknown[][],
  whereCalls: [] as unknown[],
}));

vi.mock("server-only", () => ({}));

// db.select(...) pops from mockSelectQueue; db.selectDistinct(...) pops from
// mockSelectDistinctQueue. Both return a thenable chain (lazy Drizzle API), matching the pattern
// established in fighters-directory.test.ts.
function makeChain(data: unknown[]) {
  const p = Promise.resolve(data);
  const chain: Record<string, unknown> = {
    from: vi.fn(() => chain),
    where: vi.fn((cond: unknown) => {
      whereCalls.push(cond);
      return chain;
    }),
    limit: vi.fn(() => chain),
    orderBy: vi.fn(() => chain),
    then: (res: Parameters<typeof p.then>[0], rej: Parameters<typeof p.then>[1]) =>
      p.then(res, rej),
    catch: p.catch.bind(p),
    finally: p.finally.bind(p),
  };
  return chain;
}

vi.mock("@/app/lib/db/client", () => ({
  db: {
    select: vi.fn(() => makeChain(mockSelectQueue.shift() ?? [])),
    selectDistinct: vi.fn(() => makeChain(mockSelectDistinctQueue.shift() ?? [])),
  },
}));

// Import AFTER mocks are registered
import {
  fetchDistinctActions,
  fetchDistinctActorRoles,
  fetchDistinctTargetTables,
  getAuditLogPage,
  PAGE_SIZE,
} from "./auditLog";

// ── Fixtures ──────────────────────────────────────────────────────────────────

function makeEntry(n: number, overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id: `11111111-1111-1111-1111-${String(n).padStart(12, "0")}`,
    timestamp: new Date(Date.UTC(2026, 11, 23, 12, 0, n)),
    actorId: "22222222-2222-2222-2222-222222222222",
    actorRole: "admin",
    action: "admin.cache.purge",
    targetTable: null,
    targetId: null,
    payloadJsonb: { mode: "tags" },
    requestId: null,
    ...overrides,
  };
}

const ENTRIES = Array.from({ length: PAGE_SIZE + 1 }, (_, i) => makeEntry(i + 1));

beforeEach(() => {
  mockSelectQueue.length = 0;
  mockSelectDistinctQueue.length = 0;
  whereCalls.length = 0;
});

describe("getAuditLogPage", () => {
  it("returns nextCursor null when fewer than pageSize + 1 rows", async () => {
    mockSelectQueue.push(ENTRIES.slice(0, 5));
    const result = await getAuditLogPage({});
    expect(result.entries).toHaveLength(5);
    expect(result.nextCursor).toBeNull();
  });

  it("sets nextCursor from the last row on the page when pageSize + 1 rows return", async () => {
    mockSelectQueue.push(ENTRIES); // PAGE_SIZE + 1 rows
    const result = await getAuditLogPage({});
    expect(result.entries).toHaveLength(PAGE_SIZE);
    const last = ENTRIES[PAGE_SIZE - 1];
    expect(result.nextCursor).toEqual({ timestamp: last.timestamp.toISOString(), id: last.id });
  });

  it("gives two same-timestamp rows distinct cursors via the id tiebreaker", async () => {
    const tie = new Date(Date.UTC(2026, 11, 23, 12, 0, 0));
    const rows = [
      makeEntry(1, { timestamp: tie, id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa" }),
      makeEntry(2, { timestamp: tie, id: "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb" }),
    ];
    mockSelectQueue.push(rows);
    const result = await getAuditLogPage({}, 1); // pageSize 1 so row 2 signals "has next"
    expect(result.entries).toHaveLength(1);
    expect(result.entries[0].id).toBe(rows[0].id);
    expect(result.nextCursor).toEqual({ timestamp: tie.toISOString(), id: rows[0].id });
  });

  it("respects a custom pageSize (used by the CSV export route)", async () => {
    mockSelectQueue.push(ENTRIES.slice(0, 3));
    const result = await getAuditLogPage({}, 2);
    expect(result.entries).toHaveLength(2);
    expect(result.nextCursor).not.toBeNull();
  });

  it("passes undefined to where() when no filters or cursor are given", async () => {
    mockSelectQueue.push([]);
    await getAuditLogPage({});
    expect(whereCalls).toEqual([undefined]);
  });

  it("passes a defined condition to where() when a filter is given", async () => {
    mockSelectQueue.push([]);
    await getAuditLogPage({ action: "admin.cache.purge" });
    expect(whereCalls[0]).toBeDefined();
  });

  it("ignores an invalid actorId instead of passing it to the query", async () => {
    mockSelectQueue.push([]);
    await getAuditLogPage({ actorId: "not-a-uuid" });
    expect(whereCalls).toEqual([undefined]);
  });

  it("accepts a valid UUID actorId as a real filter", async () => {
    mockSelectQueue.push([]);
    await getAuditLogPage({ actorId: "22222222-2222-2222-2222-222222222222" });
    expect(whereCalls[0]).toBeDefined();
  });

  it("ignores a cursor with an invalid id instead of passing it to the query", async () => {
    mockSelectQueue.push([]);
    await getAuditLogPage({ cursor: { timestamp: new Date().toISOString(), id: "bad" } });
    expect(whereCalls).toEqual([undefined]);
  });

  it("ignores a cursor with an unparseable timestamp instead of passing it to the query", async () => {
    mockSelectQueue.push([]);
    await getAuditLogPage({
      cursor: { timestamp: "garbage", id: "22222222-2222-2222-2222-222222222222" },
    });
    expect(whereCalls).toEqual([undefined]);
  });

  it("treats dateFrom/dateTo as an inclusive whole-day UTC range", async () => {
    mockSelectQueue.push([]);
    await getAuditLogPage({ dateFrom: "2026-12-01", dateTo: "2026-12-01" });
    expect(whereCalls[0]).toBeDefined();
  });

  it("round-trips a row with null actorId/targetId without error", async () => {
    mockSelectQueue.push([makeEntry(1, { actorId: null, targetId: null })]);
    const result = await getAuditLogPage({});
    expect(result.entries[0].actorId).toBeNull();
    expect(result.entries[0].targetId).toBeNull();
  });
});

describe("distinct-value fetchers", () => {
  it("fetchDistinctActions filters out falsy values", async () => {
    mockSelectDistinctQueue.push([
      { v: "admin.cache.purge" },
      { v: null },
      { v: "admin.ingest.rerun" },
    ]);
    await expect(fetchDistinctActions()).resolves.toEqual([
      "admin.cache.purge",
      "admin.ingest.rerun",
    ]);
  });

  it("fetchDistinctActorRoles filters out null roles", async () => {
    mockSelectDistinctQueue.push([{ v: "admin" }, { v: null }, { v: "system" }]);
    await expect(fetchDistinctActorRoles()).resolves.toEqual(["admin", "system"]);
  });

  it("fetchDistinctTargetTables filters out null tables", async () => {
    mockSelectDistinctQueue.push([{ v: "users" }, { v: null }, { v: "ingest_runs" }]);
    await expect(fetchDistinctTargetTables()).resolves.toEqual(["users", "ingest_runs"]);
  });
});
