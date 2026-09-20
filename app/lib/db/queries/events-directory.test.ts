import { beforeEach, describe, expect, it, vi } from "vitest";

// ── Mocks (hoisted so factories can reference them) ───────────────────────────

const { mockSelectQueue } = vi.hoisted(() => ({
  mockSelectQueue: [] as unknown[][],
}));

vi.mock("server-only", () => ({}));

vi.mock("next/cache", () => ({
  cacheTag: vi.fn(),
  cacheLife: vi.fn(),
  revalidateTag: vi.fn(),
  revalidatePath: vi.fn(),
}));

// db.select() pops from mockSelectQueue.
// Returns a thenable chain (lazy Drizzle API).
function makeChain(data: unknown[]) {
  const p = Promise.resolve(data);
  const chain: Record<string, unknown> = {
    from: vi.fn(() => chain),
    where: vi.fn(() => chain),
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
  },
}));

// Import AFTER mocks are registered
import { cacheLife, cacheTag } from "next/cache";
import { getEventDirectoryPage, PAGE_SIZE } from "./events-directory";

// ── Fixtures ──────────────────────────────────────────────────────────────────

const LEAGUE = {
  id: "league-1",
  slug: "ufc",
  name: "UFC",
  createdAt: new Date(),
  updatedAt: new Date(),
};

