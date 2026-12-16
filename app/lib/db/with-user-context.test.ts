// @vitest-environment node
import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockExecute, mockTransaction } = vi.hoisted(() => {
  const mockExecute = vi.fn();
  const mockTransaction = vi.fn(async (cb: (tx: { execute: typeof mockExecute }) => unknown) =>
    cb({ execute: mockExecute })
  );
  return { mockExecute, mockTransaction };
});

vi.mock("server-only", () => ({}));
vi.mock("./client", () => ({ db: { transaction: mockTransaction } }));

import { ensureUserRow, withUserContext } from "./with-user-context";

const USER_ID = "123e4567-e89b-12d3-a456-426614174000";
const dialect = new PgDialect();
const render = (q: SQL) => dialect.sqlToQuery(q);

beforeEach(() => {
  vi.clearAllMocks();
  mockExecute.mockResolvedValue([]);
});

describe("ensureUserRow", () => {
  it("never heals a SOFT-DELETED auth user (it would resurrect a deleted account as a live row)", async () => {
    await ensureUserRow({ execute: mockExecute } as never, USER_ID);
    const { sql: text, params } = render(mockExecute.mock.calls[0][0]);
    expect(text).toMatch(/from auth\.users\s+where id = .*::uuid\s+and deleted_at is null/);
    expect(params).toContain(USER_ID);
  });
});

describe("withUserContext", () => {
  it("runs everything inside one transaction", async () => {
    await withUserContext(USER_ID, async () => "ok");
    expect(mockTransaction).toHaveBeenCalledTimes(1);
  });

  it("ensures the users row (as postgres), sets the JWT claims transaction-locally, then switches to the authenticated role — before fn runs", async () => {
    const order: string[] = [];
    mockExecute.mockImplementation(async (q: SQL) => {
      order.push(render(q).sql);
      return [];
    });
    await withUserContext(USER_ID, async () => {
      order.push("fn");
    });

    expect(order).toHaveLength(4);
    expect(order[0]).toMatch(/insert into public\.users/);
    expect(order[0]).toMatch(/from auth\.users/);
    expect(order[0]).toMatch(/on conflict \(id\) do nothing/);
    expect(order[1]).toContain("set_config('request.jwt.claims'");
    expect(order[1]).toMatch(/, true\)$/); // is_local = true → transaction-scoped
    expect(order[2]).toBe("set local role authenticated");
    expect(order[3]).toBe("fn");
  });

  it("ensureUser: false skips the users-row upsert (read-only callers) but still switches role", async () => {
    const order: string[] = [];
    mockExecute.mockImplementation(async (q: SQL) => {
      order.push(render(q).sql);
      return [];
    });
    await withUserContext(USER_ID, async () => undefined, { ensureUser: false });
    expect(order).toHaveLength(2);
    expect(order[0]).toContain("set_config('request.jwt.claims'");
    expect(order[1]).toBe("set local role authenticated");
    expect(order.join(" ")).not.toMatch(/insert into public.users/);
  });

  it("binds the user id in the ensure-user statement (not inlined SQL)", async () => {
    await withUserContext(USER_ID, async () => undefined);
    const { sql: text, params } = render(mockExecute.mock.calls[0]![0] as SQL);
    expect(params).toContain(USER_ID);
    expect(text).not.toContain(USER_ID);
  });

  it("passes the verified user id as the `sub` claim (as a bound parameter, not inlined SQL)", async () => {
    await withUserContext(USER_ID, async () => undefined);
    const { params } = render(mockExecute.mock.calls[1]![0] as SQL);
    expect(JSON.parse(params[0] as string)).toEqual({ sub: USER_ID, role: "authenticated" });
  });

  it("hands the transaction to fn and returns its result", async () => {
    const result = await withUserContext(USER_ID, async (tx) => {
      expect(tx.execute).toBe(mockExecute);
      return { ok: true };
    });
    expect(result).toEqual({ ok: true });
  });

  it("rethrows errors from fn (so the transaction rolls back)", async () => {
    await expect(
      withUserContext(USER_ID, async () => {
        throw new Error("boom");
      })
    ).rejects.toThrow("boom");
  });

  it("does not run fn if setting the context fails", async () => {
    mockExecute.mockRejectedValueOnce(new Error("permission denied"));
    const fn = vi.fn();
    await expect(withUserContext(USER_ID, fn)).rejects.toThrow("permission denied");
    expect(fn).not.toHaveBeenCalled();
  });

  it.each(["", "not-a-uuid", "1; drop table users", "123e4567-e89b-12d3-a456-42661417400"])(
    "rejects a non-UUID user id %j without touching the database",
    async (bad) => {
      await expect(withUserContext(bad, async () => 1)).rejects.toThrow(/UUID/);
      expect(mockTransaction).not.toHaveBeenCalled();
    }
  );
});
