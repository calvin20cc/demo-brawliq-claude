// @vitest-environment node
import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => {
  const revalidatePath = vi.fn();
  const returning = vi.fn();
  const onConflictDoNothing = vi.fn(() => ({ returning }));
  const values = vi.fn(() => ({ onConflictDoNothing }));
  const insert = vi.fn(() => ({ values }));
  const deleteWhere = vi.fn();
  const del = vi.fn(() => ({ where: deleteWhere }));
  const execute = vi.fn();
  const tx = { insert, delete: del, execute };
  return {
    revalidatePath,
    getCurrentUserId: vi.fn(),
    withUserContext: vi.fn(),
    hasFollow: vi.fn(),
    targetExists: vi.fn(),
    countFollows: vi.fn(),
    execute,
    onConflictDoNothing,
    returning,
    values,
    insert,
    del,
    deleteWhere,
    tx,
  };
});

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: m.revalidatePath }));
vi.mock("@/app/lib/auth/user", () => ({ getCurrentUserId: m.getCurrentUserId }));
vi.mock("@/app/lib/db/with-user-context", () => ({ withUserContext: m.withUserContext }));
vi.mock("@/app/lib/db/queries/follows", () => ({
  hasFollow: m.hasFollow,
  targetExists: m.targetExists,
  countFollows: m.countFollows,
}));

import { followTarget, unfollowTarget } from "./follows";

const USER = "123e4567-e89b-12d3-a456-426614174000";
const TARGET = "223e4567-e89b-12d3-a456-426614174000";
const input = { targetType: "fighter", targetId: TARGET };

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  m.getCurrentUserId.mockResolvedValue(USER);
  m.withUserContext.mockImplementation(async (_id: string, fn: (tx: unknown) => unknown) =>
    fn(m.tx)
  );
  m.hasFollow.mockResolvedValue(false);
  m.execute.mockResolvedValue([]);
  m.targetExists.mockResolvedValue(true);
  m.countFollows.mockResolvedValue(0);
  m.returning.mockResolvedValue([{ id: "new-follow" }]);
  m.deleteWhere.mockResolvedValue(undefined);
});

describe.each([
  ["followTarget", followTarget],
  ["unfollowTarget", unfollowTarget],
])("%s input + auth guards", (_name, action) => {
  it("returns unauthenticated without touching the DB when signed out", async () => {
    m.getCurrentUserId.mockResolvedValue(null);
    await expect(action(input)).resolves.toEqual({ ok: false, error: "unauthenticated" });
    expect(m.withUserContext).not.toHaveBeenCalled();
  });

  it.each([
    [{ targetType: "fighter", targetId: "not-a-uuid" }],
    [{ targetType: "admin", targetId: TARGET }],
    [{ targetType: "fighter" }],
    [null],
  ])("rejects invalid input %j before reading the session", async (bad) => {
    await expect(action(bad as never)).resolves.toEqual({ ok: false, error: "invalid" });
    expect(m.getCurrentUserId).not.toHaveBeenCalled();
    expect(m.withUserContext).not.toHaveBeenCalled();
  });

  it("ignores any client-supplied user id (the session user is used)", async () => {
    await action({ ...input, userId: "someone-else" } as never);
    expect(m.withUserContext).toHaveBeenCalledWith(USER, expect.any(Function));
  });
});

