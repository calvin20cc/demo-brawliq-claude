import { beforeEach, describe, expect, it, vi } from "vitest";

// ── Mocks ─────────────────────────────────────────────────────────────────────

vi.mock("server-only", () => ({}));

const { mockSearchFighters, mockSearchEvents, mockSearchFights } = vi.hoisted(() => ({
  mockSearchFighters: vi.fn(),
  mockSearchEvents: vi.fn(),
  mockSearchFights: vi.fn(),
}));
vi.mock("@/app/lib/search", () => ({
  searchFighters: mockSearchFighters,
  searchEvents: mockSearchEvents,
  searchFights: mockSearchFights,
}));

import { GET } from "./route";

// ── Fixtures ──────────────────────────────────────────────────────────────────

function makeRequest(search: string) {
  return new Request(`http://localhost/api/search/suggestions${search}`);
}

const FIGHTER_ROWS = [
  { slug: "khabib-nurmagomedov", fullName: "Khabib Nurmagomedov", isActive: false, league: "ufc" },
  { slug: "max-holloway", fullName: "Max Holloway", isActive: true, league: "ufc" },
];

const FIGHT_ROW = {
  fighterASlug: "alex-pereira",
  fighterAName: "Alex Pereira",
  fighterBSlug: "jiri-prochazka",
  fighterBName: "Jiri Prochazka",
  eventSlug: "ufc-300",
  eventName: "UFC 300",
  league: "ufc",
};

const EVENT_ROW = {
  slug: "ufc-300",
  name: "UFC 300",
  league: "ufc",
  eventDate: new Date("2025-04-12T23:00:00Z"),
};

// ── Setup ─────────────────────────────────────────────────────────────────────

beforeEach(() => {
  mockSearchFighters.mockReset();
  mockSearchEvents.mockReset();
  mockSearchFights.mockReset();
  // Default all three to return empty so existing short-query tests don't need to set them
  mockSearchFighters.mockResolvedValue([]);
  mockSearchEvents.mockResolvedValue([]);
  mockSearchFights.mockResolvedValue([]);
});

// ── Tests ─────────────────────────────────────────────────────────────────────

