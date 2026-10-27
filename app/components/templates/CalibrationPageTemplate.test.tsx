import { render, screen } from "@testing-library/react";
import { axe } from "vitest-axe";
import { describe, expect, it } from "vitest";

import {
  CalibrationPageTemplate,
  CalibrationPageTemplateSkeleton,
} from "./CalibrationPageTemplate";
import type { CalibrationPageData } from "@/app/lib/db/queries/calibration";

const POPULATED: CalibrationPageData = {
  overallCorrect: 42,
  overallGraded: 60,
  buckets: [
    { weightClass: "Light Heavyweight", correct: 20, graded: 30 }, // >= LOW_DATA_THRESHOLD (20)
    { weightClass: "Women's Strawweight", correct: 3, graded: 5 }, // below LOW_DATA_THRESHOLD (20)
  ],
};

const EMPTY: CalibrationPageData = { overallCorrect: 0, overallGraded: 0, buckets: [] };

describe("CalibrationPageTemplate", () => {
  it("renders the h1", () => {
    render(<CalibrationPageTemplate data={POPULATED} league="ufc" />);
    expect(
      screen.getByRole("heading", { level: 1, name: "How BrawlIQ Predictions Have Performed" })
    ).toBeInTheDocument();
  });

  it("renders the overall tally", () => {
    render(<CalibrationPageTemplate data={POPULATED} league="ufc" />);
    expect(screen.getByText("BrawlIQ has gone 42/60 overall")).toBeInTheDocument();
  });

  it("renders one CalibrationLine row per bucket", () => {
    render(<CalibrationPageTemplate data={POPULATED} league="ufc" />);
    expect(screen.getByText(/Calibration: 67% on Light Heavyweight · n=30/)).toBeInTheDocument();
    expect(screen.getByText(/Calibration: 60% on Women's Strawweight · n=5/)).toBeInTheDocument();
  });

  it("renders the low-data suffix for a bucket under the threshold", () => {
    render(<CalibrationPageTemplate data={POPULATED} league="ufc" />);
    expect(screen.getByText(/\(low data\)/)).toBeInTheDocument();
  });

  it("renders rows inside a list", () => {
    render(<CalibrationPageTemplate data={POPULATED} league="ufc" />);
    expect(screen.getByRole("list")).toBeInTheDocument();
  });

  it("renders the overall tally with an explanatory note when graded predictions exist but none have a recorded weight class", () => {
    const data: CalibrationPageData = { overallCorrect: 1, overallGraded: 1, buckets: [] };
    render(<CalibrationPageTemplate data={data} league="ufc" />);
    expect(screen.getByText("BrawlIQ has gone 1/1 overall")).toBeInTheDocument();
    expect(
      screen.getByText("No graded predictions have a recorded weight class yet.")
    ).toBeInTheDocument();
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
  });

  it("renders the empty-state message and no tally/rows when there are no graded predictions", () => {
    render(<CalibrationPageTemplate data={EMPTY} league="ufc" />);
    expect(screen.getByText("BrawlIQ hasn't graded any predictions yet.")).toBeInTheDocument();
    expect(screen.queryByText(/overall/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Calibration:/)).not.toBeInTheDocument();
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
  });

  it("passes axe a11y for the populated state", async () => {
    const { container } = render(<CalibrationPageTemplate data={POPULATED} league="ufc" />);
    expect(await axe(container)).toHaveNoViolations();
  });

  it("passes axe a11y for the empty state", async () => {
    const { container } = render(<CalibrationPageTemplate data={EMPTY} league="ufc" />);
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("CalibrationPageTemplateSkeleton", () => {
  it("renders without crashing", () => {
    const { container } = render(<CalibrationPageTemplateSkeleton />);
    expect(container.firstChild).not.toBeNull();
  });

  it("has no axe violations", async () => {
    const { container } = render(<CalibrationPageTemplateSkeleton />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
