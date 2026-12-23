import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/app/lib/db/queries/fighters", () => ({
  getSitemapFighters: vi.fn(),
}));
vi.mock("@/app/lib/db/queries/events", () => ({
  getSitemapEvents: vi.fn(),
}));
vi.mock("@/app/lib/db/queries/fight", () => ({
  getSitemapFights: vi.fn(),
  getSitemapWeightClasses: vi.fn(),
}));
vi.mock("@/app/lib/db/queries/rankings", () => ({
  getSitemapLeagues: vi.fn(),
}));

import { getSitemapFighters } from "@/app/lib/db/queries/fighters";
import { getSitemapEvents } from "@/app/lib/db/queries/events";
import { getSitemapFights, getSitemapWeightClasses } from "@/app/lib/db/queries/fight";
import { getSitemapLeagues } from "@/app/lib/db/queries/rankings";
import sitemap, { generateSitemaps } from "@/app/sitemap";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

// ── Fixtures ──────────────────────────────────────────────────────────────────

const DATE = new Date("2024-06-15T00:00:00Z");
const FIGHTER = { slug: "conor-mcgregor", leagueSlug: "ufc", updatedAt: DATE };
const EVENT = { slug: "ufc-300", leagueSlug: "ufc", updatedAt: DATE };
const FIGHT = {
  fighterASlug: "alex-pereira",
  fighterBSlug: "jiri-prochazka",
  eventSlug: "ufc-300",
  leagueSlug: "ufc",
  updatedAt: DATE,
};
const WEIGHT_CLASS = { weightClass: "Light Heavyweight", leagueSlug: "ufc" };

// ── generateSitemaps ──────────────────────────────────────────────────────────

describe("generateSitemaps", () => {
  it("returns fighters-0, events-0, fights-0, weight-classes, rankings (and static only once the legal facts are ready)", async () => {
    vi.mocked(getSitemapFighters).mockResolvedValue([FIGHTER]);
    const ids = await generateSitemaps();
    const { LEGAL_READY } = await import("@/app/lib/legal/legal");
    expect(ids).toEqual([
      { id: "fighters-0" },
      { id: "events-0" },
      { id: "fights-0" },
      { id: "weight-classes" },
      { id: "rankings" },
      ...(LEGAL_READY ? [{ id: "static" }] : []),
    ]);
  });

  it("never emits an admin sitemap (the admin area is not advertised)", async () => {
    vi.mocked(getSitemapFighters).mockResolvedValue([FIGHTER]);
    const ids = (await generateSitemaps()).map((s) => String(s.id));
    expect(ids.some((id) => id.includes("admin"))).toBe(false);
  });

  it("always includes fighters-0 even when the fighter list is empty", async () => {
    vi.mocked(getSitemapFighters).mockResolvedValue([]);
    const ids = await generateSitemaps();
    expect(ids[0]).toEqual({ id: "fighters-0" });
  });

  it("adds fighters-1 when fighters exceed 50,000", async () => {
    vi.mocked(getSitemapFighters).mockResolvedValue(
      Array.from({ length: 50_001 }, (_, i) => ({
        slug: `fighter-${i}`,
        leagueSlug: "ufc",
        updatedAt: new Date(),
      }))
    );
    const ids = await generateSitemaps();
    expect(ids).toContainEqual({ id: "fighters-0" });
    expect(ids).toContainEqual({ id: "fighters-1" });
    expect(ids).toContainEqual({ id: "events-0" });
    expect(ids).toContainEqual({ id: "weight-classes" });
  });

  it("returns three fighter pages for 100,001 fighters", async () => {
    vi.mocked(getSitemapFighters).mockResolvedValue(
      Array.from({ length: 100_001 }, (_, i) => ({
        slug: `fighter-${i}`,
        leagueSlug: "ufc",
        updatedAt: new Date(),
      }))
    );
    const ids = await generateSitemaps();
    const fighterIds = ids.filter((e) => e.id.startsWith("fighters-"));
    expect(fighterIds).toHaveLength(3);
  });
});

// ── fighters section ──────────────────────────────────────────────────────────

describe("sitemap — fighters-0", () => {
  it("maps a fighter to a sitemap entry with absolute URL", async () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://brawliq.com");
    vi.mocked(getSitemapFighters).mockResolvedValue([FIGHTER]);
    const result = await sitemap({ id: Promise.resolve("fighters-0") });
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      url: "https://brawliq.com/ufc/fighter/conor-mcgregor",
      lastModified: DATE,
      changeFrequency: "weekly",
      priority: 0.8,
    });
  });

  it("strips trailing slash from NEXT_PUBLIC_SITE_URL", async () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://brawliq.com/");
    vi.mocked(getSitemapFighters).mockResolvedValue([FIGHTER]);
    const result = await sitemap({ id: Promise.resolve("fighters-0") });
    expect(result[0]!.url).toBe("https://brawliq.com/ufc/fighter/conor-mcgregor");
  });

  it("falls back to localhost:3000 when env var is unset", async () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "");
    vi.mocked(getSitemapFighters).mockResolvedValue([FIGHTER]);
    const result = await sitemap({ id: Promise.resolve("fighters-0") });
    expect(result[0]!.url).toContain("localhost:3000");
  });

  it("slices page 0 to first 50,000 entries", async () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://brawliq.com");
    vi.mocked(getSitemapFighters).mockResolvedValue(
      Array.from({ length: 50_001 }, (_, i) => ({
        slug: `fighter-${String(i).padStart(6, "0")}`,
        leagueSlug: "ufc",
        updatedAt: new Date(),
      }))
    );
    const result = await sitemap({ id: Promise.resolve("fighters-0") });
    expect(result).toHaveLength(50_000);
    expect(result[0]!.url).toContain("fighter-000000");
  });

  it("slices fighters-1 to the overflow entries", async () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://brawliq.com");
    vi.mocked(getSitemapFighters).mockResolvedValue(
      Array.from({ length: 50_001 }, (_, i) => ({
        slug: `fighter-${String(i).padStart(6, "0")}`,
        leagueSlug: "ufc",
        updatedAt: new Date(),
      }))
    );
    const result = await sitemap({ id: Promise.resolve("fighters-1") });
    expect(result).toHaveLength(1);
    expect(result[0]!.url).toContain("fighter-050000");
  });

  it("returns empty array for an out-of-range fighters page", async () => {
    vi.mocked(getSitemapFighters).mockResolvedValue([FIGHTER]);
    const result = await sitemap({ id: Promise.resolve("fighters-99") });
    expect(result).toHaveLength(0);
  });
});

