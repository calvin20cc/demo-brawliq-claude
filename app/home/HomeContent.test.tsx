import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  getCurrentUserId: vi.fn(),
  getFollowedTargets: vi.fn(),
  redirect: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/app/lib/auth/user", () => ({ getCurrentUserId: m.getCurrentUserId }));
vi.mock("next/navigation", () => ({ redirect: m.redirect }));
vi.mock("@/app/lib/db/queries/home", () => ({
  getFollowedTargets: m.getFollowedTargets,
  hasFollowedParticipants: (t: { fighterIds: unknown[]; fightIds: unknown[] }) =>
    t.fighterIds.length + t.fightIds.length > 0,
}));
// The sections are covered in sections.test.tsx; stub them to observe wiring only.
vi.mock("./sections", () => ({
  UpcomingBoutsSection: () => <p>upcoming-stub</p>,
  RecentResultsSection: () => <p>results-stub</p>,
  ThisWeekSection: () => <p>week-stub</p>,
}));

import { HomeContent } from "./HomeContent";

const USER = "123e4567-e89b-12d3-a456-426614174000";

beforeEach(() => {
  vi.clearAllMocks();
  // Next's redirect() throws to abort rendering.
  m.redirect.mockImplementation((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  });
});

describe("HomeContent", () => {
  it("redirects a signed-out visitor to sign-in with next=/home and never reads follows", async () => {
    m.getCurrentUserId.mockResolvedValue(null);
    await expect(HomeContent()).rejects.toThrow("NEXT_REDIRECT:/auth/signin?next=%2Fhome");
    expect(m.getFollowedTargets).not.toHaveBeenCalled();
  });

  it("shows the empty state (and no sections) when the user follows nothing", async () => {
    m.getCurrentUserId.mockResolvedValue(USER);
    m.getFollowedTargets.mockResolvedValue({ fighterIds: [], fightIds: [], eventIds: [] });
    render(await HomeContent());
    expect(screen.getByText(/You're not following anyone yet/)).toBeInTheDocument();
    expect(screen.queryByText("upcoming-stub")).not.toBeInTheDocument();
  });

  it("shows the empty state for an event-only follower", async () => {
    m.getCurrentUserId.mockResolvedValue(USER);
    m.getFollowedTargets.mockResolvedValue({ fighterIds: [], fightIds: [], eventIds: ["e1"] });
    render(await HomeContent());
    expect(screen.getByText(/You're not following anyone yet/)).toBeInTheDocument();
    expect(screen.queryByText("upcoming-stub")).not.toBeInTheDocument();
  });

  it("renders a calm error line (not a thrown page) when the follows read fails", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    m.getCurrentUserId.mockResolvedValue(USER);
    m.getFollowedTargets.mockRejectedValue(new Error("db down"));
    render(await HomeContent());
    expect(screen.getByText(/couldn't load your follows/)).toBeInTheDocument();
    expect(screen.queryByText("upcoming-stub")).not.toBeInTheDocument();
    spy.mockRestore();
  });

  it("renders the three sections when the user follows a fighter", async () => {
    m.getCurrentUserId.mockResolvedValue(USER);
    m.getFollowedTargets.mockResolvedValue({ fighterIds: ["f1"], fightIds: [], eventIds: [] });
    render(await HomeContent());
    expect(m.getFollowedTargets).toHaveBeenCalledWith(USER);
    expect(screen.getByText("upcoming-stub")).toBeInTheDocument();
    expect(screen.getByText("results-stub")).toBeInTheDocument();
    expect(screen.getByText("week-stub")).toBeInTheDocument();
    expect(screen.queryByText(/not following anyone/)).not.toBeInTheDocument();
  });
});
