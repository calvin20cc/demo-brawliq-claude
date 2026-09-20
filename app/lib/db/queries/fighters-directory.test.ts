import { beforeEach, describe, expect, it, vi } from "vitest";

// ── Mocks (hoisted so factories can reference them) ───────────────────────────

const { mockSelectQueue, mockSelectDistinctQueue } = vi.hoisted(() => ({
  mockSelectQueue: [] as unknown[][],
  mockSelectDistinctQueue: [] as unknown[][],
}));

vi.mock("server-only", () => ({}));

vi.mock("next/cache", () => ({
  cacheTag: vi.fn(),
  cacheLife: vi.fn(),
  revalidateTag: vi.fn(),
  revalidatePath: vi.fn(),
}));

// db.select() pops from mockSelectQueue; db.selectDistinct() pops from mockSelectDistinctQueue.
// Both return a thenable chain (lazy Drizzle API).
function makeChain(data: unknown[]) {
  const p = Promise.resolve(data);
  const chain: Record<string, unknown> = {
    from: vi.fn(() => chain),
    where: vi.fn(() => chain),
    limit: vi.fn(() => chain),
    orderBy: vi.fn(() => chain),
    innerJoin: vi.fn(() => chain),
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
import { getFighterDirectoryPage, PAGE_SIZE } from "./fighters-directory";

// ── Fixtures ──────────────────────────────────────────────────────────────────

const LEAGUE = {
  id: "league-1",
  slug: "ufc",
  name: "UFC",
  createdAt: new Date(),
  updatedAt: new Date(),
};

function makeFighter(n: number) {
  return {
    id: `fighter-${n}`,
    leagueId: "league-1",
    slug: `fighter-${String(n).padStart(3, "0")}`,
    fullName: `Fighter ${n}`,
    nickname: null,
    isActive: true,
    dataSource: "ufcstats",
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

const FIGHTERS = Array.from({ length: PAGE_SIZE + 1 }, (_, i) => makeFighter(i + 1));
const WEIGHT_CLASSES = [{ weightClass: "Lightweight" }, { weightClass: "Welterweight" }];

// ── Helpers ───────────────────────────────────────────────────────────────────

/** Push responses for a no-filter call (league → fighters → weight classes) */
function setupNoFilter(fighterRows = FIGHTERS.slice(0, PAGE_SIZE)) {
  mockSelectQueue.push([LEAGUE]); // league lookup
  mockSelectQueue.push(fighterRows); // fighters
  mockSelectDistinctQueue.push(WEIGHT_CLASSES); // weight classes
}

/** Push responses for a weight-class or gender filter call (EXISTS subquery — 2 selects) */
function setupWeightFilter(fighterRows = FIGHTERS.slice(0, 2)) {
  mockSelectQueue.push([LEAGUE]); // league lookup
  mockSelectQueue.push(fighterRows); // fighters (EXISTS in WHERE)
  mockSelectDistinctQueue.push(WEIGHT_CLASSES); // weight classes
}

// ── Tests ─────────────────────────────────────────────────────────────────────

beforeEach(() => {
  mockSelectQueue.length = 0;
  mockSelectDistinctQueue.length = 0;
});

describe("getFighterDirectoryPage", () => {
  describe("league not found", () => {
    it("returns null when league query returns empty", async () => {
      mockSelectQueue.push([]); // league not found
      const result = await getFighterDirectoryPage("unknown", {});
      expect(result).toBeNull();
    });
  });

  describe("no filters", () => {
    it("returns correct page shape with fighters and weight classes", async () => {
      setupNoFilter(FIGHTERS.slice(0, PAGE_SIZE));
      const result = await getFighterDirectoryPage("ufc", {});
      expect(result).not.toBeNull();
      expect(result!.fighters).toHaveLength(PAGE_SIZE);
      expect(result!.nextCursor).toBeNull();
      expect(result!.weightClasses).toEqual(["Lightweight", "Welterweight"]);
    });

    it("sets nextCursor when PAGE_SIZE + 1 rows are returned", async () => {
      setupNoFilter(FIGHTERS); // PAGE_SIZE + 1 rows
      const result = await getFighterDirectoryPage("ufc", {});
      expect(result!.fighters).toHaveLength(PAGE_SIZE);
      // nextCursor is the slug of the last fighter on the current page
      expect(result!.nextCursor).toBe(FIGHTERS[PAGE_SIZE - 1].slug);
    });

    it("returns nextCursor null when fewer than PAGE_SIZE + 1 rows", async () => {
      setupNoFilter(FIGHTERS.slice(0, 10));
      const result = await getFighterDirectoryPage("ufc", {});
      expect(result!.fighters).toHaveLength(10);
      expect(result!.nextCursor).toBeNull();
    });
  });

  describe("status filter", () => {
    it("filters active fighters (isActive = true)", async () => {
      const activeOnly = FIGHTERS.slice(0, 5).map((f) => ({ ...f, isActive: true }));
      mockSelectQueue.push([LEAGUE]);
      mockSelectQueue.push(activeOnly);
      mockSelectDistinctQueue.push(WEIGHT_CLASSES);
      const result = await getFighterDirectoryPage("ufc", { status: "active" });
      expect(result!.fighters).toHaveLength(5);
      expect(result!.fighters.every((f) => f.isActive)).toBe(true);
    });

    it("filters retired fighters (isActive = false)", async () => {
      const retiredOnly = FIGHTERS.slice(0, 3).map((f) => ({ ...f, isActive: false }));
      mockSelectQueue.push([LEAGUE]);
      mockSelectQueue.push(retiredOnly);
      mockSelectDistinctQueue.push(WEIGHT_CLASSES);
      const result = await getFighterDirectoryPage("ufc", { status: "retired" });
      expect(result!.fighters).toHaveLength(3);
      expect(result!.fighters.every((f) => !f.isActive)).toBe(true);
    });
  });

  describe("weight class filter", () => {
    it("returns fighters appearing in the specified weight class", async () => {
      setupWeightFilter(FIGHTERS.slice(0, 2));
      const result = await getFighterDirectoryPage("ufc", { weightClass: "Lightweight" });
      expect(result!.fighters).toHaveLength(2);
    });

    it("returns empty fighters when no fights exist at that weight class", async () => {
      mockSelectQueue.push([LEAGUE]);
      mockSelectQueue.push([]); // EXISTS subquery matches nothing → empty result
      mockSelectDistinctQueue.push(WEIGHT_CLASSES);
      const result = await getFighterDirectoryPage("ufc", { weightClass: "Flyweight" });
      expect(result!.fighters).toHaveLength(0);
      expect(result!.nextCursor).toBeNull();
      // weight classes still returned even when fighters list is empty
      expect(result!.weightClasses).toEqual(["Lightweight", "Welterweight"]);
    });

    it("returns multiple fighters matched by the weight class filter", async () => {
      setupWeightFilter([makeFighter(1), makeFighter(2), makeFighter(3)]);
      const result = await getFighterDirectoryPage("ufc", { weightClass: "Lightweight" });
      expect(result!.fighters).toHaveLength(3);
    });
  });

  describe("gender filter", () => {
    it("handles gender 'f' filter (women's weight classes)", async () => {
      const womenFighters = [makeFighter(1), makeFighter(2)];
      setupWeightFilter(womenFighters);
      const result = await getFighterDirectoryPage("ufc", { gender: "f" });
      expect(result!.fighters).toHaveLength(2);
    });

    it("handles gender 'm' filter (men's weight classes)", async () => {
      const menFighters = [makeFighter(1), makeFighter(2), makeFighter(3)];
      setupWeightFilter(menFighters);
      const result = await getFighterDirectoryPage("ufc", { gender: "m" });
      expect(result!.fighters).toHaveLength(3);
    });
  });

  describe("cursor pagination", () => {
    it("applies cursor to fetch fighters after the given slug", async () => {
      const pagedFighters = FIGHTERS.slice(5, 10);
      mockSelectQueue.push([LEAGUE]);
      mockSelectQueue.push(pagedFighters);
      mockSelectDistinctQueue.push(WEIGHT_CLASSES);
      const result = await getFighterDirectoryPage("ufc", { cursor: FIGHTERS[4].slug });
      expect(result!.fighters).toHaveLength(5);
    });
  });
});