// ── events-0 section ─────────────────────────────────────────────────────────

describe("sitemap — events-0", () => {
  it("maps an event entry with correct URL structure and priority 0.7", async () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://brawliq.com");
    vi.mocked(getSitemapEvents).mockResolvedValue([EVENT]);
    const result = await sitemap({ id: Promise.resolve("events-0") });
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      url: "https://brawliq.com/ufc/event/ufc-300",
      lastModified: DATE,
      changeFrequency: "weekly",
      priority: 0.7,
    });
  });

  it("returns empty array when there are no events", async () => {
    vi.mocked(getSitemapEvents).mockResolvedValue([]);
    const result = await sitemap({ id: Promise.resolve("events-0") });
    expect(result).toHaveLength(0);
  });
});

// ── fights-0 section ─────────────────────────────────────────────────────────

describe("sitemap — fights-0", () => {
  it("constructs fight URL as /league/fight/eventSlug/aSlug-vs-bSlug", async () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://brawliq.com");
    vi.mocked(getSitemapFights).mockResolvedValue([FIGHT]);
    const result = await sitemap({ id: Promise.resolve("fights-0") });
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      url: "https://brawliq.com/ufc/fight/ufc-300/alex-pereira-vs-jiri-prochazka",
      lastModified: DATE,
      changeFrequency: "weekly",
      priority: 0.6,
    });
  });

  it("returns empty array when there are no fights", async () => {
    vi.mocked(getSitemapFights).mockResolvedValue([]);
    const result = await sitemap({ id: Promise.resolve("fights-0") });
    expect(result).toHaveLength(0);
  });
});

// ── weight-classes section ────────────────────────────────────────────────────

describe("sitemap — weight-classes", () => {
  it("constructs weight-class filter URL with encoded weightClass query param", async () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://brawliq.com");
    vi.mocked(getSitemapWeightClasses).mockResolvedValue([WEIGHT_CLASS]);
    const result = await sitemap({ id: Promise.resolve("weight-classes") });
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      url: "https://brawliq.com/ufc/fighter?weightClass=Light%20Heavyweight",
      changeFrequency: "weekly",
      priority: 0.5,
    });
  });

  it("percent-encodes special characters in weight class name", async () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://brawliq.com");
    vi.mocked(getSitemapWeightClasses).mockResolvedValue([
      { weightClass: "Super Welterweight (154)", leagueSlug: "ufc" },
    ]);
    const result = await sitemap({ id: Promise.resolve("weight-classes") });
    expect(result[0]!.url).toContain("Super%20Welterweight%20(154)");
  });

  it("returns empty array when there are no weight classes", async () => {
    vi.mocked(getSitemapWeightClasses).mockResolvedValue([]);
    const result = await sitemap({ id: Promise.resolve("weight-classes") });
    expect(result).toHaveLength(0);
  });
});

// ── rankings section ──────────────────────────────────────────────────────────

describe("sitemap — rankings", () => {
  it("constructs one rankings URL per league, dynamically enumerated", async () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://brawliq.com");
    vi.mocked(getSitemapLeagues).mockResolvedValue(["ufc", "bellator"]);
    const result = await sitemap({ id: Promise.resolve("rankings") });
    expect(result).toEqual([
      {
        url: "https://brawliq.com/ufc/rankings",
        changeFrequency: "daily",
        priority: 0.6,
      },
      {
        url: "https://brawliq.com/bellator/rankings",
        changeFrequency: "daily",
        priority: 0.6,
      },
    ]);
  });

  it("returns empty array when there are no leagues", async () => {
    vi.mocked(getSitemapLeagues).mockResolvedValue([]);
    const result = await sitemap({ id: Promise.resolve("rankings") });
    expect(result).toHaveLength(0);
  });
});

// ── unknown section ───────────────────────────────────────────────────────────

describe("sitemap — unknown section", () => {
  it("returns empty array for an unrecognized id", async () => {
    const result = await sitemap({ id: Promise.resolve("unknown-99") });
    expect(result).toHaveLength(0);
  });
});

// ── static policy pages (Story 5.10) ──────────────────────────────────────────

describe("sitemap — static (/privacy, /terms)", () => {
  it("lists the policy pages only when the legal facts are real; an empty list while they are pending", async () => {
    const { LEGAL_READY } = await import("@/app/lib/legal/legal");
    const entries = await sitemap({ id: Promise.resolve("static") });
    if (LEGAL_READY) {
      expect(entries.map((e) => new URL(e.url).pathname)).toEqual(["/privacy", "/terms"]);
    } else {
      expect(entries).toEqual([]);
    }
  });
});
