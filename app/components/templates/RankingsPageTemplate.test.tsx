import { render, screen } from "@testing-library/react";
import { axe } from "vitest-axe";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/ufc/rankings",
  useRouter: () => ({ replace: vi.fn() }),
}));

import { RankingsPageTemplate, RankingsPageTemplateSkeleton } from "./RankingsPageTemplate";
import type { RankedFighter } from "@/app/lib/db/queries/rankings";

function makeFighter(over: Partial<RankedFighter> = {}): RankedFighter {
  return {
    rank: 1,
    fighterId: "fighter-1",
    slug: "fighter-one",
    fullName: "Fighter One",
    rating: 1600,
    record: { wins: 10, losses: 1, draws: 0 },
    lastFoughtAt: new Date("2026-06-01"),
    weightClass: "Lightweight",
    isChampion: false,
    ...over,
  };
}

const FIGHTERS: RankedFighter[] = [
  makeFighter(),
  makeFighter({ rank: 2, fighterId: "fighter-2", slug: "fighter-two", fullName: "Fighter Two" }),
];

describe("RankingsPageTemplate", () => {
  it("renders the h1 with the league name", () => {
    render(
      <RankingsPageTemplate
        league="ufc"
        fighters={FIGHTERS}
        weightClasses={["Lightweight"]}
        loadMoreHref={null}
      />
    );
    expect(screen.getByRole("heading", { level: 1, name: "UFC Rankings" })).toBeInTheDocument();
  });

  it("renders one row per fighter with rank, record, and rating", () => {
    const fighters = [
      makeFighter(),
      makeFighter({
        rank: 2,
        fighterId: "fighter-2",
        slug: "fighter-two",
        fullName: "Fighter Two",
        rating: 1500,
        record: { wins: 5, losses: 3, draws: 1 },
      }),
    ];
    render(
      <RankingsPageTemplate
        league="ufc"
        fighters={fighters}
        weightClasses={[]}
        loadMoreHref={null}
      />
    );
    expect(screen.getByText("Fighter One")).toBeInTheDocument();
    expect(screen.getByText("Fighter Two")).toBeInTheDocument();
    expect(screen.getByText("10-1-0")).toBeInTheDocument();
    expect(screen.getByText("5-3-1")).toBeInTheDocument();
    expect(screen.getByText("1600")).toBeInTheDocument();
    expect(screen.getByText("1500")).toBeInTheDocument();
  });

  it("links each fighter row to their fighter page", () => {
    render(
      <RankingsPageTemplate
        league="ufc"
        fighters={FIGHTERS}
        weightClasses={[]}
        loadMoreHref={null}
      />
    );
    expect(screen.getByRole("link", { name: /Fighter One/ })).toHaveAttribute(
      "href",
      "/ufc/fighter/fighter-one"
    );
  });

  it("renders fighters inside a list", () => {
    render(
      <RankingsPageTemplate
        league="ufc"
        fighters={FIGHTERS}
        weightClasses={[]}
        loadMoreHref={null}
      />
    );
    expect(screen.getByRole("list")).toBeInTheDocument();
  });

  it("renders only weight-class chips (no gender/status) via FilterChips", () => {
    render(
      <RankingsPageTemplate
        league="ufc"
        fighters={FIGHTERS}
        weightClasses={["Lightweight", "Welterweight"]}
        loadMoreHref={null}
      />
    );
    expect(screen.getByRole("button", { name: "Lightweight" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Men" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Active" })).not.toBeInTheDocument();
  });

  it("renders the empty-state message and no list when there are no ranked fighters", () => {
    render(
      <RankingsPageTemplate league="ufc" fighters={[]} weightClasses={[]} loadMoreHref={null} />
    );
    expect(screen.getByText("No ranked fighters match the selected filters.")).toBeInTheDocument();
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
  });

  it("renders a Load more link when loadMoreHref is given", () => {
    render(
      <RankingsPageTemplate
        league="ufc"
        fighters={FIGHTERS}
        weightClasses={[]}
        loadMoreHref="/ufc/rankings?cursor=50"
      />
    );
    expect(screen.getByRole("link", { name: "Load more" })).toHaveAttribute(
      "href",
      "/ufc/rankings?cursor=50"
    );
  });

  it("renders no Load more link when loadMoreHref is null", () => {
    render(
      <RankingsPageTemplate
        league="ufc"
        fighters={FIGHTERS}
        weightClasses={[]}
        loadMoreHref={null}
      />
    );
    expect(screen.queryByRole("link", { name: "Load more" })).not.toBeInTheDocument();
  });

  it("passes axe a11y for the populated state", async () => {
    const { container } = render(
      <RankingsPageTemplate
        league="ufc"
        fighters={FIGHTERS}
        weightClasses={["Lightweight"]}
        loadMoreHref="/ufc/rankings?cursor=50"
      />
    );
    expect(await axe(container)).toHaveNoViolations();
  });

  it("passes axe a11y for the empty state", async () => {
    const { container } = render(
      <RankingsPageTemplate league="ufc" fighters={[]} weightClasses={[]} loadMoreHref={null} />
    );
    expect(await axe(container)).toHaveNoViolations();
  });

  describe("champion badge (Story 7.5, Decision 4/Task 9)", () => {
    it("shows a visible 'Champion' badge and a 'C' rank marker for a pinned champion only", async () => {
      const fighters = [
        makeFighter({ isChampion: true, fullName: "Champ One" }),
        makeFighter({
          rank: 2,
          fighterId: "fighter-2",
          slug: "fighter-two",
          fullName: "Challenger",
        }),
      ];
      const { container } = render(
        <RankingsPageTemplate
          league="ufc"
          fighters={fighters}
          weightClasses={[]}
          loadMoreHref={null}
        />
      );
      expect(screen.getByText("Champion")).toBeInTheDocument();
      expect(screen.getByText("C")).toBeInTheDocument();
      // the non-champion row still shows its plain numeric rank, no badge
      expect(screen.getByText("2")).toBeInTheDocument();
      expect(screen.getAllByText("Champion")).toHaveLength(1);
      expect(await axe(container)).toHaveNoViolations();
    });

    it("never shows the badge or 'C' marker when no fighter is pinned", () => {
      render(
        <RankingsPageTemplate
          league="ufc"
          fighters={FIGHTERS}
          weightClasses={[]}
          loadMoreHref={null}
        />
      );
      expect(screen.queryByText("Champion")).not.toBeInTheDocument();
      expect(screen.queryByText("C")).not.toBeInTheDocument();
    });
  });
});

describe("RankingsPageTemplateSkeleton", () => {
  it("renders without crashing and is aria-hidden", () => {
    const { container } = render(<RankingsPageTemplateSkeleton />);
    const root = container.firstChild as HTMLElement;
    expect(root).toHaveAttribute("aria-hidden", "true");
  });

  it("has no axe violations", async () => {
    const { container } = render(<RankingsPageTemplateSkeleton />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
