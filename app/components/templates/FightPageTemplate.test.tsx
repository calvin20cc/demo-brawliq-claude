import { render, screen } from "@testing-library/react";
import { axe } from "vitest-axe";
import { describe, expect, it, vi } from "vitest";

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

import { FightPageTemplate, FightPageTemplateSkeleton } from "./FightPageTemplate";
import type { FightPageData } from "@/app/lib/db/queries/fight";

// ── Fixtures ──────────────────────────────────────────────────────────────────

const LEAGUE = {
  id: "l1",
  slug: "ufc",
  name: "UFC",
  createdAt: new Date(),
  updatedAt: new Date(),
};
const EVENT = {
  id: "e1",
  leagueId: "l1",
  slug: "ufc-300",
  name: "UFC 300",
  eventDate: new Date("2025-04-12T23:00:00Z"),
  location: "Las Vegas, NV",
  dataSource: "ufcstats",
  createdAt: new Date(),
  updatedAt: new Date(),
};
const FIGHTER_A = {
  id: "fa",
  leagueId: "l1",
  slug: "alex-pereira",
  fullName: "Alex Pereira",
  nickname: null,
  isActive: true,
  stance: null,
  dataSource: "ufcstats",
  createdAt: new Date(),
  updatedAt: new Date(),
};
const FIGHTER_B = {
  id: "fb",
  leagueId: "l1",
  slug: "jiri-prochazka",
  fullName: "Jiri Prochazka",
  nickname: null,
  isActive: true,
  stance: null,
  dataSource: "ufcstats",
  createdAt: new Date(),
  updatedAt: new Date(),
};
const FIGHT_SCHEDULED = {
  id: "fi1",
  leagueId: "l1",
  eventId: "e1",
  fighterAId: "fa",
  fighterBId: "fb",
  weightClass: "Light Heavyweight",
  scheduledRounds: 5,
  boutOrder: 10,
  status: "scheduled" as const,
  winnerId: null,
  method: null,
  endRound: null,
  dataSource: "ufcstats",
  createdAt: new Date(),
  updatedAt: new Date(),
};
const FIGHT_COMPLETED = {
  ...FIGHT_SCHEDULED,
  status: "completed" as const,
  winnerId: "fa",
  method: "KO",
  endRound: 4,
};
const FIGHT_DRAW = {
  ...FIGHT_SCHEDULED,
  status: "completed" as const,
  winnerId: null,
  method: "Decision - Majority",
  endRound: 3,
};
const FIGHT_NC = {
  ...FIGHT_SCHEDULED,
  status: "completed" as const,
  winnerId: null,
  method: "No Contest",
  endRound: 1,
};
const FIGHT_CANCELLED = { ...FIGHT_SCHEDULED, status: "cancelled" as const };
const ZERO_STATS = {
  sigStrikesLanded: 0,
  sigStrikesAttempted: 0,
  takedownsLanded: 0,
  takedownsAttempted: 0,
  controlTimeSeconds: 0,
  knockdowns: 0,
};
const RECORD_A = { wins: 12, losses: 2, draws: 0 };
const RECORD_B = { wins: 28, losses: 9, draws: 1 };

const DATA_SCHEDULED: FightPageData = {
  fight: FIGHT_SCHEDULED,
  event: EVENT,
  league: LEAGUE,
  fighterA: {
    fighter: FIGHTER_A,
    record: RECORD_A,
    careerStats: { ...ZERO_STATS, sigStrikesLanded: 300, knockdowns: 8 },
    preFightRating: 1650,
  },
  fighterB: {
    fighter: FIGHTER_B,
    record: RECORD_B,
    careerStats: ZERO_STATS,
    preFightRating: 1500,
  },
  prediction: null,
  calibration: null,
  outcome: null,
};
const DATA_COMPLETED: FightPageData = { ...DATA_SCHEDULED, fight: FIGHT_COMPLETED };

const PREDICTION = {
  probFighterA: 0.65,
  confident: true,
  oneLine: "Pereira's striking volume tips the scales.",
  modelVersion: "1.0.0",
  calibrationBucket: "0.60-0.70",
  generatedAt: new Date("2026-09-01T00:00:00Z"),
};
const CALIBRATION = { realizedRate: 0.67, sampleSize: 88 };
const DATA_WITH_PREDICTION: FightPageData = {
  ...DATA_SCHEDULED,
  prediction: PREDICTION,
  calibration: CALIBRATION,
};
const DATA_NO_CONFIDENT_PICK: FightPageData = {
  ...DATA_SCHEDULED,
  prediction: { ...PREDICTION, confident: false },
  calibration: CALIBRATION,
};

