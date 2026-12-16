import { render, screen } from "@testing-library/react";
import { axe } from "vitest-axe";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  getCurrentUserId: vi.fn(),
  getFollowsList: vi.fn(),
  redirect: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/app/lib/auth/user", () => ({ getCurrentUserId: m.getCurrentUserId }));
vi.mock("next/navigation", () => ({ redirect: m.redirect }));
vi.mock("@/app/lib/db/queries/follows-list", () => ({ getFollowsList: m.getFollowsList }));
vi.mock("@/app/components/atomic/FollowButton", () => ({
  FollowButton: ({ name }: { name: string }) => <button type="button">{`Unfollow ${name}`}</button>,
}));

import { FollowsContent } from "./FollowsContent";

const USER = "123e4567-e89b-12d3-a456-426614174000";
const EMPTY = { fighters: [], fights: [], events: [], orphanCount: 0 };

beforeEach(() => {
  vi.clearAllMocks();
  // Next's redirect() throws to abort rendering.
  m.redirect.mockImplementation((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  });
});

describe("FollowsContent", () => {
  it("redirects a signed-out visitor to sign-in with next=/follows and never reads follows", async () => {
    m.getCurrentUserId.mockResolvedValue(null);
    await expect(FollowsContent()).rejects.toThrow("NEXT_REDIRECT:/auth/signin?next=%2Ffollows");
    expect(m.getFollowsList).not.toHaveBeenCalled();
  });

  it("shows the shared warm empty state when the user follows nothing", async () => {
    m.getCurrentUserId.mockResolvedValue(USER);
    m.getFollowsList.mockResolvedValue(EMPTY);
    const { container } = render(await FollowsContent());
    expect(screen.getByText(/You're not following anyone yet/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Browse fighters" })).toHaveAttribute(
      "href",
      "/ufc/fighter"
    );
    expect(await axe(container)).toHaveNoViolations();
  });

  it("shows the empty state when every follow is an orphan", async () => {
    m.getCurrentUserId.mockResolvedValue(USER);
    m.getFollowsList.mockResolvedValue({ ...EMPTY, orphanCount: 4 });
    const { container } = render(await FollowsContent());
    expect(screen.getByText(/You're not following anyone yet/)).toBeInTheDocument();
    expect(screen.getByText("4 follows point to things that no longer exist.")).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });

  it("renders the grouped list for a user with follows", async () => {
    m.getCurrentUserId.mockResolvedValue(USER);
    m.getFollowsList.mockResolvedValue({
      ...EMPTY,
      fighters: [{ id: "f1", slug: "jon-jones", fullName: "Jon Jones", leagueSlug: "ufc" }],
    });
    render(await FollowsContent());
    expect(m.getFollowsList).toHaveBeenCalledWith(USER);
    expect(screen.getByRole("heading", { level: 2, name: "Fighters" })).toBeInTheDocument();
    expect(screen.queryByText(/not following anyone/)).not.toBeInTheDocument();
  });

  it("renders a calm error line (not a thrown page) when the read fails", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    m.getCurrentUserId.mockResolvedValue(USER);
    m.getFollowsList.mockRejectedValue(new Error("db down"));
    const { container } = render(await FollowsContent());
    expect(screen.getByText(/couldn't load your follows/)).toBeInTheDocument();
    expect(spy).toHaveBeenCalled();
    expect(await axe(container)).toHaveNoViolations();
    spy.mockRestore();
  });
});
