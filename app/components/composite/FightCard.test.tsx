import { render, screen } from "@testing-library/react";
import { axe } from "vitest-axe";
import { describe, expect, it } from "vitest";

import { FightCard, FightCardSkeleton } from "./FightCard";

const FIGHTER_A = { name: "Ilia Topuria", slug: "ilia-topuria" };
const FIGHTER_B = { name: "Max Holloway", slug: "max-holloway" };
const PAST_DATE = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
const THIS_WEEK_DATE = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);

describe("FightCard", () => {
  it("renders both fighter names", () => {
    render(
      <FightCard
        fighterA={FIGHTER_A}
        fighterB={FIGHTER_B}
        league="ufc"
        weightClass="Featherweight"
        status="scheduled"
      />
    );
    expect(screen.getByText("Ilia Topuria")).toBeInTheDocument();
    expect(screen.getByText("Max Holloway")).toBeInTheDocument();
  });

  it("links each fighter name to their profile page", () => {
    render(
      <FightCard
        fighterA={FIGHTER_A}
        fighterB={FIGHTER_B}
        league="ufc"
        weightClass="Featherweight"
        status="scheduled"
      />
    );
    expect(screen.getByRole("link", { name: "Ilia Topuria" })).toHaveAttribute(
      "href",
      "/ufc/fighter/ilia-topuria"
    );
    expect(screen.getByRole("link", { name: "Max Holloway" })).toHaveAttribute(
      "href",
      "/ufc/fighter/max-holloway"
    );
  });

  it("renders both fighter avatars", () => {
    render(
      <FightCard
        fighterA={FIGHTER_A}
        fighterB={FIGHTER_B}
        league="ufc"
        weightClass="Featherweight"
        status="scheduled"
      />
    );
    expect(screen.getByRole("img", { name: "Ilia Topuria" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Max Holloway" })).toBeInTheDocument();
  });

  it("renders weight class caption", () => {
    render(
      <FightCard
        fighterA={FIGHTER_A}
        fighterB={FIGHTER_B}
        league="ufc"
        weightClass="Featherweight"
        status="scheduled"
      />
    );
    expect(screen.getByText("Featherweight")).toBeInTheDocument();
  });

  it("renders PredictionBar placeholder", () => {
    render(
      <FightCard
        fighterA={FIGHTER_A}
        fighterB={FIGHTER_B}
        league="ufc"
        weightClass="Featherweight"
        status="scheduled"
      />
    );
    expect(screen.getByRole("img", { name: /prediction coming/i })).toBeInTheDocument();
  });

  it("renders result line for completed fight with winner", () => {
    render(
      <FightCard
        fighterA={FIGHTER_A}
        fighterB={FIGHTER_B}
        league="ufc"
        weightClass="Featherweight"
        status="completed"
        result={{ winnerName: "Ilia Topuria", method: "KO/TKO", endRound: 2 }}
      />
    );
    expect(screen.getByText("Ilia Topuria · KO/TKO · R2")).toBeInTheDocument();
  });

  it("renders 'Draw' when winner is null", () => {
    render(
      <FightCard
        fighterA={FIGHTER_A}
        fighterB={FIGHTER_B}
        league="ufc"
        weightClass="Featherweight"
        status="completed"
        result={{ winnerName: null }}
      />
    );
    expect(screen.getByText("Draw")).toBeInTheDocument();
  });

  it("renders no result line when no result provided", () => {
    render(
      <FightCard
        fighterA={FIGHTER_A}
        fighterB={FIGHTER_B}
        league="ufc"
        weightClass="Featherweight"
        status="scheduled"
      />
    );
    expect(screen.queryByText("Draw")).not.toBeInTheDocument();
  });

  it("applies this-week ring when event is within 7 days (scheduled)", () => {
    const { container } = render(
      <FightCard
        fighterA={FIGHTER_A}
        fighterB={FIGHTER_B}
        league="ufc"
        weightClass="Featherweight"
        status="scheduled"
        eventDate={THIS_WEEK_DATE}
      />
    );
    expect(container.firstChild).toHaveClass("ring-brand-gold");
  });

  it("applies past opacity for completed fights", () => {
    const { container } = render(
      <FightCard
        fighterA={FIGHTER_A}
        fighterB={FIGHTER_B}
        league="ufc"
        weightClass="Featherweight"
        status="completed"
        eventDate={PAST_DATE}
        result={{ winnerName: "Ilia Topuria", method: "KO/TKO", endRound: 2 }}
      />
    );
    expect(container.firstChild).toHaveClass("opacity-75");
  });

  it("does not apply this-week ring for completed fights", () => {
    const { container } = render(
      <FightCard
        fighterA={FIGHTER_A}
        fighterB={FIGHTER_B}
        league="ufc"
        weightClass="Featherweight"
        status="completed"
        eventDate={THIS_WEEK_DATE}
        result={{ winnerName: null }}
      />
    );
    expect(container.firstChild).not.toHaveClass("ring-brand-gold");
  });

  it("has no axe violations (upcoming, no result)", async () => {
    const { container } = render(
      <FightCard
        fighterA={FIGHTER_A}
        fighterB={FIGHTER_B}
        league="ufc"
        weightClass="Featherweight"
        status="scheduled"
      />
    );
    expect(await axe(container)).toHaveNoViolations();
  });

  it("has no axe violations (completed with result)", async () => {
    const { container } = render(
      <FightCard
        fighterA={FIGHTER_A}
        fighterB={FIGHTER_B}
        league="ufc"
        weightClass="Featherweight"
        status="completed"
        eventDate={PAST_DATE}
        result={{ winnerName: "Ilia Topuria", method: "KO/TKO", endRound: 2 }}
      />
    );
    expect(await axe(container)).toHaveNoViolations();
  });

  it("has no axe violations (this-week)", async () => {
    const { container } = render(
      <FightCard
        fighterA={FIGHTER_A}
        fighterB={FIGHTER_B}
        league="ufc"
        weightClass="Featherweight"
        status="scheduled"
        eventDate={THIS_WEEK_DATE}
      />
    );
    expect(await axe(container)).toHaveNoViolations();
  });

  it("renders prediction favoring fighter A with normalized aria-label", () => {
    render(
      <FightCard
        fighterA={FIGHTER_A}
        fighterB={FIGHTER_B}
        league="ufc"
        weightClass="Featherweight"
        status="scheduled"
        prediction={{ probability: 0.65, favoredFighterName: "Ilia Topuria", confident: true }}
      />
    );
    expect(
      screen.getByRole("img", { name: "BrawlIQ favors Ilia Topuria with 65% probability." })
    ).toBeInTheDocument();
  });

  it("renders prediction favoring fighter B", () => {
    render(
      <FightCard
        fighterA={FIGHTER_A}
        fighterB={FIGHTER_B}
        league="ufc"
        weightClass="Featherweight"
        status="scheduled"
        prediction={{ probability: 0.7, favoredFighterName: "Max Holloway", confident: true }}
      />
    );
    expect(
      screen.getByRole("img", { name: "BrawlIQ favors Max Holloway with 70% probability." })
    ).toBeInTheDocument();
  });

  it("renders PredictionWhy text when oneLine is present and confident", () => {
    render(
      <FightCard
        fighterA={FIGHTER_A}
        fighterB={FIGHTER_B}
        league="ufc"
        weightClass="Featherweight"
        status="scheduled"
        prediction={{
          probability: 0.65,
          favoredFighterName: "Ilia Topuria",
          confident: true,
          oneLine: "Topuria's volume and pace should carry the decision.",
        }}
      />
    );
    expect(
      screen.getByText("Topuria's volume and pace should carry the decision.")
    ).toBeInTheDocument();
  });

  it("does not render PredictionWhy when confident is false, but bar still shows a fill", () => {
    render(
      <FightCard
        fighterA={FIGHTER_A}
        fighterB={FIGHTER_B}
        league="ufc"
        weightClass="Featherweight"
        status="scheduled"
        prediction={{
          probability: 0.52,
          favoredFighterName: "Ilia Topuria",
          confident: false,
          oneLine: "This one is a coin flip.",
        }}
      />
    );
    expect(screen.queryByText("This one is a coin flip.")).not.toBeInTheDocument();
    // Inline variant does not swap to NoConfidentPick — bar still renders with fill.
    expect(
      screen.getByRole("img", { name: "BrawlIQ favors Ilia Topuria with 52% probability." })
    ).toBeInTheDocument();
  });

  it("has no axe violations with a low-confidence prediction (bar fills, PredictionWhy suppressed)", async () => {
    const { container } = render(
      <FightCard
        fighterA={FIGHTER_A}
        fighterB={FIGHTER_B}
        league="ufc"
        weightClass="Featherweight"
        status="scheduled"
        prediction={{
          probability: 0.52,
          favoredFighterName: "Ilia Topuria",
          confident: false,
          oneLine: "This one is a coin flip.",
        }}
      />
    );
    expect(await axe(container)).toHaveNoViolations();
  });

  it("has no axe violations with a prediction present", async () => {
    const { container } = render(
      <FightCard
        fighterA={FIGHTER_A}
        fighterB={FIGHTER_B}
        league="ufc"
        weightClass="Featherweight"
        status="scheduled"
        prediction={{
          probability: 0.65,
          favoredFighterName: "Ilia Topuria",
          confident: true,
          oneLine: "Topuria's volume and pace should carry the decision.",
        }}
      />
    );
    expect(await axe(container)).toHaveNoViolations();
  });

  it("renders variant='result' (marker) for a completed fight with an outcome", () => {
    render(
      <FightCard
        fighterA={FIGHTER_A}
        fighterB={FIGHTER_B}
        league="ufc"
        weightClass="Featherweight"
        status="completed"
        eventDate={PAST_DATE}
        result={{ winnerName: "Ilia Topuria", method: "KO/TKO", endRound: 2 }}
        prediction={{ probability: 0.65, favoredFighterName: "Ilia Topuria", favoredWon: true }}
      />
    );
    expect(
      screen.getByRole("img", {
        name: "BrawlIQ favors Ilia Topuria with 65% probability. Ilia Topuria won.",
      })
    ).toBeInTheDocument();
  });

  it("renders 'did not win' marker text for a completed fight where the favored fighter lost", () => {
    render(
      <FightCard
        fighterA={FIGHTER_A}
        fighterB={FIGHTER_B}
        league="ufc"
        weightClass="Featherweight"
        status="completed"
        eventDate={PAST_DATE}
        result={{ winnerName: "Max Holloway", method: "Decision" }}
        prediction={{ probability: 0.65, favoredFighterName: "Ilia Topuria", favoredWon: false }}
      />
    );
    expect(
      screen.getByRole("img", {
        name: "BrawlIQ favors Ilia Topuria with 65% probability. Ilia Topuria did not win.",
      })
    ).toBeInTheDocument();
  });

  it("stays on variant='inline' (no marker) for a scheduled fight even with a prediction", () => {
    render(
      <FightCard
        fighterA={FIGHTER_A}
        fighterB={FIGHTER_B}
        league="ufc"
        weightClass="Featherweight"
        status="scheduled"
        prediction={{ probability: 0.65, favoredFighterName: "Ilia Topuria" }}
      />
    );
    // No "won"/"did not win" suffix — favoredWon wasn't passed, and status isn't completed.
    expect(
      screen.getByRole("img", { name: "BrawlIQ favors Ilia Topuria with 65% probability." })
    ).toBeInTheDocument();
  });

  it("has no axe violations with a result-revealed marker present", async () => {
    const { container } = render(
      <FightCard
        fighterA={FIGHTER_A}
        fighterB={FIGHTER_B}
        league="ufc"
        weightClass="Featherweight"
        status="completed"
        eventDate={PAST_DATE}
        result={{ winnerName: "Ilia Topuria", method: "KO/TKO", endRound: 2 }}
        prediction={{ probability: 0.65, favoredFighterName: "Ilia Topuria", favoredWon: true }}
      />
    );
    expect(await axe(container)).toHaveNoViolations();
  });

  it("applies past opacity for cancelled fights regardless of event date", () => {
    const { container } = render(
      <FightCard
        fighterA={FIGHTER_A}
        fighterB={FIGHTER_B}
        league="ufc"
        weightClass="Featherweight"
        status="cancelled"
        eventDate={THIS_WEEK_DATE}
      />
    );
    expect(container.firstChild).toHaveClass("opacity-75");
    expect(container.firstChild).not.toHaveClass("ring-brand-gold");
  });
});

describe("FightCardSkeleton", () => {
  it("is hidden from assistive technology", () => {
    const { container } = render(<FightCardSkeleton />);
    expect(container.firstChild).toHaveAttribute("aria-hidden", "true");
  });

  it("has no axe violations", async () => {
    const { container } = render(<FightCardSkeleton />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
