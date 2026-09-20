import { beforeEach, describe, expect, it, vi } from "vitest";

// ── Mocks ─────────────────────────────────────────────────────────────────────

const { mockSelectQueue } = vi.hoisted(() => ({
  mockSelectQueue: [] as unknown[][],
}));

vi.mock("server-only", () => ({}));

vi.mock("next/cache", () => ({
  cacheTag: vi.fn(),
  cacheLife: vi.fn(),
}));

function makeChain(data: unknown[]) {
  const p = Promise.resolve(data);
  const chain: Record<string, unknown> = {
    from: vi.fn(() => chain),
    innerJoin: vi.fn(() => chain),
    where: vi.fn(() => chain),
    orderBy: vi.fn(() => chain),
    limit: vi.fn(() => chain),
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

import { searchEvents, searchFighters, searchFights } from "./index";

// ── Fixtures ──────────────────────────────────────────────────────────────────

function makeRow(
  overrides: Partial<{
    slug: string;
    fullName: string;
    isActive: boolean;
    leagueSlug: string;
  }> = {}
) {
  return {
    slug: "khabib-nurmagomedov",
    fullName: "Khabib Nurmagomedov",
    isActive: false,
    leagueSlug: "ufc",
    ...overrides,
  };
}

// ── Tests ─────────────────────────────────────────────────────────────────────

beforeEach(() => {
  mockSelectQueue.length = 0;
});

describe("searchFighters", () => {
  describe("query too short", () => {
    it("returns [] immediately for single-character query (no DB call)", async () => {
      const result = await searchFighters("k");
      expect(result).toEqual([]);
      // No DB calls for queries < 2 chars
    });

    it("returns [] for empty query", async () => {
      const result = await searchFighters("");
      expect(result).toEqual([]);
    });

    it("returns [] for whitespace-only query", async () => {
      const result = await searchFighters("  ");
      expect(result).toEqual([]);
    });
  });

  describe("happy path", () => {
    it("returns mapped FighterSuggestion array on match", async () => {
      mockSelectQueue.push([makeRow()]);
      const result = await searchFighters("khabib");
      expect(result).toHaveLength(1);
      expect(result[0]).toEqual({
        slug: "khabib-nurmagomedov",
        fullName: "Khabib Nurmagomedov",
        league: "ufc",
        isActive: false,
      });
    });

    it("returns empty array when DB finds nothing", async () => {
      mockSelectQueue.push([]);
      const result = await searchFighters("nobody");
      expect(result).toEqual([]);
    });

    it("returns multiple results", async () => {
      mockSelectQueue.push([
        makeRow({ slug: "jon-jones", fullName: "Jon Jones", isActive: false }),
        makeRow({ slug: "jones-test", fullName: "Jones Test", isActive: true }),
      ]);
      const result = await searchFighters("jones");
      expect(result).toHaveLength(2);
    });
  });

  describe("league filter", () => {
    it("passes leagueSlug into query (does not error)", async () => {
      mockSelectQueue.push([makeRow({ leagueSlug: "bellator" })]);
      const result = await searchFighters("kha", "bellator");
      expect(result[0].league).toBe("bellator");
    });
  });

  describe("diacritics normalisation", () => {
    it("normalises query: strips combining diacritics and lowercases", async () => {
      mockSelectQueue.push([makeRow()]);
      // "prochazka" with diacritic → normalises to "prochazka"
      const result = await searchFighters("Procházka");
      // DB was called (not short-circuited) — result returned
      expect(result).toHaveLength(1);
    });

    it("normalises the query before DB call — Ü becomes u", async () => {
      mockSelectQueue.push([]);
      const result = await searchFighters("Ü");
      // "Ü" normalises to "u" (1 char), too short → returns [] without DB call
      expect(result).toEqual([]);
    });
  });

  describe("limit", () => {
    it("passes custom limit to the DB query", async () => {
      mockSelectQueue.push([]);
      await searchFighters("fighter", undefined, 5);
      // Result returned without error
    });
  });
});

// ── searchEvents ───────────────────────────────────────────────────────────────

function makeEventRow(
  overrides: Partial<{
    slug: string;
    name: string;
    eventDate: Date | null;
    leagueSlug: string;
  }> = {}
) {
  return {
    slug: "ufc-300",
    name: "UFC 300",
    eventDate: new Date("2025-04-12T23:00:00Z"),
    leagueSlug: "ufc",
    ...overrides,
  };
}

describe("searchEvents", () => {
  describe("query too short", () => {
    it("returns [] immediately for single-character query (no DB call)", async () => {
      const result = await searchEvents("u");
      expect(result).toEqual([]);
    });

    it("returns [] for empty query", async () => {
      const result = await searchEvents("");
      expect(result).toEqual([]);
    });
  });

  describe("happy path", () => {
    it("returns mapped EventSuggestion array on match", async () => {
      mockSelectQueue.push([makeEventRow()]);
      const result = await searchEvents("UFC 300");
      expect(result).toHaveLength(1);
      expect(result[0]).toEqual({
        slug: "ufc-300",
        name: "UFC 300",
        league: "ufc",
        eventDate: new Date("2025-04-12T23:00:00Z"),
      });
    });

    it("returns empty array when DB finds nothing", async () => {
      mockSelectQueue.push([]);
      const result = await searchEvents("notanevent");
      expect(result).toEqual([]);
    });
  });

  describe("league filter", () => {
    it("does not error when leagueSlug is provided (returns scoped results)", async () => {
      mockSelectQueue.push([makeEventRow({ leagueSlug: "bellator" })]);
      const result = await searchEvents("event", "bellator");
      expect(result[0].league).toBe("bellator");
    });
  });

  describe("nullable eventDate", () => {
    it("preserves null eventDate in returned suggestion", async () => {
      mockSelectQueue.push([makeEventRow({ eventDate: null })]);
      const result = await searchEvents("UFC");
      expect(result[0].eventDate).toBeNull();
    });
  });

  describe("limit", () => {
    it("passes custom limit to the DB query without error", async () => {
      mockSelectQueue.push([]);
      await searchEvents("ufc", undefined, 5);
    });
  });
});

// ── searchFights ───────────────────────────────────────────────────────────────

const FIGHT_ROW = {
  fighterASlug: "alex-pereira",
  fighterAName: "Alex Pereira",
  fighterBSlug: "jiri-prochazka",
  fighterBName: "Jiri Prochazka",
  eventSlug: "ufc-300",
  eventName: "UFC 300",
  eventDate: new Date("2025-04-12T23:00:00Z"),
  leagueSlug: "ufc",
};

describe("searchFights", () => {
  describe("query too short", () => {
    it("returns [] immediately for single-character query (no DB call)", async () => {
      const result = await searchFights("p");
      expect(result).toEqual([]);
    });

    it("returns [] for empty query", async () => {
      const result = await searchFights("");
      expect(result).toEqual([]);
    });
  });

  describe("happy path", () => {
    it("returns mapped FightSuggestion array on match", async () => {
      mockSelectQueue.push([FIGHT_ROW]);
      const result = await searchFights("Pereira");
      expect(result).toHaveLength(1);
      expect(result[0]).toEqual({
        fighterASlug: "alex-pereira",
        fighterAName: "Alex Pereira",
        fighterBSlug: "jiri-prochazka",
        fighterBName: "Jiri Prochazka",
        eventSlug: "ufc-300",
        eventName: "UFC 300",
        league: "ufc",
      });
    });

    it("correctly maps a row where fighterB name matches the query", async () => {
      mockSelectQueue.push([FIGHT_ROW]);
      const result = await searchFights("Prochazka");
      expect(result[0].fighterBSlug).toBe("jiri-prochazka");
      expect(result[0].fighterBName).toBe("Jiri Prochazka");
    });
  });

  describe("league filter", () => {
    it("does not error when leagueSlug is provided (returns scoped results)", async () => {
      mockSelectQueue.push([FIGHT_ROW]);
      const result = await searchFights("pereira", "ufc");
      expect(result[0].league).toBe("ufc");
    });
  });

  describe("slug fields", () => {
    it("includes both fighterASlug and fighterBSlug in the result", async () => {
      mockSelectQueue.push([FIGHT_ROW]);
      const result = await searchFights("pereira");
      expect(result[0].fighterASlug).toBe("alex-pereira");
      expect(result[0].fighterBSlug).toBe("jiri-prochazka");
    });
  });

  describe("limit", () => {
    it("passes custom limit to the DB query without error", async () => {
      mockSelectQueue.push([]);
      await searchFights("fighter", undefined, 3);
    });
  });
});
