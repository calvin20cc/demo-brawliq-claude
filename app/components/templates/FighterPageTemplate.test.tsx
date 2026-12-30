import { render, screen, within } from "@testing-library/react";
import { axe } from "vitest-axe";
import { describe, expect, it, vi } from "vitest";

// next/image requires a real DOM; mock it to a plain <img> in jsdom.
vi.mock("next/image", () => ({
  default: ({
    src,
    alt,
    width,
    height,
    className,
  }: {
    src: string;
    alt: string;
    width: number;
    height: number;
    className?: string;
  }) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={alt} width={width} height={height} className={className} />
  ),
}));

// CompareWithPicker uses useRouter — stub it out so template tests stay static.
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

import { FighterPageTemplate, FighterPageTemplateSkeleton } from "./FighterPageTemplate";
import type { FighterPageData } from "@/app/lib/db/queries/fighters";
import type { FighterRatingSummary } from "@/app/lib/db/queries/rankings";

// ── Fixtures ──────────────────────────────────────────────────────────────────

const FIGHTER = {
  id: "f1",
  leagueId: "l1",
  slug: "ilia-topuria",
  fullName: "Ilia Topuria",
  nickname: "El Matador",
  isActive: true,
  stance: null,
  dataSource: "ufcstats",
  createdAt: new Date(),
  updatedAt: new Date(),
};

const OPPONENT = {
  ...FIGHTER,
  id: "f2",
  slug: "alexander-volkanovski",
  fullName: "Alexander Volkanovski",
  nickname: null,
};

const FIGHT = {
  id: "fight-1",
  leagueId: "l1",
  eventId: "e1",
  fighterAId: "f1",
  fighterBId: "f2",
  weightClass: "Featherweight",
  scheduledRounds: 5,
  boutOrder: 1,
  status: "completed" as const,
  winnerId: "f1",
  method: "KO/TKO",
  endRound: 2,
  dataSource: "ufcstats",
  createdAt: new Date(),
  updatedAt: new Date(),
};

const ROUND = {
  id: "r1",
  leagueId: "l1",
  fightId: "fight-1",
  fighterId: "f1",
  roundNumber: 1,
  sigStrikesLanded: 50,
  sigStrikesAttempted: 70,
  takedownsLanded: 1,
  takedownsAttempted: 2,
  controlTimeSeconds: 60,
  knockdowns: 1,
  dataSource: "ufcstats",
  createdAt: new Date(),
  updatedAt: new Date(),
};

const CAREER_STATS = {
  sigStrikesLanded: 150,
  sigStrikesAttempted: 200,
  takedownsLanded: 5,
  takedownsAttempted: 10,
  controlTimeSeconds: 300,
  knockdowns: 3,
};

const RATED_SUMMARY: FighterRatingSummary = {
  rating: 1620.4,
  ratedFights: 12,
  weightClass: "Featherweight",
  overallRank: 3,
  weightClassRank: 1,
  history: [
    { ratedAt: new Date("2025-01-01"), rating: 1500 },
    { ratedAt: new Date("2025-06-01"), rating: 1560 },
    { ratedAt: new Date("2025-11-01"), rating: 1620.4 },
  ],
  isChampion: false,
};

const MOCK_DATA: FighterPageData = {
  fighter: FIGHTER,
  record: { wins: 16, losses: 0, draws: 0 },
  careerStats: CAREER_STATS,
  recentFights: [{ fight: FIGHT, opponent: OPPONENT, rounds: [ROUND] }],
  rating: RATED_SUMMARY,
};

// The slot is an async server component that reads cookies/DB; render a stub that exposes its props.
vi.mock("@/app/components/composite/FollowButtonSlot", () => ({
  FollowButtonSlot: (props: {
    targetType: string;
    targetId: string;
    name: string;
    nextPath: string;
  }) => (
    <span
      data-testid="follow-slot"
      data-target-type={props.targetType}
      data-target-id={props.targetId}
      data-name={props.name}
      data-next-path={props.nextPath}
    />
  ),
}));

// ── Tests ─────────────────────────────────────────────────────────────────────

