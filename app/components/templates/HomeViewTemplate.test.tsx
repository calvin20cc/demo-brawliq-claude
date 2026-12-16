import { render, screen, within } from "@testing-library/react";
import { axe } from "vitest-axe";
import { describe, expect, it } from "vitest";

import type { HomeEvent, HomeFight } from "@/app/lib/db/queries/home";

import {
  HomeBoutList,
  HomeEmptyState,
  HomeEventList,
  HomeSectionEmpty,
  HomeViewTemplate,
  HomeViewTemplateSkeleton,
} from "./HomeViewTemplate";

const EVENT = {
  id: "e1",
  slug: "ufc-300",
  name: "UFC 300",
  eventDate: new Date("2099-04-13T00:00:00Z"),
  location: "Las Vegas",
};
const fighter = (id: string, fullName: string, slug: string) => ({ id, fullName, slug });

function bout(over: Record<string, unknown> = {}): HomeFight {
  return {
    fight: {
      id: "fi1",
      status: "scheduled",
      fighterAId: "fa",
      fighterBId: "fb",
      weightClass: "Light Heavyweight",
      winnerId: null,
      method: null,
      endRound: null,
    },
    fighterA: fighter("fa", "Alex Pereira", "alex-pereira"),
    fighterB: fighter("fb", "Jiri Prochazka", "jiri-prochazka"),
    prediction: null,
    outcome: null,
    event: EVENT,
    leagueSlug: "ufc",
    ...over,
  } as unknown as HomeFight;
}

const homeEvent = { event: EVENT, leagueSlug: "ufc" } as unknown as HomeEvent;

describe("HomeViewTemplate", () => {
  it("renders the three sections in the fixed order: upcoming → results → this week", () => {
    render(
      <HomeViewTemplate
        upcoming={<p>upcoming body</p>}
        results={<p>results body</p>}
        thisWeek={<p>this week body</p>}
      />
    );
    const headings = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(headings).toEqual(["Upcoming for your fighters", "Recent results", "This week"]);
    // …and each body sits inside its own labelled section.
    const upcoming = screen.getByRole("region", { name: "Upcoming for your fighters" });
    expect(within(upcoming).getByText("upcoming body")).toBeInTheDocument();
    expect(
      within(screen.getByRole("region", { name: "This week" })).getByText("this week body")
    ).toBeInTheDocument();
  });

  it("passes axe", async () => {
    const { container } = render(
      <HomeViewTemplate upcoming={<p>a</p>} results={<p>b</p>} thisWeek={<p>c</p>} />
    );
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("HomeBoutList", () => {
  it("renders a FightCard per bout with a fight link built from league/event/fighter slugs", () => {
    render(<HomeBoutList bouts={[bout()]} />);
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
    expect(screen.getByRole("link", { name: "Alex Pereira" })).toHaveAttribute(
      "href",
      "/ufc/fighter/alex-pereira"
    );
    expect(
      screen.getByRole("link", { name: "View fight: Alex Pereira vs. Jiri Prochazka" })
    ).toHaveAttribute("href", "/ufc/fight/ufc-300/alex-pereira-vs-jiri-prochazka");
  });

  it("shows the result line for a completed bout", () => {
    render(
      <HomeBoutList
        bouts={[
          bout({
            fight: {
              id: "fi2",
              status: "completed",
              fighterAId: "fa",
              fighterBId: "fb",
              weightClass: "Light Heavyweight",
              winnerId: "fb",
              method: "KO",
              endRound: 2,
            },
          }),
        ]}
      />
    );
    expect(screen.getByText(/Jiri Prochazka · KO · R2/)).toBeInTheDocument();
  });

  it("passes axe", async () => {
    const { container } = render(<HomeBoutList bouts={[bout()]} />);
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("HomeEventList", () => {
  it("renders an EventCard per event linking to the league's event page", () => {
    render(<HomeEventList events={[homeEvent]} />);
    expect(screen.getByRole("link", { name: /UFC 300/ })).toHaveAttribute(
      "href",
      "/ufc/event/ufc-300"
    );
  });

  it("passes axe", async () => {
    const { container } = render(<HomeEventList events={[homeEvent]} />);
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("HomeEmptyState", () => {
  it("shows the exact warm copy and a Browse fighters CTA", () => {
    render(<HomeEmptyState />);
    expect(
      screen.getByText("You're not following anyone yet. Tap the star on any fighter to start.")
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Browse fighters" })).toHaveAttribute(
      "href",
      "/ufc/fighter"
    );
  });

  it("renders no section headings (it is an empty state, not three empty sections)", () => {
    render(<HomeEmptyState />);
    expect(screen.queryByRole("heading")).not.toBeInTheDocument();
  });

  it("passes axe", async () => {
    const { container } = render(<HomeEmptyState />);
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("HomeSectionEmpty / skeleton", () => {
  it("HomeSectionEmpty renders its message", () => {
    render(<HomeSectionEmpty>No recent results yet.</HomeSectionEmpty>);
    expect(screen.getByText("No recent results yet.")).toBeInTheDocument();
  });

  it("HomeSectionEmpty passes axe", async () => {
    const { container } = render(<HomeSectionEmpty>No recent results yet.</HomeSectionEmpty>);
    expect(await axe(container)).toHaveNoViolations();
  });

  it("the skeleton is hidden from assistive tech and passes axe", async () => {
    const { container } = render(<HomeViewTemplateSkeleton />);
    expect(container.firstElementChild).toHaveAttribute("aria-hidden", "true");
    expect(await axe(container)).toHaveNoViolations();
  });
});
