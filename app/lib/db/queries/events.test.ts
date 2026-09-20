import { beforeEach, describe, expect, it, vi } from "vitest";

// ── Mocks (hoisted so factories can reference them) ───────────────────────────

const { mockSelectQueue } = vi.hoisted(() => ({
  mockSelectQueue: [] as unknown[][],
}));

vi.mock("server-only", () => ({}));

vi.mock("next/cache", () => ({
  cacheTag: vi.fn(),
  cacheLife: vi.fn(),
}));

// db.select() pops from mockSelectQueue.
// Returns a thenable chain (lazy Drizzle API).
function makeChain(data: unknown[]) {
  const p = Promise.resolve(data);
  const chain: Record<string, unknown> = {
    from: vi.fn(() => chain),
    innerJoin: vi.fn(() => chain),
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
import { getEventPageData, getSitemapEvents } from "./events";

// ── Fixtures ──────────────────────────────────────────────────────────────────

const LEAGUE = {
  id: "l1",
  slug: "ufc",
  name: "UFC",
  createdAt: new Date(),
  updatedAt: new Date(),
};

const EVENT = {
  id: "e1",
  leagueId: "l1",
  slug: "ufc-300",
  name: "UFC 300",
  eventDate: new Date("2025-04-12T23:00:00Z"),
  location: "Las Vegas, NV",
  dataSource: "ufcstats",
  createdAt: new Date(),
  updatedAt: new Date(),
};

const FIGHTER_A = {
  id: "fa",
  leagueId: "l1",
  slug: "alex-pereira",
  fullName: "Alex Pereira",
  nickname: null,
  isActive: true,
  dataSource: "ufcstats",
  createdAt: new Date(),
  updatedAt: new Date(),
};

const FIGHTER_B = {
  id: "fb",
  leagueId: "l1",
  slug: "jiri-prochazka",
  fullName: "Jiri Prochazka",
  nickname: null,
  isActive: true,
  dataSource: "ufcstats",
  createdAt: new Date(),
  updatedAt: new Date(),
};

const FIGHT = {
  id: "fi1",
  leagueId: "l1",
  eventId: "e1",
  fighterAId: "fa",
  fighterBId: "fb",
  weightClass: "Light Heavyweight",
  scheduledRounds: 5,
  boutOrder: 10,
  status: "scheduled" as const,
  winnerId: null,
  method: null,
  endRound: null,
  dataSource: "ufcstats",
  createdAt: new Date(),
  updatedAt: new Date(),
};

// ── Tests ─────────────────────────────────────────────────────────────────────

beforeEach(() => {
  mockSelectQueue.length = 0;
  vi.clearAllMocks();
});

describe("getEventPageData", () => {
  describe("not found cases", () => {
    it("returns null when league is not found", async () => {
      mockSelectQueue.push([]); // 1 pop: league
      const result = await getEventPageData("unknown", "ufc-300");
      expect(result).toBeNull();
    });

    it("returns null when event is not found", async () => {
      mockSelectQueue.push([LEAGUE], []); // 2 pops: league, event
      const result = await getEventPageData("ufc", "nonexistent");
      expect(result).toBeNull();
    });
  });

  describe("event with no fights", () => {
    it("returns event and empty fights without firing a fighter query", async () => {
      mockSelectQueue.push([LEAGUE], [EVENT], []); // 3 pops: league, event, fights
      const result = await getEventPageData("ufc", "ufc-300");
      expect(result).not.toBeNull();
      expect(result!.event).toEqual(EVENT);
      expect(result!.fights).toHaveLength(0);
      expect(result!.league).toEqual(LEAGUE);
      // queue should be empty — no 4th fighter select was issued
      expect(mockSelectQueue).toHaveLength(0);
    });
  });

  describe("event with fights", () => {
    it("returns enriched fights with both fighter rows", async () => {
      mockSelectQueue.push([LEAGUE], [EVENT], [FIGHT], [FIGHTER_A, FIGHTER_B]);
      const result = await getEventPageData("ufc", "ufc-300");
      expect(result!.fights).toHaveLength(1);
      expect(result!.fights[0].fighterA.slug).toBe("alex-pereira");
      expect(result!.fights[0].fighterB.slug).toBe("jiri-prochazka");
      expect(result!.fights[0].fight.weightClass).toBe("Light Heavyweight");
    });

    it("silently drops a fight when a fighter row is missing", async () => {
      mockSelectQueue.push([LEAGUE], [EVENT], [FIGHT], [FIGHTER_A]); // no fighterB
      const result = await getEventPageData("ufc", "ufc-300");
      expect(result!.fights).toHaveLength(0);
    });
  });

  describe("cache directives", () => {
    it("calls cacheTag with 'events' and the event-specific tag", async () => {
      mockSelectQueue.push([LEAGUE], [EVENT], []);
      await getEventPageData("ufc", "ufc-300");
      expect(cacheTag).toHaveBeenCalledWith("events", "event:ufc-300");
    });

    it("calls cacheLife with 'days'", async () => {
      mockSelectQueue.push([LEAGUE], [EVENT], []);
      await getEventPageData("ufc", "ufc-300");
      expect(cacheLife).toHaveBeenCalledWith("days");
    });
  });
});

// ── getSitemapEvents ──────────────────────────────────────────────────────────

const SITEMAP_EVENT_ROW = {
  slug: "ufc-300",
  leagueSlug: "ufc",
  updatedAt: new Date("2025-04-12T23:00:00Z"),
};

describe("getSitemapEvents", () => {
  it("returns mapped SitemapEventEntry array", async () => {
    mockSelectQueue.push([SITEMAP_EVENT_ROW]);
    const result = await getSitemapEvents();
    expect(result).toHaveLength(1);
    expect(result[0]).toEqual(SITEMAP_EVENT_ROW);
  });

  it("returns empty array when no events exist", async () => {
    mockSelectQueue.push([]);
    const result = await getSitemapEvents();
    expect(result).toEqual([]);
  });

  it("calls cacheTag with 'events'", async () => {
    mockSelectQueue.push([]);
    await getSitemapEvents();
    expect(cacheTag).toHaveBeenCalledWith("events");
  });

  it("calls cacheLife with 'days'", async () => {
    mockSelectQueue.push([]);
    await getSitemapEvents();
    expect(cacheLife).toHaveBeenCalledWith("days");
  });
});
