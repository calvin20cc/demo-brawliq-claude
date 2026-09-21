import { render, screen } from "@testing-library/react";
import { axe } from "vitest-axe";
import { describe, expect, it } from "vitest";

import { CalibrationLine } from "./CalibrationLine";

describe("CalibrationLine", () => {
  it("renders correctly formatted string", () => {
    render(<CalibrationLine subset="featherweight" realizedRate={0.68} sampleSize={142} />);
    expect(screen.getByText("Calibration: 68% on featherweight · n=142")).toBeInTheDocument();
  });

  it("rounds realized rate to nearest integer percent", () => {
    render(<CalibrationLine subset="lightweight" realizedRate={0.716} sampleSize={50} />);
    expect(screen.getByText(/72%/)).toBeInTheDocument();
  });

  it("applies low-data style and suffix when sampleSize < 20", () => {
    const { container } = render(
      <CalibrationLine subset="heavyweight" realizedRate={0.6} sampleSize={12} />
    );
    const el = container.firstChild as HTMLElement;
    expect(el.className).toContain("opacity-60");
    expect(el.textContent).toContain("(low data)");
  });

  it("does not apply low-data style when sampleSize >= 20", () => {
    const { container } = render(
      <CalibrationLine subset="welterweight" realizedRate={0.65} sampleSize={20} />
    );
    const el = container.firstChild as HTMLElement;
    expect(el.className).not.toContain("opacity-60");
    expect(el.textContent).not.toContain("(low data)");
  });

  it("returns null when subset is missing", () => {
    const { container } = render(<CalibrationLine realizedRate={0.68} sampleSize={142} />);
    expect(container.firstChild).toBeNull();
  });

  it("returns null when subset is empty string", () => {
    const { container } = render(
      <CalibrationLine subset="" realizedRate={0.68} sampleSize={142} />
    );
    expect(container.firstChild).toBeNull();
  });

  it("returns null when sampleSize is zero", () => {
    const { container } = render(
      <CalibrationLine subset="featherweight" realizedRate={0.68} sampleSize={0} />
    );
    expect(container.firstChild).toBeNull();
  });

  it("clamps realizedRate above 1 to 100%", () => {
    render(<CalibrationLine subset="lightweight" realizedRate={1.5} sampleSize={50} />);
    expect(screen.getByText(/100%/)).toBeInTheDocument();
  });

  it("returns null when realizedRate is missing", () => {
    const { container } = render(<CalibrationLine subset="featherweight" sampleSize={142} />);
    expect(container.firstChild).toBeNull();
  });

  it("returns null when sampleSize is missing", () => {
    const { container } = render(<CalibrationLine subset="featherweight" realizedRate={0.68} />);
    expect(container.firstChild).toBeNull();
  });

  it("has no axe violations", async () => {
    const { container } = render(
      <CalibrationLine subset="featherweight" realizedRate={0.68} sampleSize={142} />
    );
    expect(await axe(container)).toHaveNoViolations();
  });
});
