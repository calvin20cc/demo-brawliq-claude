import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { axe } from "vitest-axe";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  followTarget: vi.fn(),
  unfollowTarget: vi.fn(),
  toastError: vi.fn(),
  track: vi.fn(),
}));

vi.mock("@/app/actions/follows", () => ({
  followTarget: m.followTarget,
  unfollowTarget: m.unfollowTarget,
}));
vi.mock("sonner", () => ({ toast: { error: m.toastError } }));
vi.mock("@/app/lib/analytics/events", () => ({ trackFunnelEvent: m.track }));

import { FollowButton, UNDO_WINDOW_MS } from "./FollowButton";
import { FollowButtonFallback } from "./FollowButtonFallback";

const TARGET = "223e4567-e89b-12d3-a456-426614174000";

function renderButton(overrides: Partial<React.ComponentProps<typeof FollowButton>> = {}) {
  return render(
    <FollowButton
      targetType="fighter"
      targetId={TARGET}
      name="Jon Jones"
      initialFollowing={false}
      isSignedIn
      nextPath="/ufc/fighter/jon-jones"
      {...overrides}
    />
  );
}

// A promise we resolve by hand, to observe the optimistic state before the server answers.
function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

beforeEach(() => {
  vi.clearAllMocks();
  m.followTarget.mockResolvedValue({ ok: true });
  m.unfollowTarget.mockResolvedValue({ ok: true });
});
afterEach(() => {
  vi.useRealTimers();
});

