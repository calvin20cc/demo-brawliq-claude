import { render, screen } from "@testing-library/react";
import { axe } from "vitest-axe";
import { describe, expect, it } from "vitest";

import { RatingSparkline, RatingSparklineSkeleton } from "./RatingSparkline";

const RISING = [
  { ratedAt: new Date("2025-01-01"), rating: 1500 },
  { ratedAt: new Date("2025-03-01"), rating: 1540 },
  { ratedAt: new Date("2025-06-01"), rating: 1620 },
];

describe("RatingSparkline", () => {
  it("renders an svg with an accessible trend summary", () => {
    render(<RatingSparkline points={RISING} />);
    const svg = screen.getByRole("img", {
      name: "Rating history over 3 rated fights, trending up: from 1500 to 1620",
    });
    expect(svg.tagName).toBe("svg");
  });

  it("describes a falling trend", () => {
    const falling = [
      { ratedAt: new Date("2025-01-01"), rating: 1620 },
      { ratedAt: new Date("2025-06-01"), rating: 1500 },
    ];
    render(<RatingSparkline points={falling} />);
    expect(
      screen.getByRole("img", { name: /trending down: from 1620 to 1500/ })
    ).toBeInTheDocument();
  });

  it("describes a flat trend when start and end ratings round to the same value", () => {
    const flat = [
      { ratedAt: new Date("2025-01-01"), rating: 1600 },
      { ratedAt: new Date("2025-03-01"), rating: 1650 },
      { ratedAt: new Date("2025-06-01"), rating: 1600 },
    ];
    render(<RatingSparkline points={flat} />);
    expect(screen.getByRole("img", { name: /trending flat/ })).toBeInTheDocument();
  });

  it("renders one polyline point per data point", () => {
    const { container } = render(<RatingSparkline points={RISING} />);
    const polyline = container.querySelector("polyline")!;
    const pointCount = polyline.getAttribute("points")!.trim().split(/\s+/).length;
    expect(pointCount).toBe(RISING.length);
  });

  it("renders an end-dot marking the current (last) rating", () => {
    const { container } = render(<RatingSparkline points={RISING} />);
    expect(container.querySelector("circle")).toBeInTheDocument();
  });

  it("does not throw and plots a flat line when every rating is identical", () => {
    const flat = [
      { ratedAt: new Date("2025-01-01"), rating: 1500 },
      { ratedAt: new Date("2025-02-01"), rating: 1500 },
    ];
    expect(() => render(<RatingSparkline points={flat} />)).not.toThrow();
  });

  it("renders nothing for fewer than 2 points", () => {
    const { container } = render(
      <RatingSparkline points={[{ ratedAt: new Date(), rating: 1500 }]} />
    );
    expect(container.firstChild).toBeNull();
  });

  it("renders nothing for zero points", () => {
    const { container } = render(<RatingSparkline points={[]} />);
    expect(container.firstChild).toBeNull();
  });

  it("has no axe violations", async () => {
    const { container } = render(<RatingSparkline points={RISING} />);
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("RatingSparklineSkeleton", () => {
  it("renders without an accessible image role", () => {
    render(<RatingSparklineSkeleton />);
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });

  it("is aria-hidden", () => {
    const { container } = render(<RatingSparklineSkeleton />);
    expect(container.firstChild).toHaveAttribute("aria-hidden", "true");
  });

  it("has no axe violations", async () => {
    const { container } = render(<RatingSparklineSkeleton />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