describe("followTarget", () => {
  it("flags firstFollow only for a real insert by a user with no prior follows", async () => {
    await expect(followTarget(input)).resolves.toEqual({ ok: true, firstFollow: true });

    m.countFollows.mockResolvedValue(1); // already follows something else
    await expect(followTarget(input)).resolves.toEqual({ ok: true });

    m.countFollows.mockResolvedValue(0);
    m.returning.mockResolvedValue([]); // conflict → nothing inserted (race / duplicate)
    await expect(followTarget(input)).resolves.toEqual({ ok: true });
  });

  it("documented overcount: a user back at zero follows (unfollowed everything) is flagged again", async () => {
    m.countFollows.mockResolvedValue(0);
    await expect(followTarget(input)).resolves.toEqual({ ok: true, firstFollow: true });
    await expect(followTarget(input)).resolves.toEqual({ ok: true, firstFollow: true });
  });

  it("an already-followed target never reports firstFollow", async () => {
    m.hasFollow.mockResolvedValue(true);
    await expect(followTarget(input)).resolves.toEqual({ ok: true });
  });

  it("inserts the follow for the session user, idempotently", async () => {
    await expect(followTarget(input)).resolves.toEqual({ ok: true, firstFollow: true });
    expect(m.values).toHaveBeenCalledWith({
      userId: USER,
      targetType: "fighter",
      targetId: TARGET,
    });
    expect(m.onConflictDoNothing).toHaveBeenCalledTimes(1);
  });

  it("returns not-found (and writes nothing) when the target does not exist", async () => {
    m.targetExists.mockResolvedValue(false);
    await expect(followTarget(input)).resolves.toEqual({ ok: false, error: "not-found" });
    expect(m.insert).not.toHaveBeenCalled();
  });

  it("returns limit (and writes nothing) at the per-user cap", async () => {
    m.countFollows.mockResolvedValue(500);
    await expect(followTarget(input)).resolves.toEqual({ ok: false, error: "limit" });
    expect(m.insert).not.toHaveBeenCalled();
  });

  it("an already-followed target is an idempotent success even at the cap (no existence/cap checks, no insert)", async () => {
    m.hasFollow.mockResolvedValue(true);
    m.countFollows.mockResolvedValue(500);
    m.targetExists.mockResolvedValue(false);
    await expect(followTarget(input)).resolves.toEqual({ ok: true });
    expect(m.insert).not.toHaveBeenCalled();
    expect(m.targetExists).not.toHaveBeenCalled();
    expect(m.countFollows).not.toHaveBeenCalled();
  });

  it("takes a per-user advisory lock BEFORE checking/counting (closes the cap race)", async () => {
    const order: string[] = [];
    m.execute.mockImplementation(async (q: SQL) => {
      order.push("lock:" + new PgDialect().sqlToQuery(q).sql);
    });
    m.hasFollow.mockImplementation(async () => {
      order.push("hasFollow");
      return false;
    });
    m.countFollows.mockImplementation(async () => {
      order.push("count");
      return 0;
    });
    await followTarget(input);
    expect(order[0]).toMatch(/^lock:select pg_advisory_xact_lock\(hashtextextended\(\$1, 0\)\)$/);
    expect(order.slice(1)).toEqual(["hasFollow", "count"]);
    const { params } = new PgDialect().sqlToQuery(m.execute.mock.calls[0]![0] as SQL);
    expect(params).toEqual([USER]);
  });

  it("does not take the lock for an unfollow", async () => {
    await unfollowTarget(input);
    expect(m.execute).not.toHaveBeenCalled();
  });

  it("still allows a follow just under the cap", async () => {
    m.countFollows.mockResolvedValue(499);
    await expect(followTarget(input)).resolves.toEqual({ ok: true });
  });

  it("maps a foreign-key violation (deleted/banned user) to unauthenticated", async () => {
    m.returning.mockRejectedValue(
      Object.assign(new Error("fk"), {
        code: "23503",
        constraint_name: "follows_user_id_users_id_fk",
      })
    );
    await expect(followTarget(input)).resolves.toEqual({ ok: false, error: "unauthenticated" });
  });

  it("does NOT call an unrelated foreign-key violation 'unauthenticated'", async () => {
    m.returning.mockRejectedValue(
      Object.assign(new Error("fk"), { code: "23503", constraint_name: "some_other_fk" })
    );
    await expect(followTarget(input)).resolves.toEqual({ ok: false, error: "failed" });
  });

  it("recognises an FK violation wrapped as an error cause", async () => {
    const wrapped = Object.assign(new Error("Failed query"), {
      cause: Object.assign(new Error("fk"), {
        code: "23503",
        constraint_name: "follows_user_id_users_id_fk",
      }),
    });
    m.returning.mockRejectedValue(wrapped);
    await expect(followTarget(input)).resolves.toEqual({ ok: false, error: "unauthenticated" });
  });

  it("never throws: unexpected errors become failed and are logged", async () => {
    m.returning.mockRejectedValue(new Error("boom"));
    await expect(followTarget(input)).resolves.toEqual({ ok: false, error: "failed" });
    expect(console.error).toHaveBeenCalled();
  });
});