describe("FollowButton — signed in", () => {
  it("renders Unfollowed: aria-pressed=false, 'Follow {name}'", () => {
    renderButton();
    const btn = screen.getByRole("button", { name: "Follow Jon Jones" });
    expect(btn).toHaveAttribute("aria-pressed", "false");
  });

  it("renders Followed when initialFollowing: aria-pressed=true, 'Unfollow {name}'", () => {
    renderButton({ initialFollowing: true });
    expect(screen.getByRole("button", { name: "Unfollow Jon Jones" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
  });

  it("flips to Followed immediately, before the server responds", async () => {
    const d = deferred<{ ok: true }>();
    m.followTarget.mockReturnValue(d.promise);
    renderButton();
    fireEvent.click(screen.getByRole("button", { name: "Follow Jon Jones" }));

    const btn = screen.getByRole("button", { name: "Unfollow Jon Jones" });
    expect(btn).toHaveAttribute("aria-pressed", "true");
    expect(btn).toHaveAttribute("aria-busy", "true");
    expect(m.followTarget).toHaveBeenCalledWith({ targetType: "fighter", targetId: TARGET });

    await act(async () => d.resolve({ ok: true }));
    expect(screen.getByRole("button", { name: "Unfollow Jon Jones" })).not.toHaveAttribute(
      "aria-busy"
    );
  });

  it("unfollows via unfollowTarget", async () => {
    renderButton({ initialFollowing: true });
    fireEvent.click(screen.getByRole("button", { name: "Unfollow Jon Jones" }));
    await waitFor(() => expect(m.unfollowTarget).toHaveBeenCalledTimes(1));
    expect(m.followTarget).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Follow Jon Jones" })).toHaveAttribute(
      "aria-pressed",
      "false"
    );
  });

  it("ignores taps while a write is pending (no double-fire)", async () => {
    const d = deferred<{ ok: true }>();
    m.followTarget.mockReturnValue(d.promise);
    renderButton();
    const btn = screen.getByRole("button", { name: "Follow Jon Jones" });
    fireEvent.click(btn);
    fireEvent.click(screen.getByRole("button", { name: "Unfollow Jon Jones" }));
    expect(m.followTarget).toHaveBeenCalledTimes(1);
    expect(m.unfollowTarget).not.toHaveBeenCalled();
    await act(async () => d.resolve({ ok: true }));
  });

  it("reverts and toasts when the action returns an error", async () => {
    m.followTarget.mockResolvedValue({ ok: false, error: "failed" });
    renderButton();
    fireEvent.click(screen.getByRole("button", { name: "Follow Jon Jones" }));
    await waitFor(() => expect(m.toastError).toHaveBeenCalledTimes(1));
    expect(screen.getByRole("button", { name: "Follow Jon Jones" })).toHaveAttribute(
      "aria-pressed",
      "false"
    );
    expect(screen.queryByRole("button", { name: "Undo" })).not.toBeInTheDocument();
  });

  it("reverts and toasts when the action throws, and is usable again", async () => {
    m.followTarget.mockRejectedValueOnce(new Error("network"));
    renderButton();
    fireEvent.click(screen.getByRole("button", { name: "Follow Jon Jones" }));
    await waitFor(() => expect(m.toastError).toHaveBeenCalledTimes(1));
    expect(screen.getByRole("button", { name: "Follow Jon Jones" })).toHaveAttribute(
      "aria-pressed",
      "false"
    );
    fireEvent.click(screen.getByRole("button", { name: "Follow Jon Jones" }));
    await waitFor(() => expect(m.followTarget).toHaveBeenCalledTimes(2));
  });

  it("uses the limit-specific copy when over the follow cap", async () => {
    m.followTarget.mockResolvedValue({ ok: false, error: "limit" });
    renderButton();
    fireEvent.click(screen.getByRole("button", { name: "Follow Jon Jones" }));
    await waitFor(() => expect(m.toastError).toHaveBeenCalled());
    expect(m.toastError.mock.calls[0]![0]).toMatch(/500/);
  });

  it("shows an expired-session message on unauthenticated", async () => {
    m.followTarget.mockResolvedValue({ ok: false, error: "unauthenticated" });
    renderButton();
    fireEvent.click(screen.getByRole("button", { name: "Follow Jon Jones" }));
    await waitFor(() => expect(m.toastError).toHaveBeenCalled());
    expect(m.toastError.mock.calls[0]![0]).toMatch(/sign in/i);
  });
});

describe("FollowButton — funnel event (Story 5.10)", () => {
  it("fires first_follow only when the server reports firstFollow on a follow", async () => {
    m.followTarget.mockResolvedValue({ ok: true, firstFollow: true });
    renderButton();
    await act(async () =>
      fireEvent.click(screen.getByRole("button", { name: "Follow Jon Jones" }))
    );
    expect(m.track).toHaveBeenCalledTimes(1);
    expect(m.track).toHaveBeenCalledWith("first_follow");
  });

  it("still fires when the button unmounts while the first follow is in flight", async () => {
    const d = deferred<{ ok: true; firstFollow: true }>();
    m.followTarget.mockReturnValue(d.promise);
    const { unmount } = renderButton();
    fireEvent.click(screen.getByRole("button", { name: "Follow Jon Jones" }));
    unmount();
    await act(async () => d.resolve({ ok: true, firstFollow: true }));
    expect(m.track).toHaveBeenCalledWith("first_follow");
  });

  it("does not fire for an ordinary follow, an unfollow, or a failure", async () => {
    renderButton(); // { ok: true } — not a first follow
    await act(async () =>
      fireEvent.click(screen.getByRole("button", { name: "Follow Jon Jones" }))
    );
    expect(m.track).not.toHaveBeenCalled();

    m.unfollowTarget.mockResolvedValue({ ok: true, firstFollow: true }); // never trusted on unfollow
    await act(async () =>
      fireEvent.click(screen.getByRole("button", { name: "Unfollow Jon Jones" }))
    );
    m.followTarget.mockResolvedValue({ ok: false, error: "failed" });
    await act(async () =>
      fireEvent.click(screen.getByRole("button", { name: "Follow Jon Jones" }))
    );
    expect(m.track).not.toHaveBeenCalled();
  });
});

describe("FollowButton — inline undo", () => {
  it("offers Undo after a successful toggle, then hides it after ~5s", async () => {
    vi.useFakeTimers();
    renderButton();
    fireEvent.click(screen.getByRole("button", { name: "Follow Jon Jones" }));
    await act(async () => {});
    expect(screen.getByRole("button", { name: "Undo" })).toBeInTheDocument();

    act(() => vi.advanceTimersByTime(UNDO_WINDOW_MS - 1));
    expect(screen.getByRole("button", { name: "Undo" })).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(2));
    expect(screen.queryByRole("button", { name: "Undo" })).not.toBeInTheDocument();
  });

  it("Undo performs the inverse action and does not offer another Undo", async () => {
    renderButton();
    fireEvent.click(screen.getByRole("button", { name: "Follow Jon Jones" }));
    fireEvent.click(await screen.findByRole("button", { name: "Undo" }));
    await waitFor(() => expect(m.unfollowTarget).toHaveBeenCalledTimes(1));
    expect(screen.getByRole("button", { name: "Follow Jon Jones" })).toHaveAttribute(
      "aria-pressed",
      "false"
    );
    expect(screen.queryByRole("button", { name: "Undo" })).not.toBeInTheDocument();
  });

  it("offers Undo after an unfollow too (undo re-follows)", async () => {
    renderButton({ initialFollowing: true });
    fireEvent.click(screen.getByRole("button", { name: "Unfollow Jon Jones" }));
    fireEvent.click(await screen.findByRole("button", { name: "Undo" }));
    await waitFor(() => expect(m.followTarget).toHaveBeenCalledTimes(1));
  });

  it("announces the result in a polite live region", async () => {
    renderButton();
    fireEvent.click(screen.getByRole("button", { name: "Follow Jon Jones" }));
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent("Following Jon Jones")
    );
    expect(screen.getByRole("status")).toHaveAttribute("aria-live", "polite");
  });

  it("clears its timer on unmount (no state update after unmount)", async () => {
    vi.useFakeTimers();
    const { unmount } = renderButton();
    fireEvent.click(screen.getByRole("button", { name: "Follow Jon Jones" }));
    await act(async () => {});
    expect(vi.getTimerCount()).toBe(1); // the undo window is running
    unmount();
    expect(vi.getTimerCount()).toBe(0); // …and unmounting cancels it
  });
});

