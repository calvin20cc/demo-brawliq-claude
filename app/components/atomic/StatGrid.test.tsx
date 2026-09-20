import { render, screen } from "@testing-library/react";
import { axe } from "vitest-axe";
import { describe, expect, it } from "vitest";

import { StatGrid, type StatGridRow } from "./StatGrid";

const ROWS: StatGridRow[] = [
  { label: "Sig. Strikes", left: 100, right: 85, favored: "left" },
  { label: "Takedowns", left: 1, right: 4, favored: "right" },
  { label: "Control", left: "2:10", right: "2:10", favored: "none" },
];

function renderGrid() {
  return render(
    <StatGrid caption="Striking comparison" leftLabel="Topuria" rightLabel="Holloway" rows={ROWS} />
  );
}

describe("StatGrid", () => {
  it("renders a real <table>", () => {
    renderGrid();
    expect(screen.getByRole("table")).toBeInTheDocument();
  });

  it("renders an sr-only caption", () => {
    const { container } = renderGrid();
    const caption = container.querySelector("caption");
    expect(caption).toHaveTextContent("Striking comparison");
    expect(caption).toHaveClass("sr-only");
  });

  it("uses <th scope=col> for the three column headers", () => {
    renderGrid();
    const colHeaders = screen.getAllByRole("columnheader");
    expect(colHeaders).toHaveLength(3);
    colHeaders.forEach((th) => expect(th).toHaveAttribute("scope", "col"));
    expect(screen.getByRole("columnheader", { name: "Topuria" })).toBeInTheDocument();
  });

  it("uses <th scope=row> for each metric label", () => {
    renderGrid();
    const rowHeaders = screen.getAllByRole("rowheader");
    expect(rowHeaders).toHaveLength(ROWS.length);
    rowHeaders.forEach((th) => expect(th).toHaveAttribute("scope", "row"));
  });

  it("highlights the favored cell per row in gold with a non-visual marker", () => {
    renderGrid();
    const markers = screen.getAllByText("(favored)", { exact: false, selector: "span.sr-only" });
    // Two rows are favored (left + right); the 'none' row has no marker.
    expect(markers).toHaveLength(2);
    markers.forEach((m) => expect(m.parentElement).toHaveClass("text-brand-gold"));
  });

  it("has no axe violations", async () => {
    const { container } = renderGrid();
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("StatGrid — tooltip rows", () => {
  it("renders a <details> element with the tooltip text when row.tooltip is provided", () => {
    const rows: StatGridRow[] = [
      { label: "Sig. Strikes", left: 100, right: 85, tooltip: "Total significant strikes landed" },
    ];
    const { container } = render(
      <StatGrid caption="Test" leftLabel="A" rightLabel="B" rows={rows} />
    );
    expect(container.querySelector("details")).toBeInTheDocument();
    expect(screen.getByText("Total significant strikes landed")).toBeInTheDocument();
  });

  it("renders the label as plain text (no <details>) when tooltip is absent", () => {
    const rows: StatGridRow[] = [{ label: "Takedowns", left: 5, right: 3 }];
    const { container } = render(
      <StatGrid caption="Test" leftLabel="A" rightLabel="B" rows={rows} />
    );
    expect(container.querySelector("details")).not.toBeInTheDocument();
    expect(screen.getByText("Takedowns")).toBeInTheDocument();
  });

  it("has no axe violations with a tooltip row", async () => {
    const rows: StatGridRow[] = [
      {
        label: "Sig. Strikes",
        left: 100,
        right: 85,
        tooltip: "Total significant strikes landed",
        favored: "left",
      },
      { label: "Takedowns", left: 5, right: 3 },
    ];
    const { container } = render(
      <StatGrid caption="Test" leftLabel="Fighter A" rightLabel="Fighter B" rows={rows} />
    );
    expect(await axe(container)).toHaveNoViolations();
  });
});
