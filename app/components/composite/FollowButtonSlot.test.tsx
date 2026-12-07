import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  getCurrentUserId: vi.fn(),
  getFollowState: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/app/lib/auth/user", () => ({ getCurrentUserId: m.getCurrentUserId }));
vi.mock("@/app/lib/db/queries/follows", () => ({ getFollowState: m.getFollowState }));
vi.mock("@/app/actions/follows", () => ({ followTarget: vi.fn(), unfollowTarget: vi.fn() }));
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));

import { FollowButtonSlot } from "./FollowButtonSlot";

const USER = "123e4567-e89b-12d3-a456-426614174000";
const TARGET = "223e4567-e89b-12d3-a456-426614174000";
const props = {
  targetType: "fighter" as const,
  targetId: TARGET,
  name: "Jon Jones",
  nextPath: "/ufc/fighter/jon-jones",
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("FollowButtonSlot", () => {
  it("signed out: renders the sign-in link and never reads follow state", async () => {
    m.getCurrentUserId.mockResolvedValue(null);
    render(await FollowButtonSlot(props));
    expect(screen.getByRole("link", { name: "Sign in to follow Jon Jones" })).toBeInTheDocument();
    expect(m.getFollowState).not.toHaveBeenCalled();
  });

  it("signed in and following: renders Followed", async () => {
    m.getCurrentUserId.mockResolvedValue(USER);
    m.getFollowState.mockResolvedValue(true);
    render(await FollowButtonSlot(props));
    expect(m.getFollowState).toHaveBeenCalledWith(USER, "fighter", TARGET);
    expect(screen.getByRole("button", { name: "Unfollow Jon Jones" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
  });

  it("signed in, not following: renders Unfollowed", async () => {
    m.getCurrentUserId.mockResolvedValue(USER);
    m.getFollowState.mockResolvedValue(false);
    render(await FollowButtonSlot(props));
    expect(screen.getByRole("button", { name: "Follow Jon Jones" })).toBeInTheDocument();
  });

  it("a failed follow-state read renders the inert fallback (never guesses 'Follow') and logs", async () => {
    m.getCurrentUserId.mockResolvedValue(USER);
    m.getFollowState.mockRejectedValue(new Error("db down"));
    render(await FollowButtonSlot(props));
    expect(screen.getByTestId("follow-button-fallback")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(console.error).toHaveBeenCalled();
  });
});
