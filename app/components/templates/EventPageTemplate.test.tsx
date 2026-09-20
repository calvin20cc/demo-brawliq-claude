import { render, screen } from "@testing-library/react";
import { axe } from "vitest-axe";
import { describe, expect, it } from "vitest";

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
  fights: [{ fight: FIGHT, fighterA: FIGHTER_A, fighterB: FIGHTER_B }],
  league: LEAGUE,
};

const EMPTY_DATA: EventPageData = { ...DATA, fights: [] };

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
