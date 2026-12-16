import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  getUpcomingBouts: vi.fn(),
  getRecentResults: vi.fn(),
  getThisWeekEvents: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/app/lib/db/queries/home", () => ({
  getUpcomingBouts: m.getUpcomingBouts,
  getRecentResults: m.getRecentResults,
  getThisWeekEvents: m.getThisWeekEvents,
}));

import { RecentResultsSection, ThisWeekSection, UpcomingBoutsSection } from "./sections";

const targets = { fighterIds: ["f1"], fightIds: [], eventIds: [] };

const EVENT = { id: "e1", slug: "ufc-300", name: "UFC 300", eventDate: null, location: null };
const BOUT = {
  fight: {
    id: "fi1",
    status: "scheduled",
    fighterAId: "fa",
    fighterBId: "fb",
    weightClass: "Lightweight",
    winnerId: null,
    method: null,
    endRound: null,
  },
  fighterA: { id: "fa", fullName: "Fighter A", slug: "fighter-a" },
  fighterB: { id: "fb", fullName: "Fighter B", slug: "fighter-b" },
  prediction: null,
  outcome: null,
  event: EVENT,
  leagueSlug: "ufc",
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("UpcomingBoutsSection", () => {
  it("renders bout cards", async () => {
    m.getUpcomingBouts.mockResolvedValue([BOUT]);
    render(await UpcomingBoutsSection({ targets }));
    expect(screen.getByRole("link", { name: "Fighter A" })).toBeInTheDocument();
    expect(m.getUpcomingBouts).toHaveBeenCalledWith(targets);
  });

  it("renders the section-empty line when there are none", async () => {
    m.getUpcomingBouts.mockResolvedValue([]);
    render(await UpcomingBoutsSection({ targets }));
    expect(screen.getByText("No upcoming bouts for the fighters you follow.")).toBeInTheDocument();
  });

  it("a failing query renders a calm line and logs, instead of throwing", async () => {
    m.getUpcomingBouts.mockRejectedValue(new Error("db down"));
    render(await UpcomingBoutsSection({ targets }));
    expect(screen.getByText("We couldn't load this section right now.")).toBeInTheDocument();
    expect(console.error).toHaveBeenCalled();
  });
});

describe("RecentResultsSection", () => {
  it("renders results, the empty line, and isolates failure", async () => {
    m.getRecentResults.mockResolvedValue([BOUT]);
    const first = render(await RecentResultsSection({ targets }));
    expect(screen.getByRole("link", { name: "Fighter A" })).toBeInTheDocument();
    first.unmount();

    m.getRecentResults.mockResolvedValue([]);
    const second = render(await RecentResultsSection({ targets }));
    expect(screen.getByText("No recent results yet.")).toBeInTheDocument();
    second.unmount();

    m.getRecentResults.mockRejectedValue(new Error("boom"));
    render(await RecentResultsSection({ targets }));
    expect(screen.getByText("We couldn't load this section right now.")).toBeInTheDocument();
  });
});

describe("ThisWeekSection", () => {
  it("renders events, the empty line, and isolates failure", async () => {
    m.getThisWeekEvents.mockResolvedValue([{ event: EVENT, leagueSlug: "ufc" }]);
    const first = render(await ThisWeekSection({ targets }));
    expect(screen.getByRole("link", { name: /UFC 300/ })).toBeInTheDocument();
    first.unmount();

    m.getThisWeekEvents.mockResolvedValue([]);
    const second = render(await ThisWeekSection({ targets }));
    expect(screen.getByText("No events this week.")).toBeInTheDocument();
    second.unmount();

    m.getThisWeekEvents.mockRejectedValue(new Error("boom"));
    render(await ThisWeekSection({ targets }));
    expect(screen.getByText("We couldn't load this section right now.")).toBeInTheDocument();
  });
});