describe("GET /api/search/suggestions", () => {
  describe("invalid / short query", () => {
    it("returns empty results when q is missing", async () => {
      const res = await GET(makeRequest(""));
      const data = await res.json();
      expect(res.status).toBe(200);
      expect(data).toEqual({ results: [] });
      expect(mockSearchFighters).not.toHaveBeenCalled();
    });

    it("returns empty results when q is one character", async () => {
      const res = await GET(makeRequest("?q=k"));
      const data = await res.json();
      expect(data).toEqual({ results: [] });
      expect(mockSearchFighters).not.toHaveBeenCalled();
    });

    it("returns empty results when q exceeds 100 characters", async () => {
      const q = "a".repeat(101);
      const res = await GET(makeRequest(`?q=${q}`));
      const data = await res.json();
      expect(data).toEqual({ results: [] });
    });
  });

  describe("valid query — fighter results", () => {
    it("calls searchFighters with (q, league, 5) and maps results to SuggestionResult shape", async () => {
      mockSearchFighters.mockResolvedValue(FIGHTER_ROWS);
      const res = await GET(makeRequest("?q=khabib"));
      const data = await res.json();

      expect(mockSearchFighters).toHaveBeenCalledWith("khabib", undefined, 5);
      expect(data.results[0]).toEqual({
        type: "fighter",
        label: "Khabib Nurmagomedov",
        sublabel: "UFC · Retired",
        href: "/ufc/fighter/khabib-nurmagomedov",
      });
      expect(data.results[1]).toEqual({
        type: "fighter",
        label: "Max Holloway",
        sublabel: "UFC · Active",
        href: "/ufc/fighter/max-holloway",
      });
    });

    it("passes league param to all three search functions when provided", async () => {
      await GET(makeRequest("?q=khabib&league=ufc"));
      expect(mockSearchFighters).toHaveBeenCalledWith("khabib", "ufc", 5);
      expect(mockSearchFights).toHaveBeenCalledWith("khabib", "ufc", 3);
      expect(mockSearchEvents).toHaveBeenCalledWith("khabib", "ufc", 2);
    });
  });

  describe("valid query — bucketing limits", () => {
    it("calls searchFighters with limit=5", async () => {
      await GET(makeRequest("?q=ufc"));
      expect(mockSearchFighters).toHaveBeenCalledWith("ufc", undefined, 5);
    });

    it("calls searchFights with limit=3", async () => {
      await GET(makeRequest("?q=ufc"));
      expect(mockSearchFights).toHaveBeenCalledWith("ufc", undefined, 3);
    });

    it("calls searchEvents with limit=2", async () => {
      await GET(makeRequest("?q=ufc"));
      expect(mockSearchEvents).toHaveBeenCalledWith("ufc", undefined, 2);
    });
  });

  describe("valid query — mixed results ordering", () => {
    it("returns fighters first, then fights, then events", async () => {
      mockSearchFighters.mockResolvedValue([FIGHTER_ROWS[0]]);
      mockSearchFights.mockResolvedValue([FIGHT_ROW]);
      mockSearchEvents.mockResolvedValue([EVENT_ROW]);

      const res = await GET(makeRequest("?q=ufc"));
      const data = await res.json();

      expect(data.results).toHaveLength(3);
      expect(data.results[0].type).toBe("fighter");
      expect(data.results[1].type).toBe("fight");
      expect(data.results[2].type).toBe("event");
    });

    it("returns empty results array when all three searches find nothing", async () => {
      const res = await GET(makeRequest("?q=nobody"));
      const data = await res.json();
      expect(data).toEqual({ results: [] });
    });
  });

  describe("valid query — fight result shape", () => {
    it("constructs fight href as /league/fight/eventSlug/aSlug-vs-bSlug", async () => {
      mockSearchFights.mockResolvedValue([FIGHT_ROW]);
      const res = await GET(makeRequest("?q=pereira"));
      const data = await res.json();
      const fight = data.results.find((r: { type: string }) => r.type === "fight");
      expect(fight.href).toBe("/ufc/fight/ufc-300/alex-pereira-vs-jiri-prochazka");
      expect(fight.label).toBe("Alex Pereira vs. Jiri Prochazka");
    });
  });

  describe("valid query — event result shape", () => {
    it("formats eventDate as 'Apr 12, 2025' in sublabel", async () => {
      mockSearchEvents.mockResolvedValue([EVENT_ROW]);
      const res = await GET(makeRequest("?q=ufc+300"));
      const data = await res.json();
      const event = data.results.find((r: { type: string }) => r.type === "event");
      expect(event.sublabel).toBe("Apr 12, 2025");
    });

    it("omits sublabel when eventDate is null", async () => {
      mockSearchEvents.mockResolvedValue([{ ...EVENT_ROW, eventDate: null }]);
      const res = await GET(makeRequest("?q=ufc"));
      const data = await res.json();
      const event = data.results.find((r: { type: string }) => r.type === "event");
      expect(event.sublabel).toBeUndefined();
    });
  });

  describe("error handling", () => {
    it("returns 503 when any search function throws", async () => {
      mockSearchFighters.mockRejectedValue(new Error("DB error"));
      const res = await GET(makeRequest("?q=khabib"));
      expect(res.status).toBe(503);
      const data = await res.json();
      expect(data).toEqual({ results: [] });
    });
  });

  describe("response headers", () => {
    it("sets Cache-Control: no-store on all responses", async () => {
      const res = await GET(makeRequest("?q=khabib"));
      expect(res.headers.get("Cache-Control")).toBe("no-store");
    });

    it("sets Cache-Control: no-store even on invalid query", async () => {
      const res = await GET(makeRequest(""));
      expect(res.headers.get("Cache-Control")).toBe("no-store");
    });
  });
});
