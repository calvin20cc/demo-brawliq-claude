import { render, screen } from "@testing-library/react";
import { axe } from "vitest-axe";
import { describe, expect, it } from "vitest";

import { StatRow } from "./StatRow";

describe("StatRow", () => {
  it("renders label and both values", () => {
    render(<StatRow label="Sig. Strikes" left={100} right={85} />);
    expect(screen.getByText("Sig. Strikes")).toBeInTheDocument();
    expect(screen.getByText("100")).toBeInTheDocument();
    expect(screen.getByText("85")).toBeInTheDocument();
  });

  it("marks the favored (left) side gold + weight-600 with a non-visual marker", () => {
    render(<StatRow label="Sig. Strikes" left={100} right={85} favored="left" />);
    const marker = screen.getByText("(favored)", { exact: false, selector: "span.sr-only" });
    expect(marker.parentElement).toHaveClass("text-brand-gold");
    expect(marker.parentElement).toHaveClass("font-semibold");
  });

  it("marks the favored (right) side when favored=right", () => {
    render(<StatRow label="Takedowns" left={1} right={4} favored="right" />);
    const marker = screen.getByText("(favored)", { exact: false, selector: "span.sr-only" });
    expect(marker.parentElement).toHaveTextContent("4");
  });

  it("renders no favored marker when favored=none", () => {
    render(<StatRow label="Control" left="2:10" right="2:10" />);
    expect(screen.queryByText("(favored)", { exact: false })).not.toBeInTheDocument();
  });

  it("applies compact vs comfortable padding", () => {
    const { container, rerender } = render(
      <StatRow label="x" left={1} right={2} variant="compact" />
    );
    expect(container.firstChild).toHaveClass("py-1.5");
    rerender(<StatRow label="x" left={1} right={2} variant="comfortable" />);
    expect(container.firstChild).toHaveClass("py-2.5");
  });

  it("has no axe violations", async () => {
    const { container } = render(
      <StatRow label="Sig. Strikes" left={100} right={85} favored="left" />
    );
    expect(await axe(container)).toHaveNoViolations();
  });
});
