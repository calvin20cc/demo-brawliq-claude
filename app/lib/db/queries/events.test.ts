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

const PREDICTION_ROW = {
  id: "pred1",
  fightId: "fi1",
  probFighterA: 0.65,
  confident: true,
  oneLine: "Pereira's striking volume tips the scales.",
  modelVersion: "1.0.0",
  calibrationBucket: "0.60-0.70",
  confidenceBand: "medium",
  generatedAt: new Date("2026-09-01T00:00:00Z"),
};

const PREDICTION_ROW_OLDER = {
  ...PREDICTION_ROW,
  id: "pred0",
  modelVersion: "0.9.0",
  probFighterA: 0.55,
  generatedAt: new Date("2026-08-01T00:00:00Z"),
};

// Same generatedAt as PREDICTION_ROW (simulates a batch backfill stamping one
// wall-clock time) but a lexicographically smaller id — the DB's
// `orderBy(desc(generatedAt), desc(id))` would return PREDICTION_ROW first.
const PREDICTION_ROW_TIE_OLDER_ID = {
  ...PREDICTION_ROW,
  id: "pred-a",
  modelVersion: "0.9.0",
  probFighterA: 0.55,
};

const OUTCOME_ROW = {
  fightId: "fi1",
  actualWinnerId: "fa",
  completedAt: new Date("2026-09-05T00:00:00Z"),
};

