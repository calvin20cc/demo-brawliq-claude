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

import { EventPageTemplate, EventPageTemplateSkeleton } from "./EventPageTemplate";
import type { EventPageData } from "@/app/lib/db/queries/events";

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

const FIGHT = {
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

const DATA: EventPageData = {
  event: EVENT,
  fights: [
    { fight: FIGHT, fighterA: FIGHTER_A, fighterB: FIGHTER_B, prediction: null, outcome: null },
  ],
  league: LEAGUE,
};

const EMPTY_DATA: EventPageData = { ...DATA, fights: [] };

const PREDICTION = {
  probFighterA: 0.65,
  confident: true,
  oneLine: "Pereira's striking volume tips the scales.",
  modelVersion: "1.0.0",
  calibrationBucket: "0.60-0.70",
  generatedAt: new Date("2026-09-01T00:00:00Z"),
};

const DATA_WITH_PREDICTION: EventPageData = {
  ...DATA,
  fights: [
    {
      fight: FIGHT,
      fighterA: FIGHTER_A,
      fighterB: FIGHTER_B,
      prediction: PREDICTION,
      outcome: null,
    },
  ],
};

const FIGHTER_C = { ...FIGHTER_A, id: "fc", slug: "fighter-c", fullName: "Fighter C" };
const FIGHTER_D = { ...FIGHTER_B, id: "fd", slug: "fighter-d", fullName: "Fighter D" };
const FIGHTER_E = { ...FIGHTER_A, id: "fe", slug: "fighter-e", fullName: "Fighter E" };
const FIGHT_COMPLETED = { ...FIGHT, status: "completed" as const, winnerId: "fa", method: "KO" };
const FIGHT_2 = { ...FIGHT_COMPLETED, id: "fi2", fighterAId: "fc", fighterBId: "fd" };
const FIGHT_3 = { ...FIGHT_COMPLETED, id: "fi3", fighterAId: "fe", fighterBId: "fd" };

// ── Tests ─────────────────────────────────────────────────────────────────────

describe("EventPageTemplate", () => {
  it("renders event name as h1", () => {
    render(<EventPageTemplate data={DATA} />);
    expect(screen.getByRole("heading", { level: 1, name: "UFC 300" })).toBeInTheDocument();
  });

  it("renders the fight count badge", () => {
    render(<EventPageTemplate data={DATA} />);
    expect(screen.getByText("1-fight card")).toBeInTheDocument();
  });

  it("does not render fight count badge when no fights", () => {
    render(<EventPageTemplate data={EMPTY_DATA} />);
    expect(screen.queryByText(/-fight card/)).not.toBeInTheDocument();
  });

  it("renders both fighter names", () => {
    render(<EventPageTemplate data={DATA} />);
    expect(screen.getByText("Alex Pereira")).toBeInTheDocument();
    expect(screen.getByText("Jiri Prochazka")).toBeInTheDocument();
  });

  it("renders 'View fight →' link with correct href", () => {
    render(<EventPageTemplate data={DATA} />);
    const link = screen.getByRole("link", {
      name: "View fight: Alex Pereira vs. Jiri Prochazka",
    });
    expect(link).toHaveAttribute("href", "/ufc/fight/ufc-300/alex-pereira-vs-jiri-prochazka");
  });

  it("shows empty state message when no fights", () => {
    render(<EventPageTemplate data={EMPTY_DATA} />);
    expect(screen.getByText(/no fights have been announced yet/i)).toBeInTheDocument();
  });

  it("renders weight class in each fight card", () => {
    render(<EventPageTemplate data={DATA} />);
    expect(screen.getByText(/light heavyweight/i)).toBeInTheDocument();
  });

  it("renders placeholder prediction treatment when no prediction exists (regression)", () => {
    render(<EventPageTemplate data={DATA} />);
    expect(
      screen.getByRole("img", { name: "Prediction coming with the ML rollout." })
    ).toBeInTheDocument();
  });

  it("renders normalized prediction data flowing from events.ts through FightCard", () => {
    render(<EventPageTemplate data={DATA_WITH_PREDICTION} />);
    expect(
      screen.getByRole("img", { name: "BrawlIQ favors Alex Pereira with 65% probability." })
    ).toBeInTheDocument();
    expect(screen.getByText("Pereira's striking volume tips the scales.")).toBeInTheDocument();
  });

  // ── Roll-up tally (Story 4.9) ──────────────────────────────────────────────

  it("does not render a roll-up tally when there are zero graded fights", () => {
    render(<EventPageTemplate data={DATA_WITH_PREDICTION} />);
    expect(screen.queryByText(/BrawlIQ went/)).not.toBeInTheDocument();
  });

  it("does not render the 'See full accuracy' link when there are zero graded fights", () => {
    render(<EventPageTemplate data={DATA_WITH_PREDICTION} />);
    expect(screen.queryByRole("link", { name: "See full accuracy →" })).not.toBeInTheDocument();
  });

  it("renders the correct fraction for a mix of graded and ungraded fights", () => {
    const data: EventPageData = {
      ...DATA,
      fights: [
        // Graded, correct: favored (fa, prob 0.65 >= 0.5) actually won.
        {
          fight: FIGHT_COMPLETED,
          fighterA: FIGHTER_A,
          fighterB: FIGHTER_B,
          prediction: PREDICTION,
          outcome: { actualWinnerId: "fa", completedAt: new Date("2026-09-05T00:00:00Z") },
        },
        // Graded, incorrect: favored (fc) did not win — fd won instead.
        {
          fight: FIGHT_2,
          fighterA: FIGHTER_C,
          fighterB: FIGHTER_D,
          prediction: PREDICTION,
          outcome: { actualWinnerId: "fd", completedAt: new Date("2026-09-05T00:00:00Z") },
        },
        // Ungraded: confident=false — excluded from the tally AND must not
        // render a won/lost marker on its own card either (Story 4.9 review fix).
        // Fighter E is unique to this fixture so its aria-label can't collide
        // with the other cards' text.
        {
          fight: FIGHT_3,
          fighterA: FIGHTER_E,
          fighterB: FIGHTER_D,
          prediction: { ...PREDICTION, confident: false },
          outcome: { actualWinnerId: "fe", completedAt: new Date("2026-09-05T00:00:00Z") },
        },
      ],
    };
    render(<EventPageTemplate data={data} />);
    expect(screen.getByText("BrawlIQ went 1/2 on this card")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "See full accuracy →" })).toHaveAttribute(
      "href",
      "/ufc/calibration"
    );
    // The confident:false fight still shows the bar (inline/result variants
    // always do), but must NOT carry a won/lost marker sentence even though a
    // real, decisive outcome exists for it.
    expect(
      screen.getByRole("img", { name: "BrawlIQ favors Fighter E with 65% probability." })
    ).toBeInTheDocument();
    expect(screen.queryByRole("img", { name: /Fighter E.*won/ })).not.toBeInTheDocument();
  });

  it("excludes a draw/no-contest (actualWinnerId null) from both numerator and denominator", () => {
    const data: EventPageData = {
      ...DATA,
      fights: [
        {
          fight: FIGHT_COMPLETED,
          fighterA: FIGHTER_A,
          fighterB: FIGHTER_B,
          prediction: PREDICTION,
          outcome: { actualWinnerId: "fa", completedAt: new Date("2026-09-05T00:00:00Z") },
        },
        {
          fight: FIGHT_2,
          fighterA: FIGHTER_C,
          fighterB: FIGHTER_D,
          prediction: PREDICTION,
          outcome: { actualWinnerId: null, completedAt: new Date("2026-09-05T00:00:00Z") },
        },
      ],
    };
    render(<EventPageTemplate data={data} />);
    expect(screen.getByText("BrawlIQ went 1/1 on this card")).toBeInTheDocument();
  });

  it("excludes a prediction generated at/after the outcome was recorded (post-hoc, not a real forecast)", () => {
    const data: EventPageData = {
      ...DATA,
      fights: [
        {
          fight: FIGHT_COMPLETED,
          fighterA: FIGHTER_A,
          fighterB: FIGHTER_B,
          prediction: { ...PREDICTION, generatedAt: new Date("2026-09-10T00:00:00Z") },
          outcome: { actualWinnerId: "fa", completedAt: new Date("2026-09-05T00:00:00Z") },
        },
      ],
    };
    render(<EventPageTemplate data={data} />);
    expect(screen.queryByText(/BrawlIQ went/)).not.toBeInTheDocument();
    expect(
      screen.getByRole("img", { name: "BrawlIQ favors Alex Pereira with 65% probability." })
    ).toBeInTheDocument();
  });

  it("excludes an outcome on a non-completed fight from the tally (defense-in-depth)", () => {
    const data: EventPageData = {
      ...DATA,
      fights: [
        {
          fight: FIGHT, // status: "scheduled"
          fighterA: FIGHTER_A,
          fighterB: FIGHTER_B,
          prediction: PREDICTION,
          outcome: { actualWinnerId: "fa", completedAt: new Date("2026-09-05T00:00:00Z") },
        },
      ],
    };
    render(<EventPageTemplate data={data} />);
    expect(screen.queryByText(/BrawlIQ went/)).not.toBeInTheDocument();
  });

  it("has no axe accessibility violations with fights", async () => {
    const { container } = render(<EventPageTemplate data={DATA} />);
    expect(await axe(container)).toHaveNoViolations();
  });

  it("has no axe accessibility violations when no fights", async () => {
    const { container } = render(<EventPageTemplate data={EMPTY_DATA} />);
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("EventPageTemplateSkeleton", () => {
  it("renders without crashing", () => {
    const { container } = render(<EventPageTemplateSkeleton />);
    expect(container.firstChild).toBeTruthy();
  });

  it("is hidden from assistive technology", () => {
    const { container } = render(<EventPageTemplateSkeleton />);
    expect(container.querySelector("[aria-hidden='true']")).toBeInTheDocument();
  });

  it("contains animate-pulse skeleton blocks", () => {
    const { container } = render(<EventPageTemplateSkeleton />);
    expect(container.querySelector(".animate-pulse")).toBeInTheDocument();
  });
});

describe("EventPageTemplate follow button", () => {
  it("renders the FollowButton slot for the event with a return path to this page", () => {
    render(<EventPageTemplate data={DATA} />);
    const slot = screen.getByTestId("follow-slot");
    expect(slot).toHaveAttribute("data-target-type", "event");
    expect(slot).toHaveAttribute("data-target-id", DATA.event.id);
    expect(slot).toHaveAttribute("data-name", DATA.event.name);
    expect(slot).toHaveAttribute("data-next-path", `/ufc/event/${DATA.event.slug}`);
  });
});
