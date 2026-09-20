import { render, screen } from "@testing-library/react";
import { axe } from "vitest-axe";
import { describe, expect, it } from "vitest";

import { PerRoundTimeline, PerRoundTimelineSkeleton } from "./PerRoundTimeline";

const ROUNDS = [
  {
    roundNumber: 1,
    sigStrikesLanded: 42,
    sigStrikesAttempted: 68,
    takedownsLanded: 1,
    knockdowns: 1,
  },
  {
    roundNumber: 2,
    sigStrikesLanded: 35,
    sigStrikesAttempted: 55,
    takedownsLanded: 0,
    knockdowns: 0,
  },
  {
    roundNumber: 3,
    sigStrikesLanded: 28,
    sigStrikesAttempted: 40,
    takedownsLanded: 2,
    knockdowns: 0,
  },
];

describe("PerRoundTimeline", () => {
  it("renders round labels for each round", () => {
    render(<PerRoundTimeline rounds={ROUNDS} />);
    expect(screen.getByText("R1")).toBeInTheDocument();
    expect(screen.getByText("R2")).toBeInTheDocument();
    expect(screen.getByText("R3")).toBeInTheDocument();
  });

  it("renders knockdown badge when knockdowns > 0", () => {
    render(<PerRoundTimeline rounds={ROUNDS} />);
    expect(screen.getByText("↓1")).toBeInTheDocument();
  });

  it("does not render knockdown badge when knockdowns is 0", () => {
    render(<PerRoundTimeline rounds={ROUNDS} />);
    expect(screen.queryByText("↓0")).not.toBeInTheDocument();
  });

  it("does not render knockdown badge when knockdowns is null", () => {
    const rounds = [
      {
        roundNumber: 1,
        sigStrikesLanded: 10,
        sigStrikesAttempted: 20,
        takedownsLanded: 0,
        knockdowns: null,
      },
    ];
    render(<PerRoundTimeline rounds={rounds} />);
    expect(screen.queryByText(/↓/)).not.toBeInTheDocument();
  });

  it("renders empty state paragraph when rounds is empty", () => {
    render(<PerRoundTimeline rounds={[]} />);
    expect(screen.getByText("No round data available.")).toBeInTheDocument();
  });

  it("has role=img on the root element", () => {
    render(<PerRoundTimeline rounds={ROUNDS} />);
    expect(screen.getByRole("img")).toBeInTheDocument();
  });

  it("includes fighter name in aria-label when provided", () => {
    render(<PerRoundTimeline rounds={ROUNDS} fighterName="Jon Jones" />);
    expect(screen.getByRole("img")).toHaveAccessibleName(/Jon Jones/);
  });

  it("falls back to 'fighter' in aria-label when fighterName is omitted", () => {
    render(<PerRoundTimeline rounds={ROUNDS} />);
    expect(screen.getByRole("img")).toHaveAccessibleName(/fighter/);
  });
});

describe("PerRoundTimelineSkeleton", () => {
  it("renders with aria-hidden=true", () => {
    const { container } = render(<PerRoundTimelineSkeleton />);
    expect(container.firstChild).toHaveAttribute("aria-hidden", "true");
  });
});

describe("PerRoundTimeline axe", () => {
  it("has no axe violations (standard data)", async () => {
    const { container } = render(<PerRoundTimeline rounds={ROUNDS} fighterName="Jon Jones" />);
    expect(await axe(container)).toHaveNoViolations();
  });

  it("has no axe violations (empty state)", async () => {
    const { container } = render(<PerRoundTimeline rounds={[]} />);
    expect(await axe(container)).toHaveNoViolations();
  });

  it("PerRoundTimelineSkeleton has no axe violations", async () => {
    const { container } = render(<PerRoundTimelineSkeleton />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