function makeEvent(n: number, daysFromNow: number) {
  return {
    id: `event-${n}`,
    leagueId: "league-1",
    slug: `ufc-${String(n).padStart(3, "0")}`,
    name: `UFC ${n}`,
    eventDate: new Date(Date.now() + daysFromNow * 24 * 60 * 60 * 1000),
    location: `Venue ${n}`,
    dataSource: "ufcstats",
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

// upcoming events (future dates)
const UPCOMING = Array.from({ length: PAGE_SIZE + 1 }, (_, i) => makeEvent(i + 400, i + 1));
// past events (negative days = past)
const PAST = Array.from({ length: PAGE_SIZE + 1 }, (_, i) => makeEvent(i + 200, -(i + 1)));

// ── Helpers ───────────────────────────────────────────────────────────────────

/** Each call to getEventDirectoryPage pops 3 items: league, upcoming, past */
function setupQueues(
  upcomingRows: unknown[] = [],
  pastRows: unknown[] = [],
  leagueRow: unknown[] = [LEAGUE]
) {
  mockSelectQueue.push(leagueRow); // 1st select: league
  mockSelectQueue.push(upcomingRows); // 2nd select: upcoming events
  mockSelectQueue.push(pastRows); // 3rd select: past events
}

// ── Tests ─────────────────────────────────────────────────────────────────────

beforeEach(() => {
  mockSelectQueue.length = 0;
  vi.clearAllMocks();
});

describe("getEventDirectoryPage", () => {
  describe("league not found", () => {
    it("returns null when league query returns empty", async () => {
      mockSelectQueue.push([]); // league not found — only 1 pop needed
      const result = await getEventDirectoryPage("unknown", {});
      expect(result).toBeNull();
    });
  });

  describe("cache directives", () => {
    it("calls cacheTag('events') and cacheLife('hours')", async () => {
      setupQueues([], []);
      await getEventDirectoryPage("ufc", {});
      expect(cacheTag).toHaveBeenCalledWith("events");
      expect(cacheLife).toHaveBeenCalledWith("hours");
    });
  });

  describe("upcoming events", () => {
    it("returns correct shape with upcoming events and no nextUpcomingCursor when < PAGE_SIZE+1 rows", async () => {
      const rows = UPCOMING.slice(0, PAGE_SIZE);
      setupQueues(rows, []);
      const result = await getEventDirectoryPage("ufc", {});
      expect(result).not.toBeNull();
      expect(result!.upcomingEvents).toHaveLength(PAGE_SIZE);
      expect(result!.nextUpcomingCursor).toBeNull();
      expect(result!.pastEvents).toHaveLength(0);
      expect(result!.nextPastCursor).toBeNull();
    });

    it("sets nextUpcomingCursor when PAGE_SIZE+1 rows are returned", async () => {
      setupQueues(UPCOMING, []); // PAGE_SIZE + 1 rows
      const result = await getEventDirectoryPage("ufc", {});
      expect(result!.upcomingEvents).toHaveLength(PAGE_SIZE);
      expect(result!.nextUpcomingCursor).toBe(UPCOMING[PAGE_SIZE - 1].slug);
    });

    it("returns fewer rows without setting cursor", async () => {
      const rows = UPCOMING.slice(0, 5);
      setupQueues(rows, []);
      const result = await getEventDirectoryPage("ufc", {});
      expect(result!.upcomingEvents).toHaveLength(5);
      expect(result!.nextUpcomingCursor).toBeNull();
    });
  });

  describe("past events", () => {
    it("returns correct shape with past events and no nextPastCursor when < PAGE_SIZE+1 rows", async () => {
      const rows = PAST.slice(0, PAGE_SIZE);
      setupQueues([], rows);
      const result = await getEventDirectoryPage("ufc", {});
      expect(result).not.toBeNull();
      expect(result!.pastEvents).toHaveLength(PAGE_SIZE);
      expect(result!.nextPastCursor).toBeNull();
      expect(result!.upcomingEvents).toHaveLength(0);
    });

    it("sets nextPastCursor when PAGE_SIZE+1 rows are returned", async () => {
      setupQueues([], PAST); // PAGE_SIZE + 1 rows
      const result = await getEventDirectoryPage("ufc", {});
      expect(result!.pastEvents).toHaveLength(PAGE_SIZE);
      expect(result!.nextPastCursor).toBe(PAST[PAGE_SIZE - 1].slug);
    });

    it("returns fewer rows without setting cursor", async () => {
      const rows = PAST.slice(0, 3);
      setupQueues([], rows);
      const result = await getEventDirectoryPage("ufc", {});
      expect(result!.pastEvents).toHaveLength(3);
      expect(result!.nextPastCursor).toBeNull();
    });
  });

  describe("both sections empty", () => {
    it("returns empty arrays (not null) when no events exist", async () => {
      setupQueues([], []);
      const result = await getEventDirectoryPage("ufc", {});
      expect(result).not.toBeNull();
      expect(result).toEqual({
        upcomingEvents: [],
        pastEvents: [],
        nextUpcomingCursor: null,
        nextPastCursor: null,
      });
    });
  });

  describe("both sections with results", () => {
    it("returns events from both sections correctly", async () => {
      const upcomingRows = UPCOMING.slice(0, 3);
      const pastRows = PAST.slice(0, 5);
      setupQueues(upcomingRows, pastRows);
      const result = await getEventDirectoryPage("ufc", {});
      expect(result!.upcomingEvents).toHaveLength(3);
      expect(result!.pastEvents).toHaveLength(5);
      expect(result!.nextUpcomingCursor).toBeNull();
      expect(result!.nextPastCursor).toBeNull();
    });
  });

  describe("upcomingCursor pagination", () => {
    it("returns events after the cursor (mocked rows represent post-cursor data)", async () => {
      const afterCursor = UPCOMING.slice(5, 10);
      setupQueues(afterCursor, []);
      const result = await getEventDirectoryPage("ufc", { upcomingCursor: UPCOMING[4].slug });
      expect(result!.upcomingEvents).toHaveLength(5);
      expect(result!.nextUpcomingCursor).toBeNull();
    });
  });

  describe("pastCursor pagination", () => {
    it("returns past events before the cursor (mocked rows represent post-cursor data)", async () => {
      const beforeCursor = PAST.slice(3, 8);
      setupQueues([], beforeCursor);
      const result = await getEventDirectoryPage("ufc", { pastCursor: PAST[2].slug });
      expect(result!.pastEvents).toHaveLength(5);
      expect(result!.nextPastCursor).toBeNull();
    });
  });
});
