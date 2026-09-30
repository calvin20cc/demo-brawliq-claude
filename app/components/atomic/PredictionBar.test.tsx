import { render, screen } from "@testing-library/react";
import { axe } from "vitest-axe";
import { describe, expect, it } from "vitest";

import { PredictionBar, PredictionBarSkeleton } from "./PredictionBar";

describe("PredictionBar — empty (no props)", () => {
  it("renders with placeholder aria-label", () => {
    render(<PredictionBar />);
    expect(
      screen.getByRole("img", { name: /prediction coming with the ml rollout\./i })
    ).toBeInTheDocument();
  });

  it("has no axe violations (inline, empty)", async () => {
    const { container } = render(<PredictionBar variant="inline" />);
    expect(await axe(container)).toHaveNoViolations();
  });

  it("has no axe violations (large, empty)", async () => {
    const { container } = render(<PredictionBar variant="large" />);
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("PredictionBar — with probability", () => {
  it("sets correct fill width via inline style", () => {
    const { container } = render(
      <PredictionBar probability={0.72} favoredFighterName="Jones" variant="large" />
    );
    const fill = container.querySelector(".bg-prediction-favored");
    expect(fill).toHaveStyle({ width: "72%" });
  });

  it("renders descriptive aria-label with fighter name and percentage", () => {
    render(<PredictionBar probability={0.72} favoredFighterName="Jones" variant="large" />);
    expect(
      screen.getByRole("img", { name: /brawliq favors jones with 72% probability/i })
    ).toBeInTheDocument();
  });

  it("renders descriptive aria-label without fighter name", () => {
    render(<PredictionBar probability={0.6} variant="large" />);
    expect(
      screen.getByRole("img", { name: /brawliq favors the favored fighter with 60% probability/i })
    ).toBeInTheDocument();
  });

  it("renders confidence band when low/high provided", () => {
    const { container } = render(
      <PredictionBar probability={0.72} confidenceLow={0.6} confidenceHigh={0.85} variant="large" />
    );
    const band = container.querySelector(".bg-prediction-confidence");
    expect(band).toBeInTheDocument();
    expect(band).toHaveStyle({ left: "60%", width: "25%" });
  });

  it("does not render confidence band when props absent", () => {
    const { container } = render(<PredictionBar probability={0.72} variant="large" />);
    expect(container.querySelector(".bg-prediction-confidence")).not.toBeInTheDocument();
  });
});

describe("PredictionBar — confident=false", () => {
  it("renders NoConfidentPick on large variant", () => {
    render(<PredictionBar confident={false} variant="large" />);
    expect(
      screen.getByText("BrawlIQ doesn't have a confident pick on this one.")
    ).toBeInTheDocument();
    // The bar track should not be present
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });

  it("renders bar on inline variant regardless of confident flag", () => {
    render(<PredictionBar confident={false} probability={0.48} variant="inline" />);
    expect(screen.getByRole("img")).toBeInTheDocument();
    expect(
      screen.queryByText("BrawlIQ doesn't have a confident pick on this one.")
    ).not.toBeInTheDocument();
  });
});

describe("PredictionBar — result variant", () => {
  it("renders bar track at h-3 height class", () => {
    const { container } = render(<PredictionBar variant="result" probability={0.65} />);
    expect(container.firstChild).toHaveClass("h-3");
  });

  it("has no axe violations (result)", async () => {
    const { container } = render(<PredictionBar variant="result" probability={0.65} />);
    expect(await axe(container)).toHaveNoViolations();
  });

  it("renders no marker when favoredWon is omitted", () => {
    const { container } = render(<PredictionBar variant="result" probability={0.65} />);
    expect(container.querySelector(".bg-prediction-uncertain")).not.toBeInTheDocument();
  });

  it("renders the marker at the right edge when favoredWon is true", () => {
    const { container } = render(
      <PredictionBar variant="result" probability={0.65} favoredWon={true} />
    );
    const marker = container.querySelector(".bg-prediction-uncertain");
    expect(marker).toBeInTheDocument();
    expect(marker).toHaveStyle({ left: "calc(100% - 4px)" });
  });

  it("renders the marker at the left edge when favoredWon is false", () => {
    const { container } = render(
      <PredictionBar variant="result" probability={0.65} favoredWon={false} />
    );
    const marker = container.querySelector(".bg-prediction-uncertain");
    expect(marker).toBeInTheDocument();
    expect(marker).toHaveStyle({ left: "0px" });
  });

  it("does not render a marker on inline variant even if favoredWon is passed", () => {
    const { container } = render(
      <PredictionBar variant="inline" probability={0.65} favoredWon={true} />
    );
    expect(container.querySelector(".bg-prediction-uncertain")).not.toBeInTheDocument();
  });

  it("does not render a marker on large variant even if favoredWon is passed", () => {
    const { container } = render(
      <PredictionBar variant="large" probability={0.65} favoredWon={true} />
    );
    expect(container.querySelector(".bg-prediction-uncertain")).not.toBeInTheDocument();
  });

  it("appends outcome text to the aria-label when favoredWon is present", () => {
    render(
      <PredictionBar
        variant="result"
        probability={0.65}
        favoredFighterName="Jones"
        favoredWon={true}
      />
    );
    expect(
      screen.getByRole("img", {
        name: "BrawlIQ favors Jones with 65% probability. Jones won.",
      })
    ).toBeInTheDocument();
  });

  it("appends a 'did not win' sentence when favoredWon is false", () => {
    render(
      <PredictionBar
        variant="result"
        probability={0.65}
        favoredFighterName="Jones"
        favoredWon={false}
      />
    );
    expect(
      screen.getByRole("img", {
        name: "BrawlIQ favors Jones with 65% probability. Jones did not win.",
      })
    ).toBeInTheDocument();
  });

  it("has no axe violations (result, with marker)", async () => {
    const { container } = render(
      <PredictionBar variant="result" probability={0.65} favoredWon={true} />
    );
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

  it("renders at h-3 height for the result variant", () => {
    const { container } = render(<PredictionBarSkeleton variant="result" />);
    expect(container.firstChild).toHaveClass("h-3");
  });

  it("has no axe violations (result)", async () => {
    const { container } = render(<PredictionBarSkeleton variant="result" />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
