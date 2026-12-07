// @vitest-environment node
import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => {
  const limit = vi.fn();
  const where = vi.fn(() => ({ limit, then: undefined as unknown }));
  const from = vi.fn(() => ({ where }));
  const select = vi.fn(() => ({ from }));
  return { limit, where, from, select, tx: { select }, withUserContext: vi.fn() };
});

vi.mock("server-only", () => ({}));
vi.mock("../with-user-context", () => ({ withUserContext: m.withUserContext }));

import { MAX_FOLLOWS_PER_USER, countFollows, getFollowState, targetExists } from "./follows";

const USER = "123e4567-e89b-12d3-a456-426614174000";
const TARGET = "223e4567-e89b-12d3-a456-426614174000";

beforeEach(() => {
  vi.clearAllMocks();
  m.withUserContext.mockImplementation(async (_id: string, fn: (tx: unknown) => unknown) =>
    fn(m.tx)
  );
});

describe("follows queries", () => {
  it("caps follows at 500 per user", () => {
    expect(MAX_FOLLOWS_PER_USER).toBe(500);
  });

  it("getFollowState reads inside withUserContext as the given user", async () => {
    m.limit.mockResolvedValue([{ id: "f1" }]);
    await expect(getFollowState(USER, "fighter", TARGET)).resolves.toBe(true);
    // Read-only: must opt out of the users-row upsert so rendering a star never writes.
    expect(m.withUserContext).toHaveBeenCalledWith(USER, expect.any(Function), {
      ensureUser: false,
    });
  });

  it("getFollowState scopes the read by user, target type and target id", async () => {
    m.limit.mockResolvedValue([]);
    await getFollowState(USER, "event", TARGET);
    const { sql: text, params } = new PgDialect().sqlToQuery(
      (m.where.mock.calls as unknown as unknown[][])[0]![0] as SQL
    );
    expect(text).toMatch(/"user_id" = \$1/);
    expect(text).toMatch(/"target_type" = \$2/);
    expect(text).toMatch(/"target_id" = \$3/);
    expect(params).toEqual([USER, "event", TARGET]);
  });

  it("getFollowState is false when no row matches", async () => {
    m.limit.mockResolvedValue([]);
    await expect(getFollowState(USER, "event", TARGET)).resolves.toBe(false);
  });

  it("targetExists reflects whether the target row was found", async () => {
    m.limit.mockResolvedValueOnce([{ id: TARGET }]).mockResolvedValueOnce([]);
    await expect(targetExists(m.tx as never, "fight", TARGET)).resolves.toBe(true);
    await expect(targetExists(m.tx as never, "fight", TARGET)).resolves.toBe(false);
  });

  it("countFollows returns the count, or 0 for no rows", async () => {
    m.where.mockResolvedValueOnce([{ count: 7 }] as never).mockResolvedValueOnce([] as never);
    await expect(countFollows(m.tx as never, USER)).resolves.toBe(7);
    await expect(countFollows(m.tx as never, USER)).resolves.toBe(0);
  });
});
