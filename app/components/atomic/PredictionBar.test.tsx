import { render, screen } from "@testing-library/react";
import { axe } from "vitest-axe";
import { describe, expect, it } from "vitest";

import { PredictionBar, PredictionBarSkeleton } from "./PredictionBar";

describe("PredictionBar (stub)", () => {
  it("renders with an accessible label", () => {
    render(<PredictionBar />);
    expect(screen.getByRole("img", { name: /prediction coming/i })).toBeInTheDocument();
  });

  it("has no axe violations (inline)", async () => {
    const { container } = render(<PredictionBar variant="inline" />);
    expect(await axe(container)).toHaveNoViolations();
  });

  it("has no axe violations (large)", async () => {
    const { container } = render(<PredictionBar variant="large" />);
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("PredictionBarSkeleton", () => {
  it("is hidden from assistive technology", () => {
    const { container } = render(<PredictionBarSkeleton />);
    expect(container.firstChild).toHaveAttribute("aria-hidden", "true");
  });

  it("has no axe violations (inline)", async () => {
    const { container } = render(<PredictionBarSkeleton variant="inline" />);
    expect(await axe(container)).toHaveNoViolations();
  });

  it("has no axe violations (large)", async () => {
    const { container } = render(<PredictionBarSkeleton variant="large" />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
