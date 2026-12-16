import { render, screen, within } from "@testing-library/react";
import { axe } from "vitest-axe";
import { describe, expect, it, vi } from "vitest";

// The real FollowButton pulls in Server Actions + sonner; it has its own tests (5.4).
vi.mock("@/app/components/atomic/FollowButton", () => ({
  FollowButton: (p: {
    targetType: string;
    targetId: string;
    name: string;
    initialFollowing: boolean;
    isSignedIn: boolean;
    nextPath: string;
  }) => (
    <button type="button" data-testid={`follow-${p.targetType}-${p.targetId}`}>
      {`Unfollow ${p.name}`}
    </button>
  ),
}));

import type { FollowsList } from "@/app/lib/db/queries/follows-list";

import { FollowsViewTemplate, FollowsViewTemplateSkeleton } from "./FollowsViewTemplate";

const FULL: FollowsList = {
  fighters: [{ id: "f1", slug: "jon-jones", fullName: "Jon Jones", leagueSlug: "ufc" }],
  fights: [
    {
      id: "x1",
      leagueSlug: "ufc",
      eventSlug: "ufc-300",
      eventName: "UFC 300",
      fighterA: { name: "Alpha", slug: "alpha" },
      fighterB: { name: "Bravo", slug: "bravo" },
    },
  ],
  events: [{ id: "e1", slug: "ufc-300", name: "UFC 300", eventDate: null, leagueSlug: "ufc" }],
  orphanCount: 0,
};

describe("FollowsViewTemplate", () => {
  it("groups follows by type under h2 headings, in lists, linking to each target", () => {
    render(<FollowsViewTemplate list={FULL} />);
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual([
      "Fighters",
      "Fights",
      "Events",
    ]);
    expect(screen.getAllByRole("list")).toHaveLength(3);
    expect(screen.getByRole("link", { name: "Jon Jones" })).toHaveAttribute(
      "href",
      "/ufc/fighter/jon-jones"
    );
    expect(screen.getByRole("link", { name: /Alpha vs\. Bravo/ })).toHaveAttribute(
      "href",
      "/ufc/fight/ufc-300/alpha-vs-bravo"
    );
    expect(screen.getByRole("link", { name: "UFC 300" })).toHaveAttribute(
      "href",
      "/ufc/event/ufc-300"
    );
  });

  it("gives every row an unfollow control for the right target", () => {
    render(<FollowsViewTemplate list={FULL} />);
    expect(screen.getByTestId("follow-fighter-f1")).toHaveTextContent("Unfollow Jon Jones");
    expect(screen.getByTestId("follow-fight-x1")).toHaveTextContent("Unfollow Alpha vs. Bravo");
    expect(screen.getByTestId("follow-event-e1")).toHaveTextContent("Unfollow UFC 300");
  });

  it("omits empty groups (no empty headings)", () => {
    render(<FollowsViewTemplate list={{ ...FULL, fighters: [], fights: [] }} />);
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual([
      "Events",
    ]);
  });

  it.each([
    [1, "1 follow points to something that no longer exists."],
    [3, "3 follows point to things that no longer exist."],
  ])("mentions %i orphaned follow(s) without listing them", (n, copy) => {
    render(<FollowsViewTemplate list={{ ...FULL, orphanCount: n }} />);
    expect(screen.getByText(copy)).toBeInTheDocument();
  });

  it("shows no orphan notice when there are none", () => {
    render(<FollowsViewTemplate list={FULL} />);
    expect(screen.queryByText(/no longer exist/)).not.toBeInTheDocument();
  });

  it("passes axe (full, single group, with orphan notice)", async () => {
    const a = render(<FollowsViewTemplate list={FULL} />);
    expect(await axe(a.container)).toHaveNoViolations();
    a.unmount();
    const b = render(<FollowsViewTemplate list={{ ...FULL, fighters: [], fights: [] }} />);
    expect(await axe(b.container)).toHaveNoViolations();
    b.unmount();
    const c = render(<FollowsViewTemplate list={{ ...FULL, orphanCount: 2 }} />);
    expect(await axe(c.container)).toHaveNoViolations();
  });
});

describe("FollowsViewTemplateSkeleton", () => {
  it("is hidden from assistive tech and passes axe", async () => {
    const { container } = render(<FollowsViewTemplateSkeleton />);
    expect(container.firstElementChild).toHaveAttribute("aria-hidden", "true");
    expect(within(container).queryAllByRole("link")).toHaveLength(0);
    expect(await axe(container)).toHaveNoViolations();
  });
});
