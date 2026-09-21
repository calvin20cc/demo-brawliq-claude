import { render, screen } from "@testing-library/react";
import { axe } from "vitest-axe";
import { describe, expect, it } from "vitest";

import { ProbabilityBadge } from "./ProbabilityBadge";

describe("ProbabilityBadge", () => {
  it("renders correct integer percentage for large variant", () => {
    render(<ProbabilityBadge probability={0.724} variant="large" />);
    expect(screen.getByText("72%")).toBeInTheDocument();
  });

  it("renders correct integer percentage for inline variant", () => {
    render(<ProbabilityBadge probability={0.5} variant="inline" />);
    expect(screen.getByText("50%")).toBeInTheDocument();
  });

  it("renders correct integer percentage for mini variant", () => {
    render(<ProbabilityBadge probability={0.889} variant="mini" />);
    expect(screen.getByText("89%")).toBeInTheDocument();
  });

  it("has accessible aria-label matching displayed text", () => {
    render(<ProbabilityBadge probability={0.72} />);
    expect(screen.getByLabelText("72% probability")).toBeInTheDocument();
  });

  it("has no axe violations (large)", async () => {
    const { container } = render(<ProbabilityBadge probability={0.72} variant="large" />);
    expect(await axe(container)).toHaveNoViolations();
  });

  it("has no axe violations (inline)", async () => {
    const { container } = render(<ProbabilityBadge probability={0.72} variant="inline" />);
    expect(await axe(container)).toHaveNoViolations();
  });

  it("has no axe violations (mini)", async () => {
    const { container } = render(<ProbabilityBadge probability={0.72} variant="mini" />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