describe("unfollowTarget", () => {
  it("deletes the follow and returns ok", async () => {
    await expect(unfollowTarget(input)).resolves.toEqual({ ok: true });
    expect(m.del).toHaveBeenCalledTimes(1);
    expect(m.deleteWhere).toHaveBeenCalledTimes(1);
    expect(m.insert).not.toHaveBeenCalled();
    // The delete is scoped to the SESSION user + exactly this target (never just the target).
    const { sql: text, params } = new PgDialect().sqlToQuery(
      m.deleteWhere.mock.calls[0]![0] as SQL
    );
    expect(text).toMatch(/"user_id" = \$1/);
    expect(text).toMatch(/"target_type" = \$2/);
    expect(text).toMatch(/"target_id" = \$3/);
    expect(params).toEqual([USER, "fighter", TARGET]);
  });

  it("is a no-op success when nothing was followed (no existence/cap checks)", async () => {
    await expect(unfollowTarget(input)).resolves.toEqual({ ok: true });
    expect(m.targetExists).not.toHaveBeenCalled();
    expect(m.countFollows).not.toHaveBeenCalled();
  });

  it("never throws: unexpected errors become failed", async () => {
    m.deleteWhere.mockRejectedValue(new Error("boom"));
    await expect(unfollowTarget(input)).resolves.toEqual({ ok: false, error: "failed" });
  });
});

describe("revalidating /home", () => {
  it.each([
    ["followTarget", followTarget],
    ["unfollowTarget", unfollowTarget],
  ])("%s revalidates /home after a successful write", async (_n, action) => {
    await action(input);
    expect(m.revalidatePath).toHaveBeenCalledTimes(1);
    expect(m.revalidatePath).toHaveBeenCalledWith("/home");
  });

  it("an idempotent re-follow (already followed) still revalidates", async () => {
    m.hasFollow.mockResolvedValue(true);
    await followTarget(input);
    expect(m.revalidatePath).toHaveBeenCalledWith("/home");
  });

  it.each([
    ["invalid input", async () => followTarget({ targetType: "x", targetId: "y" })],
    [
      "signed out",
      async () => {
        m.getCurrentUserId.mockResolvedValue(null);
        return followTarget(input);
      },
    ],
    [
      "target not found",
      async () => {
        m.targetExists.mockResolvedValue(false);
        return followTarget(input);
      },
    ],
    [
      "at the cap",
      async () => {
        m.countFollows.mockResolvedValue(500);
        return followTarget(input);
      },
    ],
    [
      "a thrown error",
      async () => {
        m.returning.mockRejectedValue(new Error("boom"));
        return followTarget(input);
      },
    ],
  ])("does NOT revalidate on failure: %s", async (_n, act) => {
    const result = await act();
    expect(result.ok).toBe(false);
    expect(m.revalidatePath).not.toHaveBeenCalled();
  });

  it("a revalidatePath failure does not turn a committed write into an error", async () => {
    m.revalidatePath.mockImplementation(() => {
      throw new Error("no request context");
    });
    await expect(followTarget(input)).resolves.toEqual({ ok: true, firstFollow: true });
    expect(console.error).toHaveBeenCalled();
  });
});
