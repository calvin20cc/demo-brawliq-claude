// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ rows: [] as Array<{ timestamp: Date }> }));

vi.mock("server-only", () => ({}));
vi.mock("@/app/lib/db/client", () => ({
  db: {
    select: () => ({
      from: () => ({
        where: () => ({
          orderBy: () => ({
            limit: () => Promise.resolve(m.rows),
          }),
        }),
      }),
    }),
  },
}));

import { RERUN_COOLDOWN_MINUTES, wasRecentlyDispatched } from "./rerun";

const NOW = new Date("2026-12-23T12:00:00.000Z");

beforeEach(() => {
  m.rows = [];
});

describe("wasRecentlyDispatched", () => {
  it("is false when nothing was ever dispatched for this source", async () => {
    await expect(wasRecentlyDispatched("ufcstats", NOW)).resolves.toBe(false);
  });

  it("is true just inside the cooldown window, false just outside it", async () => {
    const edge = RERUN_COOLDOWN_MINUTES * 60_000;
    m.rows = [{ timestamp: new Date(NOW.getTime() - (edge - 1)) }];
    await expect(wasRecentlyDispatched("ufcstats", NOW)).resolves.toBe(true);

    m.rows = [{ timestamp: new Date(NOW.getTime() - edge) }];
    await expect(wasRecentlyDispatched("ufcstats", NOW)).resolves.toBe(false);
  });
});