// ── Tests ─────────────────────────────────────────────────────────────────────

describe("FightPageTemplate", () => {
  it("renders h1 containing both fighter names", () => {
    render(<FightPageTemplate data={DATA_SCHEDULED} />);
    const h1 = screen.getByRole("heading", { level: 1 });
    expect(h1).toHaveTextContent("Alex Pereira");
    expect(h1).toHaveTextContent("Jiri Prochazka");
  });

  it("renders event back-link with correct href", () => {
    render(<FightPageTemplate data={DATA_SCHEDULED} />);
    const link = screen.getByRole("link", { name: /← UFC 300/ });
    expect(link).toHaveAttribute("href", "/ufc/event/ufc-300");
  });

  it("renders fighter A profile link with correct href", () => {
    render(<FightPageTemplate data={DATA_SCHEDULED} />);
    const link = screen.getByRole("link", { name: "Alex Pereira" });
    expect(link).toHaveAttribute("href", "/ufc/fighter/alex-pereira");
  });

  it("renders fighter B profile link with correct href", () => {
    render(<FightPageTemplate data={DATA_SCHEDULED} />);
    const link = screen.getByRole("link", { name: "Jiri Prochazka" });
    expect(link).toHaveAttribute("href", "/ufc/fighter/jiri-prochazka");
  });

  it("renders records for both fighters", () => {
    render(<FightPageTemplate data={DATA_SCHEDULED} />);
    // Record appears in both FightHero (p tag) and StatGrid row — use getAllByText
    expect(screen.getAllByText("12-2-0").length).toBeGreaterThan(0);
    expect(screen.getAllByText("28-9-1").length).toBeGreaterThan(0);
  });

  it("renders weight class text", () => {
    render(<FightPageTemplate data={DATA_SCHEDULED} />);
    expect(screen.getByText(/Light Heavyweight/i)).toBeInTheDocument();
  });

  it("renders NoConfidentPick 'temporarily unavailable' when a scheduled fight has no prediction", () => {
    render(<FightPageTemplate data={DATA_SCHEDULED} />);
    expect(screen.getByText("Prediction temporarily unavailable.")).toBeInTheDocument();
    expect(
      screen.queryByText("Prediction withheld when confidence < 55%.")
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("img", { name: "Prediction coming with the ML rollout." })
    ).not.toBeInTheDocument();
  });

  it("renders the generic placeholder (not NoConfidentPick) for a cancelled fight with no prediction", () => {
    render(<FightPageTemplate data={{ ...DATA_SCHEDULED, fight: FIGHT_CANCELLED }} />);
    expect(screen.queryByText("Prediction temporarily unavailable.")).not.toBeInTheDocument();
    expect(
      screen.getByRole("img", { name: "Prediction coming with the ML rollout." })
    ).toBeInTheDocument();
  });

  it("does not render the 'last updated' kicker when there is no prediction", () => {
    render(<FightPageTemplate data={DATA_SCHEDULED} />);
    expect(screen.queryByText(/Prediction last updated/)).not.toBeInTheDocument();
  });

  it("renders a 'last updated' kicker for a scheduled fight with a prediction", () => {
    render(<FightPageTemplate data={DATA_WITH_PREDICTION} />);
    expect(screen.getByText(/Prediction last updated/)).toBeInTheDocument();
  });

  it("renders the 'last updated' kicker with a <time dateTime> element carrying the ISO timestamp", () => {
    const { container } = render(<FightPageTemplate data={DATA_WITH_PREDICTION} />);
    const timeEl = container.querySelector("time");
    expect(timeEl).not.toBeNull();
    expect(timeEl).toHaveAttribute("dateTime", PREDICTION.generatedAt.toISOString());
  });

  it("renders the 'last updated' kicker when confident is false", () => {
    render(<FightPageTemplate data={DATA_NO_CONFIDENT_PICK} />);
    expect(screen.getByText(/Prediction last updated/)).toBeInTheDocument();
  });

  it("does not render the 'last updated' kicker for a completed fight, even with a prediction", () => {
    render(<FightPageTemplate data={{ ...DATA_WITH_PREDICTION, fight: FIGHT_COMPLETED }} />);
    expect(screen.queryByText(/Prediction last updated/)).not.toBeInTheDocument();
  });

  it("passes axe a11y for the 'temporarily unavailable' state", async () => {
    const { container } = render(<FightPageTemplate data={DATA_SCHEDULED} />);
    expect(await axe(container)).toHaveNoViolations();
  });

  it("passes axe a11y for the 'last updated' kicker state", async () => {
    const { container } = render(<FightPageTemplate data={DATA_WITH_PREDICTION} />);
    expect(await axe(container)).toHaveNoViolations();
  });

  it("renders fight result when status is completed", () => {
    render(<FightPageTemplate data={DATA_COMPLETED} />);
    expect(screen.getByText(/Alex Pereira · KO · R4/)).toBeInTheDocument();
  });

  it("renders 'Draw' when completed with null winner and draw method", () => {
    render(<FightPageTemplate data={{ ...DATA_SCHEDULED, fight: FIGHT_DRAW }} />);
    expect(screen.getByText("Draw")).toBeInTheDocument();
  });

  it("renders 'No Contest' when completed with null winner and NC method", () => {
    render(<FightPageTemplate data={{ ...DATA_SCHEDULED, fight: FIGHT_NC }} />);
    expect(screen.getByText("No Contest")).toBeInTheDocument();
  });

  it("does not render result line when status is scheduled", () => {
    render(<FightPageTemplate data={DATA_SCHEDULED} />);
    expect(screen.queryByText(/KO/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Draw/)).not.toBeInTheDocument();
  });

  it("renders Career Comparison heading", () => {
    render(<FightPageTemplate data={DATA_SCHEDULED} />);
    expect(screen.getByRole("heading", { name: "Career Comparison" })).toBeInTheDocument();
  });

  it("passes axe a11y with a scheduled fight", async () => {
    const { container } = render(<FightPageTemplate data={DATA_SCHEDULED} />);
    expect(await axe(container)).toHaveNoViolations();
  });

  it("passes axe a11y with a completed fight", async () => {
    const { container } = render(<FightPageTemplate data={DATA_COMPLETED} />);
    expect(await axe(container)).toHaveNoViolations();
  });

  // ── Prediction integration ─────────────────────────────────────────────────

  it("renders PredictionBar with favored fighter name and probability when prediction present", () => {
    render(<FightPageTemplate data={DATA_WITH_PREDICTION} />);
    expect(
      screen.getByRole("img", { name: "BrawlIQ favors Alex Pereira with 65% probability." })
    ).toBeInTheDocument();
  });

  it("favors Fighter B when probFighterA < 0.5", () => {
    const data: FightPageData = {
      ...DATA_SCHEDULED,
      prediction: { ...PREDICTION, probFighterA: 0.35 },
      calibration: null,
    };
    render(<FightPageTemplate data={data} />);
    expect(
      screen.getByRole("img", { name: "BrawlIQ favors Jiri Prochazka with 65% probability." })
    ).toBeInTheDocument();
    expect(screen.getByText("Pereira's striking volume tips the scales.")).toBeInTheDocument();
    expect(screen.queryByText(/Calibration:/)).not.toBeInTheDocument();
  });

  it("renders PredictionWhy text when prediction has oneLine", () => {
    render(<FightPageTemplate data={DATA_WITH_PREDICTION} />);
    expect(screen.getByText("Pereira's striking volume tips the scales.")).toBeInTheDocument();
  });

  it("renders CalibrationLine when calibration data is present", () => {
    render(<FightPageTemplate data={DATA_WITH_PREDICTION} />);
    expect(screen.getByText("Calibration: 67% on Light Heavyweight · n=88")).toBeInTheDocument();
  });

  it("does not render PredictionWhy when oneLine is null", () => {
    const data: FightPageData = {
      ...DATA_SCHEDULED,
      prediction: { ...PREDICTION, oneLine: null },
      calibration: CALIBRATION,
    };
    render(<FightPageTemplate data={data} />);
    expect(
      screen.queryByText("Pereira's striking volume tips the scales.")
    ).not.toBeInTheDocument();
  });

  it("does not render CalibrationLine when calibration is null", () => {
    const data: FightPageData = { ...DATA_SCHEDULED, prediction: PREDICTION, calibration: null };
    render(<FightPageTemplate data={data} />);
    expect(screen.queryByText(/Calibration:/)).not.toBeInTheDocument();
  });

  it("renders NoConfidentPick text when confident=false (no bar with probability)", () => {
    render(<FightPageTemplate data={DATA_NO_CONFIDENT_PICK} />);
    expect(
      screen.getByText("BrawlIQ doesn't have a confident pick on this one.")
    ).toBeInTheDocument();
    expect(screen.queryByRole("img", { name: /BrawlIQ favors/ })).not.toBeInTheDocument();
  });

  it("does not render PredictionWhy when confident=false", () => {
    render(<FightPageTemplate data={DATA_NO_CONFIDENT_PICK} />);
    expect(
      screen.queryByText("Pereira's striking volume tips the scales.")
    ).not.toBeInTheDocument();
  });

  it("does not render CalibrationLine when confident=false", () => {
    render(<FightPageTemplate data={DATA_NO_CONFIDENT_PICK} />);
    expect(screen.queryByText(/Calibration:/)).not.toBeInTheDocument();
  });

  it("renders prediction for a completed fight", () => {
    const data: FightPageData = {
      ...DATA_COMPLETED,
      prediction: PREDICTION,
      calibration: CALIBRATION,
    };
    render(<FightPageTemplate data={data} />);
    expect(
      screen.getByRole("img", { name: "BrawlIQ favors Alex Pereira with 65% probability." })
    ).toBeInTheDocument();
    expect(screen.getByText("Pereira's striking volume tips the scales.")).toBeInTheDocument();
    expect(screen.getByText("Calibration: 67% on Light Heavyweight · n=88")).toBeInTheDocument();
  });

  it("passes axe a11y with prediction data", async () => {
    const { container } = render(<FightPageTemplate data={DATA_WITH_PREDICTION} />);
    expect(await axe(container)).toHaveNoViolations();
  });

  // ── Result-revealed integration (Story 4.9) ───────────────────────────────

  it("renders the result-variant marker (favoredWon=true) when the favored fighter won", () => {
    const data: FightPageData = {
      ...DATA_COMPLETED,
      prediction: PREDICTION, // probFighterA=0.65 >= 0.5 -> favors fighter A ("fa")
      calibration: CALIBRATION,
      outcome: { actualWinnerId: "fa", completedAt: new Date("2026-09-05T00:00:00Z") },
    };
    render(<FightPageTemplate data={data} />);
    expect(
      screen.getByRole("img", {
        name: "BrawlIQ favors Alex Pereira with 65% probability. Alex Pereira won.",
      })
    ).toBeInTheDocument();
  });

  it("renders the result-variant marker (favoredWon=false) when the non-favored fighter won", () => {
    const data: FightPageData = {
      ...DATA_COMPLETED,
      prediction: PREDICTION,
      calibration: CALIBRATION,
      outcome: { actualWinnerId: "fb", completedAt: new Date("2026-09-05T00:00:00Z") },
    };
    render(<FightPageTemplate data={data} />);
    expect(
      screen.getByRole("img", {
        name: "BrawlIQ favors Alex Pereira with 65% probability. Alex Pereira did not win.",
      })
    ).toBeInTheDocument();
  });

  it("does not render a marker when confident is false (excluded from grading)", () => {
    const data: FightPageData = {
      ...DATA_COMPLETED,
      prediction: { ...PREDICTION, confident: false },
      calibration: CALIBRATION,
      outcome: { actualWinnerId: "fa", completedAt: new Date("2026-09-05T00:00:00Z") },
    };
    render(<FightPageTemplate data={data} />);
    // "result" variant doesn't swap to NoConfidentPick (that's "large"-only),
    // so the bar still renders, but with no won/did-not-win suffix.
    expect(
      screen.getByRole("img", { name: "BrawlIQ favors Alex Pereira with 65% probability." })
    ).toBeInTheDocument();
  });

  it("does not render a marker when the prediction was generated at/after the outcome (post-hoc)", () => {
    const data: FightPageData = {
      ...DATA_COMPLETED,
      prediction: { ...PREDICTION, generatedAt: new Date("2026-09-10T00:00:00Z") },
      calibration: CALIBRATION,
      outcome: { actualWinnerId: "fa", completedAt: new Date("2026-09-05T00:00:00Z") },
    };
    render(<FightPageTemplate data={data} />);
    expect(
      screen.getByRole("img", { name: "BrawlIQ favors Alex Pereira with 65% probability." })
    ).toBeInTheDocument();
  });

  it("renders no marker sentence for a completed fight with no recorded outcome yet", () => {
    render(<FightPageTemplate data={DATA_COMPLETED} />);
    // DATA_COMPLETED has no prediction/outcome — placeholder aria-label, no "won"/"did not win" text.
    expect(
      screen.getByRole("img", { name: "Prediction coming with the ML rollout." })
    ).toBeInTheDocument();
  });

  it("keeps variant='large' semantics (no marker) for a scheduled fight with a prediction", () => {
    render(<FightPageTemplate data={DATA_WITH_PREDICTION} />);
    // No outcome on DATA_WITH_PREDICTION (scheduled fight) -> no won/did-not-win suffix.
    expect(
      screen.getByRole("img", { name: "BrawlIQ favors Alex Pereira with 65% probability." })
    ).toBeInTheDocument();
  });

  it("passes axe a11y with a result-revealed marker present", async () => {
    const data: FightPageData = {
      ...DATA_COMPLETED,
      prediction: PREDICTION,
      calibration: CALIBRATION,
      outcome: { actualWinnerId: "fa", completedAt: new Date("2026-09-05T00:00:00Z") },
    };
    const { container } = render(<FightPageTemplate data={data} />);
    expect(await axe(container)).toHaveNoViolations();
  });

  it("passes axe a11y with no-confident-pick state", async () => {
    const { container } = render(<FightPageTemplate data={DATA_NO_CONFIDENT_PICK} />);
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("FightPageTemplate prediction_view marker (Story 5.10)", () => {
  it("renders the hidden tracker marker only when a prediction exists, without changing visible output", () => {
    const withPrediction = render(<FightPageTemplate data={DATA_WITH_PREDICTION} />);
    expect(
      withPrediction.container.querySelectorAll("span[hidden][aria-hidden='true']").length
    ).toBe(1);
    withPrediction.unmount();
    const without = render(<FightPageTemplate data={DATA_SCHEDULED} />);
    expect(without.container.querySelector("span[hidden][aria-hidden='true']")).toBeNull();
  });
});

describe("FightPageTemplate pre-fight rating", () => {
  it("renders rounded pre-fight ratings for both fighters when both are rated", () => {
    render(<FightPageTemplate data={DATA_SCHEDULED} />);
    expect(screen.getByText("Pre-fight Rating")).toBeInTheDocument();
    expect(screen.getByText("1650")).toBeInTheDocument();
    expect(screen.getByText("1500")).toBeInTheDocument();
  });

  it("shows 'Unrated' for a fighter with no pre-fight rating", () => {
    const data: FightPageData = {
      ...DATA_SCHEDULED,
      fighterA: { ...DATA_SCHEDULED.fighterA, preFightRating: null },
    };
    render(<FightPageTemplate data={data} />);
    expect(screen.getByText("Unrated")).toBeInTheDocument();
    expect(screen.getByText("1500")).toBeInTheDocument();
  });

  it("shows 'Unrated' for both fighters when neither is rated", () => {
    const data: FightPageData = {
      ...DATA_SCHEDULED,
      fighterA: { ...DATA_SCHEDULED.fighterA, preFightRating: null },
      fighterB: { ...DATA_SCHEDULED.fighterB, preFightRating: null },
    };
    render(<FightPageTemplate data={data} />);
    expect(screen.getAllByText("Unrated")).toHaveLength(2);
  });

  it("passes axe a11y with an Unrated pre-fight rating", async () => {
    const data: FightPageData = {
      ...DATA_SCHEDULED,
      fighterA: { ...DATA_SCHEDULED.fighterA, preFightRating: null },
    };
    const { container } = render(<FightPageTemplate data={data} />);
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("FightPageTemplateSkeleton", () => {
  it("renders with aria-hidden on the article root", () => {
    const { container } = render(<FightPageTemplateSkeleton />);
    const article = container.querySelector("article");
    expect(article).toHaveAttribute("aria-hidden", "true");
  });

  it("renders animate-pulse elements", () => {
    const { container } = render(<FightPageTemplateSkeleton />);
    const pulseEls = container.querySelectorAll(".animate-pulse");
    expect(pulseEls.length).toBeGreaterThan(0);
  });
});

describe("FightPageTemplate follow button", () => {
  it("renders the FollowButton slot for the fight with a return path to the matchup page", () => {
    render(<FightPageTemplate data={DATA_SCHEDULED} />);
    const slot = screen.getByTestId("follow-slot");
    expect(slot).toHaveAttribute("data-target-type", "fight");
    expect(slot).toHaveAttribute("data-target-id", DATA_SCHEDULED.fight.id);
    expect(slot).toHaveAttribute("data-name", "Alex Pereira vs. Jiri Prochazka");
    expect(slot).toHaveAttribute(
      "data-next-path",
      `/ufc/fight/${DATA_SCHEDULED.event.slug}/${DATA_SCHEDULED.fighterA.fighter.slug}-vs-${DATA_SCHEDULED.fighterB.fighter.slug}`
    );
  });
});
