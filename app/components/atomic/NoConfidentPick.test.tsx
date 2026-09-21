import { render, screen } from "@testing-library/react";
import { axe } from "vitest-axe";
import { describe, expect, it } from "vitest";

import { NoConfidentPick } from "./NoConfidentPick";

describe("NoConfidentPick", () => {
  it("renders default body text", () => {
    render(<NoConfidentPick />);
    expect(
      screen.getByText("BrawlIQ doesn't have a confident pick on this one.")
    ).toBeInTheDocument();
  });

  it("renders sub-line text", () => {
    render(<NoConfidentPick />);
    expect(screen.getByText("Prediction withheld when confidence < 55%.")).toBeInTheDocument();
  });

  it("renders custom message when provided", () => {
    render(<NoConfidentPick message="Prediction temporarily unavailable." />);
    expect(screen.getByText("Prediction temporarily unavailable.")).toBeInTheDocument();
    expect(
      screen.queryByText("BrawlIQ doesn't have a confident pick on this one.")
    ).not.toBeInTheDocument();
  });

  it("sub-line is always shown even with custom message", () => {
    render(<NoConfidentPick message="Prediction temporarily unavailable." />);
    expect(screen.getByText("Prediction withheld when confidence < 55%.")).toBeInTheDocument();
  });

  it("has no axe violations", async () => {
    const { container } = render(<NoConfidentPick />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