const FIGHT_COMPLETED = { ...FIGHT, status: "completed" as const, winnerId: "fa", method: "KO" };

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
      mockSelectQueue.push([LEAGUE], [EVENT], [FIGHT], [FIGHTER_A, FIGHTER_B], []);
      const result = await getEventPageData("ufc", "ufc-300");
      expect(result!.fights).toHaveLength(1);
      expect(result!.fights[0].fighterA.slug).toBe("alex-pereira");
      expect(result!.fights[0].fighterB.slug).toBe("jiri-prochazka");
      expect(result!.fights[0].fight.weightClass).toBe("Light Heavyweight");
    });

    it("silently drops a fight when a fighter row is missing", async () => {
      mockSelectQueue.push([LEAGUE], [EVENT], [FIGHT], [FIGHTER_A], []); // no fighterB
      const result = await getEventPageData("ufc", "ufc-300");
      expect(result!.fights).toHaveLength(0);
    });
  });

  describe("event with predictions", () => {
    it("maps a fight's prediction row to PredictionData", async () => {
      mockSelectQueue.push([LEAGUE], [EVENT], [FIGHT], [FIGHTER_A, FIGHTER_B], [PREDICTION_ROW]);
      const result = await getEventPageData("ufc", "ufc-300");
      expect(result!.fights[0].prediction).toEqual({
        probFighterA: 0.65,
        confident: true,
        oneLine: "Pereira's striking volume tips the scales.",
        modelVersion: "1.0.0",
        calibrationBucket: "0.60-0.70",
        generatedAt: new Date("2026-09-01T00:00:00Z"),
      });
    });

    it("picks the row with the latest generatedAt when a fight has multiple prediction rows", async () => {
      // Real query orders by generatedAt desc — fixture reflects that ordering
      // (the mock chain doesn't sort, so the fixture supplies rows pre-sorted,
      // same as the "already-ordered" tiebreak test below).
      mockSelectQueue.push(
        [LEAGUE],
        [EVENT],
        [FIGHT],
        [FIGHTER_A, FIGHTER_B],
        [PREDICTION_ROW, PREDICTION_ROW_OLDER]
      );
      const result = await getEventPageData("ufc", "ufc-300");
      expect(result!.fights[0].prediction?.modelVersion).toBe("1.0.0");
      expect(result!.fights[0].prediction?.probFighterA).toBe(0.65);
    });

    it("takes the first row per fight from an already-ordered result (DB-side tiebreak on identical generatedAt)", async () => {
      // The real query orders by (generatedAt desc, id desc); the mock can't
      // apply that ordering, so this fixture supplies rows already in that
      // order to prove the JS reduction picks "first seen", not "compares
      // greater-than", which is what makes the DB-side tiebreak effective.
      mockSelectQueue.push(
        [LEAGUE],
        [EVENT],
        [FIGHT],
        [FIGHTER_A, FIGHTER_B],
        [PREDICTION_ROW, PREDICTION_ROW_TIE_OLDER_ID]
      );
      const result = await getEventPageData("ufc", "ufc-300");
      expect(result!.fights[0].prediction?.modelVersion).toBe("1.0.0");
    });

    it("returns prediction null when no prediction row matches the fight", async () => {
      mockSelectQueue.push([LEAGUE], [EVENT], [FIGHT], [FIGHTER_A, FIGHTER_B], []);
      const result = await getEventPageData("ufc", "ufc-300");
      expect(result!.fights[0].prediction).toBeNull();
    });

    it("batch-fetches predictions for multiple fights in exactly one query, not one per fight", async () => {
      const FIGHT_2 = { ...FIGHT, id: "fi2", fighterAId: "fc", fighterBId: "fd" };
      const FIGHTER_C = { ...FIGHTER_A, id: "fc", slug: "fighter-c" };
      const FIGHTER_D = { ...FIGHTER_B, id: "fd", slug: "fighter-d" };
      const PREDICTION_ROW_2 = { ...PREDICTION_ROW, id: "pred2", fightId: "fi2" };

      // Only 5 total pushes: league, event, fights, fighters, predictions — a
      // 6th (per-fight) query would exhaust the queue and return `[]`, which
      // this test would catch via the second fight's missing prediction.
      mockSelectQueue.push(
        [LEAGUE],
        [EVENT],
        [FIGHT, FIGHT_2],
        [FIGHTER_A, FIGHTER_B, FIGHTER_C, FIGHTER_D],
        [PREDICTION_ROW, PREDICTION_ROW_2]
      );

      const result = await getEventPageData("ufc", "ufc-300");

      expect(result!.fights).toHaveLength(2);
      expect(result!.fights[0].prediction?.modelVersion).toBe("1.0.0");
      expect(result!.fights[1].prediction?.modelVersion).toBe("1.0.0");
      expect(mockSelectQueue).toHaveLength(0);
    });

    it("calls cacheTag with 'predictions' alongside 'events' and the event tag", async () => {
      mockSelectQueue.push([LEAGUE], [EVENT], [FIGHT], [FIGHTER_A, FIGHTER_B], [PREDICTION_ROW]);
      await getEventPageData("ufc", "ufc-300");
      expect(cacheTag).toHaveBeenCalledWith("events", "predictions", "event:ufc-300");
    });
  });

  describe("event with recorded outcomes", () => {
    it("maps a fight's outcome row to PredictionOutcomeData", async () => {
      mockSelectQueue.push(
        [LEAGUE],
        [EVENT],
        [FIGHT_COMPLETED],
        [FIGHTER_A, FIGHTER_B],
        [], // no prediction
        [OUTCOME_ROW]
      );
      const result = await getEventPageData("ufc", "ufc-300");
      expect(result!.fights[0].outcome).toEqual({
        actualWinnerId: "fa",
        completedAt: new Date("2026-09-05T00:00:00Z"),
      });
    });

    it("returns outcome null when no outcome row matches the fight", async () => {
      mockSelectQueue.push([LEAGUE], [EVENT], [FIGHT_COMPLETED], [FIGHTER_A, FIGHTER_B], [], []);
      const result = await getEventPageData("ufc", "ufc-300");
      expect(result!.fights[0].outcome).toBeNull();
    });

    it("batch-fetches outcomes for multiple fights in exactly one query, not one per fight", async () => {
      const FIGHT_2 = { ...FIGHT_COMPLETED, id: "fi2", fighterAId: "fc", fighterBId: "fd" };
      const FIGHTER_C = { ...FIGHTER_A, id: "fc", slug: "fighter-c" };
      const FIGHTER_D = { ...FIGHTER_B, id: "fd", slug: "fighter-d" };
      const OUTCOME_ROW_2 = { ...OUTCOME_ROW, fightId: "fi2", actualWinnerId: "fd" };

      mockSelectQueue.push(
        [LEAGUE],
        [EVENT],
        [FIGHT_COMPLETED, FIGHT_2],
        [FIGHTER_A, FIGHTER_B, FIGHTER_C, FIGHTER_D],
        [], // no predictions
        [OUTCOME_ROW, OUTCOME_ROW_2]
      );

      const result = await getEventPageData("ufc", "ufc-300");

      expect(result!.fights).toHaveLength(2);
      expect(result!.fights[0].outcome?.actualWinnerId).toBe("fa");
      expect(result!.fights[1].outcome?.actualWinnerId).toBe("fd");
      expect(mockSelectQueue).toHaveLength(0);
    });

    it("skips the outcome query entirely when no fights on the card are completed", async () => {
      // Sentinel: would be wrongly consumed by an outcome query if the
      // "any completed fight" gate broke and it fired anyway.
      const SENTINEL = [{ sentinel: true }];
      mockSelectQueue.push(
        [LEAGUE],
        [EVENT],
        [FIGHT], // status: "scheduled"
        [FIGHTER_A, FIGHTER_B],
        [], // predictions query (always runs)
        SENTINEL
      );
      const result = await getEventPageData("ufc", "ufc-300");
      expect(result!.fights[0].outcome).toBeNull();
      expect(mockSelectQueue).toEqual([SENTINEL]);
    });
  });

  describe("cache directives", () => {
    it("calls cacheTag with 'events', 'predictions', and the event-specific tag", async () => {
      mockSelectQueue.push([LEAGUE], [EVENT], []);
      await getEventPageData("ufc", "ufc-300");
      expect(cacheTag).toHaveBeenCalledWith("events", "predictions", "event:ufc-300");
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
