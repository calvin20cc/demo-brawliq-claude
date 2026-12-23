// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ execute: vi.fn() }));

vi.mock("server-only", () => ({}));
vi.mock("@/app/lib/db/client", () => ({ db: { execute: m.execute } }));

import { isCurrentlyAdmin } from "./adminRole";

const ID = "123e4567-e89b-12d3-a456-426614174000";

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("isCurrentlyAdmin", () => {
  it("is true when the row says admin", async () => {
    m.execute.mockResolvedValue([{ is_admin: true }]);
    await expect(isCurrentlyAdmin(ID)).resolves.toBe(true);
  });

  it.each([[[{ is_admin: false }]], [[{ is_admin: null }]], [[]]])(
    "is false for %j (non-admin, no role, or missing/soft-deleted user)",
    async (rows) => {
      m.execute.mockResolvedValue(rows);
      await expect(isCurrentlyAdmin(ID)).resolves.toBe(false);
    }
  );

  it("does not query for a non-uuid id", async () => {
    await expect(isCurrentlyAdmin("1; drop table users")).resolves.toBe(false);
    expect(m.execute).not.toHaveBeenCalled();
  });

  it("filters soft-deleted users and is parameterised", async () => {
    m.execute.mockResolvedValue([{ is_admin: true }]);
    await isCurrentlyAdmin(ID);
    const chunks = (m.execute.mock.calls[0]![0] as { queryChunks: unknown[] }).queryChunks;
    // SQL text lives in {value: string[]} chunks; a bound parameter is a bare (non-SQL) chunk.
    const sqlText = chunks
      .filter((c): c is { value: string[] } => typeof c === "object" && c !== null && "value" in c)
      .map((c) => c.value.join(""))
      .join("");
    expect(sqlText).toContain("deleted_at is null");
    expect(sqlText).toContain("banned_until is null or banned_until < now()");
    expect(sqlText).toContain("raw_app_meta_data");
    expect(sqlText).not.toContain(ID); // the id is a bound parameter, never inlined into the SQL
    expect(chunks).toContain(ID);
  });

  it("fails closed (and logs without ids) when the query throws", async () => {
    m.execute.mockRejectedValue(new Error(`connection refused for ${ID}`));
    await expect(isCurrentlyAdmin(ID)).resolves.toBe(false);
    expect(JSON.stringify((console.error as ReturnType<typeof vi.fn>).mock.calls)).not.toContain(
      ID
    );
  });
});
