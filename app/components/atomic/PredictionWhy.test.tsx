import { render, screen } from "@testing-library/react";
import { axe } from "vitest-axe";
import { describe, expect, it } from "vitest";

import { PredictionWhy } from "./PredictionWhy";

describe("PredictionWhy", () => {
  it("renders text in a paragraph element", () => {
    render(<PredictionWhy text="Edge in takedown defense." />);
    expect(screen.getByText("Edge in takedown defense.").tagName).toBe("P");
  });

  it("returns nothing in absent state (null text)", () => {
    const { container } = render(<PredictionWhy text={null} />);
    expect(container.firstChild).toBeNull();
  });

  it("returns nothing in absent state (undefined text)", () => {
    const { container } = render(<PredictionWhy />);
    expect(container.firstChild).toBeNull();
  });

  it("loading skeleton is aria-hidden", () => {
    const { container } = render(<PredictionWhy isLoading />);
    expect(container.firstChild).toHaveAttribute("aria-hidden", "true");
  });

  it("loading takes priority over absent text", () => {
    const { container } = render(<PredictionWhy isLoading text={null} />);
    // Skeleton rendered, not null
    expect(container.firstChild).not.toBeNull();
    expect(container.firstChild).toHaveAttribute("aria-hidden", "true");
  });

  it("has no axe violations (default state)", async () => {
    const { container } = render(<PredictionWhy text="Edge in takedown defense." />);
    expect(await axe(container)).toHaveNoViolations();
  });

  it("has no axe violations (loading state)", async () => {
    const { container } = render(<PredictionWhy isLoading />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