describe("FollowButton — review hardening", () => {
  it("does not start an undo timer if it unmounts while the write is in flight", async () => {
    vi.useFakeTimers();
    const d = deferred<{ ok: true }>();
    m.followTarget.mockReturnValue(d.promise);
    const { unmount } = renderButton();
    fireEvent.click(screen.getByRole("button", { name: "Follow Jon Jones" }));
    unmount();
    await act(async () => d.resolve({ ok: true }));
    expect(vi.getTimerCount()).toBe(0);
  });

  it("follows a changed initialFollowing prop (e.g. after a router refresh)", () => {
    const { rerender } = renderButton({ initialFollowing: false });
    expect(screen.getByRole("button", { name: "Follow Jon Jones" })).toHaveAttribute(
      "aria-pressed",
      "false"
    );
    rerender(
      <FollowButton
        targetType="fighter"
        targetId={TARGET}
        name="Jon Jones"
        initialFollowing
        isSignedIn
        nextPath="/ufc/fighter/jon-jones"
      />
    );
    expect(screen.getByRole("button", { name: "Unfollow Jon Jones" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
  });

  it("does not override an in-flight optimistic state when the prop changes", async () => {
    const d = deferred<{ ok: true }>();
    m.followTarget.mockReturnValue(d.promise);
    const { rerender } = renderButton({ initialFollowing: false });
    fireEvent.click(screen.getByRole("button", { name: "Follow Jon Jones" }));
    rerender(
      <FollowButton
        targetType="fighter"
        targetId={TARGET}
        name="Jon Jones"
        initialFollowing={false}
        isSignedIn
        nextPath="/x"
      />
    );
    expect(screen.getByRole("button", { name: "Unfollow Jon Jones" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    await act(async () => d.resolve({ ok: true }));
  });

  it("clears the live region when a new toggle starts and leaves it empty after a failure", async () => {
    renderButton();
    fireEvent.click(screen.getByRole("button", { name: "Follow Jon Jones" }));
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent("Following Jon Jones")
    );
    m.unfollowTarget.mockResolvedValue({ ok: false, error: "failed" });
    fireEvent.click(screen.getByRole("button", { name: "Unfollow Jon Jones" }));
    await waitFor(() => expect(m.toastError).toHaveBeenCalled());
    expect(screen.getByRole("status")).toHaveTextContent("");
  });

  it("moves focus back to the star when Undo is activated", async () => {
    renderButton();
    fireEvent.click(screen.getByRole("button", { name: "Follow Jon Jones" }));
    const undo = await screen.findByRole("button", { name: "Undo" });
    undo.focus();
    fireEvent.click(undo);
    await waitFor(() => expect(m.unfollowTarget).toHaveBeenCalled());
    expect(screen.getByRole("button", { name: "Follow Jon Jones" })).toHaveFocus();
  });

  it("moves focus to the star instead of dropping it when the focused Undo times out", async () => {
    vi.useFakeTimers();
    renderButton();
    fireEvent.click(screen.getByRole("button", { name: "Follow Jon Jones" }));
    await act(async () => {});
    screen.getByRole("button", { name: "Undo" }).focus();
    act(() => vi.advanceTimersByTime(UNDO_WINDOW_MS + 1));
    expect(screen.queryByRole("button", { name: "Undo" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Unfollow Jon Jones" })).toHaveFocus();
  });

  it("switches to the sign-in link after an unauthenticated result (no endless retry)", async () => {
    m.followTarget.mockResolvedValue({ ok: false, error: "unauthenticated" });
    renderButton({ nextPath: "/ufc/event/ufc-300" });
    fireEvent.click(screen.getByRole("button", { name: "Follow Jon Jones" }));
    const link = await screen.findByRole("link", { name: "Sign in to follow Jon Jones" });
    expect(link).toHaveAttribute("href", "/auth/signin?next=%2Fufc%2Fevent%2Fufc-300");
    expect(screen.queryByRole("button", { name: /follow/i })).not.toBeInTheDocument();
  });
});

describe("FollowButton — signed out", () => {
  it("renders a sign-in link carrying the encoded return path, and calls no action", () => {
    renderButton({ isSignedIn: false, nextPath: "/ufc/fight/ufc-300/a-vs-b?x=1" });
    const link = screen.getByRole("link", { name: "Sign in to follow Jon Jones" });
    expect(link).toHaveAttribute(
      "href",
      `/auth/signin?next=${encodeURIComponent("/ufc/fight/ufc-300/a-vs-b?x=1")}`
    );
    fireEvent.click(link);
    expect(m.followTarget).not.toHaveBeenCalled();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});

describe("FollowButtonFallback", () => {
  it("is hidden from assistive tech and not interactive", () => {
    render(<FollowButtonFallback />);
    expect(screen.getByTestId("follow-button-fallback")).toHaveAttribute("aria-hidden", "true");
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});

describe("FollowButton — accessibility (axe)", () => {
  it("unfollowed", async () => {
    const { container } = renderButton();
    expect(await axe(container)).toHaveNoViolations();
  });

  it("followed", async () => {
    const { container } = renderButton({ initialFollowing: true });
    expect(await axe(container)).toHaveNoViolations();
  });

  it("toggling (pending)", async () => {
    m.followTarget.mockReturnValue(new Promise(() => {}));
    const { container } = renderButton();
    fireEvent.click(screen.getByRole("button", { name: "Follow Jon Jones" }));
    expect(await axe(container)).toHaveNoViolations();
  });

  it("undo visible", async () => {
    const { container } = renderButton();
    fireEvent.click(screen.getByRole("button", { name: "Follow Jon Jones" }));
    await screen.findByRole("button", { name: "Undo" });
    expect(await axe(container)).toHaveNoViolations();
  });

  it("error (reverted)", async () => {
    m.followTarget.mockResolvedValue({ ok: false, error: "failed" });
    const { container } = renderButton();
    fireEvent.click(screen.getByRole("button", { name: "Follow Jon Jones" }));
    await waitFor(() => expect(m.toastError).toHaveBeenCalled());
    expect(await axe(container)).toHaveNoViolations();
  });

  it("signed out", async () => {
    const { container } = renderButton({ isSignedIn: false });
    expect(await axe(container)).toHaveNoViolations();
  });
});
