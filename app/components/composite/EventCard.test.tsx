import { render, screen } from "@testing-library/react";
import { axe } from "vitest-axe";
import { describe, expect, it } from "vitest";

import { EventCard, EventCardSkeleton } from "./EventCard";

const FUTURE_DATE = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
const THIS_WEEK_DATE = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
const PAST_DATE = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

describe("EventCard", () => {
  it("renders event name as a link to the event page", () => {
    render(<EventCard name="UFC 308" slug="ufc-308" league="ufc" eventDate={FUTURE_DATE} />);
    const link = screen.getByRole("link", { name: "UFC 308" });
    expect(link).toHaveAttribute("href", "/ufc/event/ufc-308");
  });

  it("renders location in the kicker", () => {
    render(
      <EventCard
        name="UFC 308"
        slug="ufc-308"
        league="ufc"
        eventDate={new Date("2025-10-26T00:00:00Z")}
        location="Abu Dhabi"
      />
    );
    expect(screen.getByText(/Abu Dhabi/)).toBeInTheDocument();
  });

  it("renders fight count badge", () => {
    render(<EventCard name="UFC 308" slug="ufc-308" league="ufc" fightCount={12} />);
    expect(screen.getByText("12-fight card")).toBeInTheDocument();
  });

  it("renders main event line", () => {
    render(
      <EventCard name="UFC 308" slug="ufc-308" league="ufc" mainEventLine="Topuria vs. Holloway" />
    );
    expect(screen.getByText("Topuria vs. Holloway")).toBeInTheDocument();
  });

  it("omits main event line when not provided", () => {
    render(<EventCard name="UFC 308" slug="ufc-308" league="ufc" />);
    expect(screen.queryByText(/vs\./)).not.toBeInTheDocument();
  });

  it("applies this-week border style when event is within 7 days", () => {
    const { container } = render(
      <EventCard
        name="UFC Fight Night"
        slug="ufc-fight-night"
        league="ufc"
        eventDate={THIS_WEEK_DATE}
      />
    );
    expect(container.firstChild).toHaveClass("border-brand-gold");
  });

  it("applies past opacity when event date is in the past", () => {
    const { container } = render(
      <EventCard name="UFC 300" slug="ufc-300" league="ufc" eventDate={PAST_DATE} />
    );
    expect(container.firstChild).toHaveClass("opacity-75");
  });

  it("uses default upcoming state when eventDate is null", () => {
    const { container } = render(<EventCard name="UFC 309" slug="ufc-309" league="ufc" />);
    expect(container.firstChild).toHaveClass("border-border");
    expect(container.firstChild).not.toHaveClass("opacity-75");
    expect(container.firstChild).not.toHaveClass("border-brand-gold");
  });

  it("has no axe violations (upcoming, full props)", async () => {
    const { container } = render(
      <EventCard
        name="UFC 308"
        slug="ufc-308"
        league="ufc"
        eventDate={FUTURE_DATE}
        location="Abu Dhabi"
        fightCount={12}
        mainEventLine="Topuria vs. Holloway"
      />
    );
    expect(await axe(container)).toHaveNoViolations();
  });

  it("has no axe violations (past)", async () => {
    const { container } = render(
      <EventCard name="UFC 300" slug="ufc-300" league="ufc" eventDate={PAST_DATE} />
    );
    expect(await axe(container)).toHaveNoViolations();
  });

  it("has no axe violations (this-week)", async () => {
    const { container } = render(
      <EventCard
        name="UFC Fight Night"
        slug="ufc-fight-night"
        league="ufc"
        eventDate={THIS_WEEK_DATE}
        location="Las Vegas, NV"
      />
    );
    expect(await axe(container)).toHaveNoViolations();
  });

  it("renders no kicker when both eventDate and location are omitted", () => {
    render(<EventCard name="UFC 309" slug="ufc-309" league="ufc" />);
    expect(document.querySelector("p")).not.toBeInTheDocument();
  });
});

describe("EventCardSkeleton", () => {
  it("is hidden from assistive technology", () => {
    const { container } = render(<EventCardSkeleton />);
    expect(container.firstChild).toHaveAttribute("aria-hidden", "true");
  });

  it("has no axe violations", async () => {
    const { container } = render(<EventCardSkeleton />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
