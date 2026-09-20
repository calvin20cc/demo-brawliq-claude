import { render, screen } from "@testing-library/react";
import { axe } from "vitest-axe";
import { describe, expect, it } from "vitest";

import { FighterCard } from "./FighterCard";

describe("FighterCard", () => {
  it("renders name, record, key stat and an avatar (list-row)", () => {
    render(
      <FighterCard
        name="Ilia Topuria"
        record="16-0-0"
        keyStat={{ label: "KO/TKO", value: 9 }}
        variant="list-row"
      />
    );
    expect(screen.getByText("Ilia Topuria")).toBeInTheDocument();
    expect(screen.getByText("16-0-0")).toBeInTheDocument();
    expect(screen.getByText("9")).toBeInTheDocument();
    expect(screen.getByText("KO/TKO")).toBeInTheDocument();
    // avatar fallback (no src) exposes an accessible image
    expect(screen.getByRole("img", { name: "Ilia Topuria" })).toBeInTheDocument();
  });

  it("renders the grid-card variant", () => {
    render(<FighterCard name="Max Holloway" record="26-7-0" variant="grid-card" />);
    expect(screen.getByText("Max Holloway")).toBeInTheDocument();
    expect(screen.getByText("26-7-0")).toBeInTheDocument();
  });

  it("wraps the whole card in a link when href is provided", () => {
    render(
      <FighterCard
        name="Jon Jones"
        record="27-1-0"
        variant="list-row"
        href="/ufc/fighter/jon-jones"
      />
    );
    const link = screen.getByRole("link", { name: /Jon Jones/ });
    expect(link).toHaveAttribute("href", "/ufc/fighter/jon-jones");
  });

  it("renders a plain (non-link) card when href is omitted", () => {
    render(<FighterCard name="Jon Jones" record="27-1-0" variant="list-row" />);
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("has no axe violations (list-row, linked)", async () => {
    const { container } = render(
      <FighterCard
        name="Ilia Topuria"
        record="16-0-0"
        keyStat={{ label: "KO/TKO", value: 9 }}
        variant="list-row"
        href="/ufc/fighter/ilia-topuria"
      />
    );
    expect(await axe(container)).toHaveNoViolations();
  });

  it("has no axe violations (grid-card)", async () => {
    const { container } = render(
      <FighterCard name="Max Holloway" record="26-7-0" variant="grid-card" />
    );
    expect(await axe(container)).toHaveNoViolations();
  });

  it("renders without record when prop is omitted (directory use)", () => {
    render(<FighterCard name="Conor McGregor" variant="grid-card" />);
    expect(screen.getByText("Conor McGregor")).toBeInTheDocument();
  });
});
