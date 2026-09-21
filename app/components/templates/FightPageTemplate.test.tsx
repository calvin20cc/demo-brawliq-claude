import { render, screen } from "@testing-library/react";
import { axe } from "vitest-axe";
import { describe, expect, it } from "vitest";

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
  method: "Draw",
  endRound: 3,
};
const FIGHT_NC = {
  ...FIGHT_SCHEDULED,
  status: "completed" as const,
  winnerId: null,
  method: "No Contest",
  endRound: 1,
};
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
  },
  fighterB: { fighter: FIGHTER_B, record: RECORD_B, careerStats: ZERO_STATS },
};
const DATA_COMPLETED: FightPageData = { ...DATA_SCHEDULED, fight: FIGHT_COMPLETED };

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

  it("renders prediction bar placeholder", () => {
    render(<FightPageTemplate data={DATA_SCHEDULED} />);
    expect(
      screen.getByRole("img", { name: "Prediction coming with the ML rollout." })
    ).toBeInTheDocument();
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
