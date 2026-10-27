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

  it("does not show the confidence-threshold sub-line when a custom message is provided with no subMessage", () => {
    render(<NoConfidentPick message="Prediction temporarily unavailable." />);
    expect(
      screen.queryByText("Prediction withheld when confidence < 55%.")
    ).not.toBeInTheDocument();
  });

  it("renders an explicit subMessage alongside a custom message", () => {
    render(
      <NoConfidentPick
        message="Prediction temporarily unavailable."
        subMessage="Recovers automatically once predictions resume."
      />
    );
    expect(screen.getByText("Prediction temporarily unavailable.")).toBeInTheDocument();
    expect(screen.getByText("Recovers automatically once predictions resume.")).toBeInTheDocument();
  });

  it("has no axe violations", async () => {
    const { container } = render(<NoConfidentPick />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