describe("FighterPageTemplate", () => {
  it("renders fighter name in the hero section", () => {
    render(<FighterPageTemplate data={MOCK_DATA} league="ufc" />);
    expect(screen.getByRole("heading", { level: 1, name: /ilia topuria/i })).toBeInTheDocument();
  });

  it("renders fighter nickname", () => {
    render(<FighterPageTemplate data={MOCK_DATA} league="ufc" />);
    expect(screen.getByText(/El Matador/)).toBeInTheDocument();
  });

  it("renders the W-L-D record", () => {
    render(<FighterPageTemplate data={MOCK_DATA} league="ufc" />);
    // Record digits appear in the hero
    const article = screen.getByRole("article");
    expect(article.textContent).toContain("16");
    expect(article.textContent).toContain("W-L-D");
  });

  it("renders the career statistics StatGrid", () => {
    render(<FighterPageTemplate data={MOCK_DATA} league="ufc" />);
    expect(screen.getByRole("table")).toBeInTheDocument();
    expect(screen.getByText("Sig. Strikes")).toBeInTheDocument();
    expect(screen.getByText("Takedowns")).toBeInTheDocument();
  });

  it("renders recent fight opponent name and round breakdown", () => {
    render(<FighterPageTemplate data={MOCK_DATA} league="ufc" />);
    expect(screen.getByText(/alexander volkanovski/i)).toBeInTheDocument();
    expect(screen.getByText(/round 1/i)).toBeInTheDocument();
  });

  it("renders a 'Compare with…' button in the hero section", () => {
    render(<FighterPageTemplate data={MOCK_DATA} league="ufc" />);
    const hero = screen.getByRole("region", { name: /fighter profile/i });
    expect(within(hero).getByRole("button", { name: /compare with/i })).toBeInTheDocument();
  });

  it("shows 'No completed fights available' when recentFights is empty", () => {
    const emptyData: FighterPageData = { ...MOCK_DATA, recentFights: [] };
    render(<FighterPageTemplate data={emptyData} league="ufc" />);
    expect(screen.getByText(/no completed fights available/i)).toBeInTheDocument();
  });

  it("does not render nickname when null", () => {
    const noNick: FighterPageData = {
      ...MOCK_DATA,
      fighter: { ...FIGHTER, nickname: null },
    };
    const { container } = render(<FighterPageTemplate data={noNick} league="ufc" />);
    expect(container.querySelector("em, i")).not.toBeInTheDocument();
    expect(container.textContent).not.toContain("El Matador");
  });

  it("renders 'No round data' for a fight with empty rounds array", () => {
    const noRounds: FighterPageData = {
      ...MOCK_DATA,
      recentFights: [{ fight: FIGHT, opponent: OPPONENT, rounds: [] }],
    };
    render(<FighterPageTemplate data={noRounds} league="ufc" />);
    expect(screen.getByText(/no round data/i)).toBeInTheDocument();
  });

  it("FighterAvatar falls back to initials (no src prop)", () => {
    render(<FighterPageTemplate data={MOCK_DATA} league="ufc" />);
    // No src on fighters table yet — initials role="img" should be present
    expect(screen.getByRole("img", { name: "Ilia Topuria" })).toBeInTheDocument();
  });

  it("has no axe accessibility violations", async () => {
    const { container } = render(<FighterPageTemplate data={MOCK_DATA} league="ufc" />);
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("champion badge (Story 7.5, Decision 4/Task 10)", () => {
  it("shows the Champion badge in the hero when isChampion is true", () => {
    const championData: FighterPageData = {
      ...MOCK_DATA,
      rating: { ...RATED_SUMMARY, isChampion: true },
    };
    render(<FighterPageTemplate data={championData} league="ufc" />);
    const hero = screen.getByRole("region", { name: /fighter profile/i });
    expect(within(hero).getByText("Champion")).toBeInTheDocument();
  });

  it("does not show the Champion badge when isChampion is false", () => {
    render(<FighterPageTemplate data={MOCK_DATA} league="ufc" />);
    const hero = screen.getByRole("region", { name: /fighter profile/i });
    expect(within(hero).queryByText("Champion")).not.toBeInTheDocument();
  });

  it("does not show the Champion badge when unrated (rating is null)", () => {
    const unrated: FighterPageData = { ...MOCK_DATA, rating: null };
    render(<FighterPageTemplate data={unrated} league="ufc" />);
    const hero = screen.getByRole("region", { name: /fighter profile/i });
    expect(within(hero).queryByText("Champion")).not.toBeInTheDocument();
  });

  it("has no axe accessibility violations when the Champion badge is shown", async () => {
    const championData: FighterPageData = {
      ...MOCK_DATA,
      rating: { ...RATED_SUMMARY, isChampion: true },
    };
    const { container } = render(<FighterPageTemplate data={championData} league="ufc" />);
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("FighterPageTemplate rating section", () => {
  it("renders rating, overall rank, weight-class rank, and a sparkline when rated", () => {
    render(<FighterPageTemplate data={MOCK_DATA} league="ufc" />);
    const section = screen.getByRole("region", { name: /pound-for-pound rating/i });
    expect(within(section).getByText("1620")).toBeInTheDocument();
    expect(within(section).getByText("#3")).toBeInTheDocument();
    expect(within(section).getByText("#1")).toBeInTheDocument();
    expect(within(section).getByRole("img")).toBeInTheDocument();
  });

  it("shows 'Not currently ranked' when rated but ineligible for a rank", () => {
    const notRanked: FighterPageData = {
      ...MOCK_DATA,
      rating: { ...RATED_SUMMARY, overallRank: null, weightClassRank: null },
    };
    render(<FighterPageTemplate data={notRanked} league="ufc" />);
    const section = screen.getByRole("region", { name: /pound-for-pound rating/i });
    expect(within(section).getByText("1620")).toBeInTheDocument();
    expect(within(section).getAllByText(/not currently ranked/i)).toHaveLength(2);
  });

  it("shows 'Unrated' and omits rating/rank/sparkline when below the rated-fights threshold", () => {
    const unrated: FighterPageData = { ...MOCK_DATA, rating: null };
    render(<FighterPageTemplate data={unrated} league="ufc" />);
    const section = screen.getByRole("region", { name: /pound-for-pound rating/i });
    expect(within(section).getByText(/unrated/i)).toBeInTheDocument();
    expect(within(section).queryByText("1620")).not.toBeInTheDocument();
    expect(within(section).queryByRole("img", { name: /rating history/i })).not.toBeInTheDocument();
  });

  it("has no axe accessibility violations in the 'not currently ranked' state", async () => {
    const notRanked: FighterPageData = {
      ...MOCK_DATA,
      rating: { ...RATED_SUMMARY, overallRank: null, weightClassRank: null },
    };
    const { container } = render(<FighterPageTemplate data={notRanked} league="ufc" />);
    expect(await axe(container)).toHaveNoViolations();
  });

  it("has no axe accessibility violations in the 'Unrated' state", async () => {
    const unrated: FighterPageData = { ...MOCK_DATA, rating: null };
    const { container } = render(<FighterPageTemplate data={unrated} league="ufc" />);
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("FighterPageTemplateSkeleton", () => {
  it("renders without crashing", () => {
    const { container } = render(<FighterPageTemplateSkeleton />);
    expect(container.firstChild).toBeTruthy();
  });

  it("is hidden from assistive technology (aria-hidden)", () => {
    const { container } = render(<FighterPageTemplateSkeleton />);
    expect(container.querySelector("[aria-hidden='true']")).toBeInTheDocument();
  });

  it("contains animate-pulse skeleton blocks", () => {
    const { container } = render(<FighterPageTemplateSkeleton />);
    expect(container.querySelector(".animate-pulse")).toBeInTheDocument();
  });
});

describe("FighterPageTemplate follow button", () => {
  it("renders the FollowButton slot for the fighter with a return path to this page", () => {
    render(<FighterPageTemplate data={MOCK_DATA} league="ufc" />);
    const slot = screen.getByTestId("follow-slot");
    expect(slot).toHaveAttribute("data-target-type", "fighter");
    expect(slot).toHaveAttribute("data-target-id", FIGHTER.id);
    expect(slot).toHaveAttribute("data-name", FIGHTER.fullName);
    expect(slot).toHaveAttribute("data-next-path", `/ufc/fighter/${FIGHTER.slug}`);
  });
});
