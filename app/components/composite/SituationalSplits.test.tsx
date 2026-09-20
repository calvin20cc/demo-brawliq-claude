import { fireEvent, render, screen } from "@testing-library/react";
import { axe } from "vitest-axe";
import { describe, expect, it, vi } from "vitest";

import { SituationalSplits, SituationalSplitsSkeleton } from "./SituationalSplits";
import type { SituationalStatsDisplay } from "./SituationalSplits";

const STATS: SituationalStatsDisplay = {
  sigStrikesLanded: 120,
  sigStrikesAttempted: 200,
  takedownsLanded: 15,
  takedownsAttempted: 25,
  controlTimeSeconds: 300,
  knockdowns: 4,
  sampleSize: 18,
};

const STATS_B: SituationalStatsDisplay = {
  sigStrikesLanded: 90,
  sigStrikesAttempted: 180,
  takedownsLanded: 8,
  takedownsAttempted: 20,
  controlTimeSeconds: 120,
  knockdowns: 2,
  sampleSize: 15,
};

const LOW_SAMPLE_STATS_B: SituationalStatsDisplay = { ...STATS_B, sampleSize: 8 };

const LOW_SAMPLE_STATS: SituationalStatsDisplay = { ...STATS, sampleSize: 5 };
const ZERO_SAMPLE_STATS: SituationalStatsDisplay = {
  sigStrikesLanded: 0,
  sigStrikesAttempted: 0,
  takedownsLanded: 0,
  takedownsAttempted: 0,
  controlTimeSeconds: 0,
  knockdowns: 0,
  sampleSize: 0,
};

describe("SituationalSplits — default filter props (URL-driven initialization)", () => {
  it("Orthodox chip starts with aria-pressed=true when defaultStance='orthodox'", () => {
    render(<SituationalSplits stats={STATS} defaultStance="orthodox" />);
    expect(screen.getByRole("button", { name: "Orthodox" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    expect(screen.getByRole("button", { name: "Southpaw" })).toHaveAttribute(
      "aria-pressed",
      "false"
    );
    expect(screen.getByRole("button", { name: "Switch" })).toHaveAttribute("aria-pressed", "false");
  });

  it("R3 chip starts with aria-pressed=true when defaultRound=3", () => {
    render(<SituationalSplits stats={STATS} defaultRound={3} />);
    expect(screen.getByRole("button", { name: "R3" })).toHaveAttribute("aria-pressed", "true");
    for (const r of ["R1", "R2", "R4", "R5"]) {
      expect(screen.getByRole("button", { name: r })).toHaveAttribute("aria-pressed", "false");
    }
  });

  it("all chips start with aria-pressed=false when no default props provided (regression guard)", () => {
    render(<SituationalSplits stats={STATS} />);
    for (const btn of screen.getAllByRole("button")) {
      expect(btn).toHaveAttribute("aria-pressed", "false");
    }
  });

  it("updates chips when defaultStance prop changes after mount (back/forward nav sync)", () => {
    const { rerender } = render(<SituationalSplits stats={STATS} />);
    expect(screen.getByRole("button", { name: "Orthodox" })).toHaveAttribute(
      "aria-pressed",
      "false"
    );
    rerender(<SituationalSplits stats={STATS} defaultStance="orthodox" />);
    expect(screen.getByRole("button", { name: "Orthodox" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
  });
});

describe("SituationalSplits — chip rendering", () => {
  it("renders Orthodox, Southpaw, and Switch stance chips", () => {
    render(<SituationalSplits stats={STATS} />);
    expect(screen.getByRole("button", { name: "Orthodox" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Southpaw" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Switch" })).toBeInTheDocument();
  });

  it("renders R1 through R5 round chips", () => {
    render(<SituationalSplits stats={STATS} />);
    for (const r of ["R1", "R2", "R3", "R4", "R5"]) {
      expect(screen.getByRole("button", { name: r })).toBeInTheDocument();
    }
  });

  it("all chips start with aria-pressed=false when no filter is active", () => {
    render(<SituationalSplits stats={STATS} />);
    const allButtons = screen.getAllByRole("button");
    for (const btn of allButtons) {
      expect(btn).toHaveAttribute("aria-pressed", "false");
    }
  });
});

describe("SituationalSplits — stance filter interaction", () => {
  it("sets Orthodox aria-pressed to true and others to false after clicking it", () => {
    render(<SituationalSplits stats={STATS} />);
    fireEvent.click(screen.getByRole("button", { name: "Orthodox" }));
    expect(screen.getByRole("button", { name: "Orthodox" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    expect(screen.getByRole("button", { name: "Southpaw" })).toHaveAttribute(
      "aria-pressed",
      "false"
    );
    expect(screen.getByRole("button", { name: "Switch" })).toHaveAttribute("aria-pressed", "false");
  });

  it("deselects an active stance chip when clicked again", () => {
    render(<SituationalSplits stats={STATS} />);
    fireEvent.click(screen.getByRole("button", { name: "Orthodox" }));
    fireEvent.click(screen.getByRole("button", { name: "Orthodox" }));
    expect(screen.getByRole("button", { name: "Orthodox" })).toHaveAttribute(
      "aria-pressed",
      "false"
    );
  });
});

describe("SituationalSplits — round filter interaction", () => {
  it("sets R3 aria-pressed to true and others to false after clicking it", () => {
    render(<SituationalSplits stats={STATS} />);
    fireEvent.click(screen.getByRole("button", { name: "R3" }));
    expect(screen.getByRole("button", { name: "R3" })).toHaveAttribute("aria-pressed", "true");
    for (const r of ["R1", "R2", "R4", "R5"]) {
      expect(screen.getByRole("button", { name: r })).toHaveAttribute("aria-pressed", "false");
    }
  });
});

describe("SituationalSplits — onFilterChange callback", () => {
  it("calls onFilterChange with ('orthodox', null) after clicking Orthodox", () => {
    const onFilterChange = vi.fn();
    render(<SituationalSplits stats={STATS} onFilterChange={onFilterChange} />);
    fireEvent.click(screen.getByRole("button", { name: "Orthodox" }));
    expect(onFilterChange).toHaveBeenCalledWith("orthodox", null);
  });

  it("calls onFilterChange with (null, 3) after clicking R3", () => {
    const onFilterChange = vi.fn();
    render(<SituationalSplits stats={STATS} onFilterChange={onFilterChange} />);
    fireEvent.click(screen.getByRole("button", { name: "R3" }));
    expect(onFilterChange).toHaveBeenCalledWith(null, 3);
  });

  it("calls onFilterChange with (null, null) after deselecting the active stance chip", () => {
    const onFilterChange = vi.fn();
    render(<SituationalSplits stats={STATS} onFilterChange={onFilterChange} />);
    fireEvent.click(screen.getByRole("button", { name: "Orthodox" })); // activate
    fireEvent.click(screen.getByRole("button", { name: "Orthodox" })); // deactivate
    expect(onFilterChange).toHaveBeenLastCalledWith(null, null);
  });
});

describe("SituationalSplits — loading and result panel", () => {
  it("does not render the stat grid when isLoading={true}", () => {
    render(<SituationalSplits stats={STATS} isLoading={true} />);
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("shows no-data message when sampleSize === 0 and not loading", () => {
    render(<SituationalSplits stats={ZERO_SAMPLE_STATS} isLoading={false} />);
    expect(screen.getByText("No data for this filter.")).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("shows the limited-data warning when sampleSize < 10 and not loading", () => {
    render(<SituationalSplits stats={LOW_SAMPLE_STATS} isLoading={false} />);
    expect(screen.getByText(/Limited data \(n=5\)/)).toBeInTheDocument();
  });

  it("does not show the limited-data warning when sampleSize >= 10 and not loading", () => {
    render(<SituationalSplits stats={STATS} isLoading={false} />);
    expect(screen.queryByText(/Limited data/)).not.toBeInTheDocument();
  });
});

describe("SituationalSplits — ARIA group semantics", () => {
  it("stance filter group has role=group with appropriate aria-label", () => {
    render(<SituationalSplits stats={STATS} />);
    expect(screen.getByRole("group", { name: "Filter by opponent stance" })).toBeInTheDocument();
  });

  it("round filter group has role=group with appropriate aria-label", () => {
    render(<SituationalSplits stats={STATS} />);
    expect(screen.getByRole("group", { name: "Filter by round" })).toBeInTheDocument();
  });
});

describe("SituationalSplitsSkeleton", () => {
  it("renders with aria-hidden=true", () => {
    const { container } = render(<SituationalSplitsSkeleton />);
    expect(container.firstChild).toHaveAttribute("aria-hidden", "true");
  });
});

describe("SituationalSplits — disabled (shared-link variant)", () => {
  it("all stance chip buttons have aria-disabled=true and tabIndex=-1 when disabled=true", () => {
    render(<SituationalSplits stats={STATS} disabled={true} />);
    for (const name of ["Orthodox", "Southpaw", "Switch"]) {
      const btn = screen.getByRole("button", { name });
      expect(btn).toHaveAttribute("aria-disabled", "true");
      expect(btn).toHaveAttribute("tabIndex", "-1");
    }
  });

  it("all round chip buttons have aria-disabled=true and tabIndex=-1 when disabled=true", () => {
    render(<SituationalSplits stats={STATS} disabled={true} />);
    for (const name of ["R1", "R2", "R3", "R4", "R5"]) {
      const btn = screen.getByRole("button", { name });
      expect(btn).toHaveAttribute("aria-disabled", "true");
      expect(btn).toHaveAttribute("tabIndex", "-1");
    }
  });

  it("clicking a chip when disabled does not change aria-pressed state", () => {
    render(<SituationalSplits stats={STATS} disabled={true} />);
    const orthodoxBtn = screen.getByRole("button", { name: "Orthodox" });
    expect(orthodoxBtn).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(orthodoxBtn);
    expect(orthodoxBtn).toHaveAttribute("aria-pressed", "false");
  });

  it("chip buttons do not have aria-disabled when disabled is not set", () => {
    render(<SituationalSplits stats={STATS} />);
    const orthodoxBtn = screen.getByRole("button", { name: "Orthodox" });
    expect(orthodoxBtn).not.toHaveAttribute("aria-disabled");
  });
});

describe("SituationalSplits — Reset filters button", () => {
  it("does not render 'Reset filters' when no filter is active", () => {
    render(<SituationalSplits stats={STATS} />);
    expect(screen.queryByRole("button", { name: "Reset filters" })).not.toBeInTheDocument();
  });

  it("shows 'Reset filters' button after a stance chip is selected", () => {
    render(<SituationalSplits stats={STATS} />);
    fireEvent.click(screen.getByRole("button", { name: "Southpaw" }));
    expect(screen.getByRole("button", { name: "Reset filters" })).toBeInTheDocument();
  });

  it("shows 'Reset filters' button after a round chip is selected", () => {
    render(<SituationalSplits stats={STATS} />);
    fireEvent.click(screen.getByRole("button", { name: "R2" }));
    expect(screen.getByRole("button", { name: "Reset filters" })).toBeInTheDocument();
  });

  it("clicking 'Reset filters' clears chips, hides itself, and calls onFilterChange(null, null)", () => {
    const onFilterChange = vi.fn();
    render(<SituationalSplits stats={STATS} onFilterChange={onFilterChange} />);
    fireEvent.click(screen.getByRole("button", { name: "Orthodox" }));
    fireEvent.click(screen.getByRole("button", { name: "R1" }));
    onFilterChange.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "Reset filters" }));
    expect(onFilterChange).toHaveBeenCalledWith(null, null);
    expect(screen.queryByRole("button", { name: "Reset filters" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Orthodox" })).toHaveAttribute(
      "aria-pressed",
      "false"
    );
    expect(screen.getByRole("button", { name: "R1" })).toHaveAttribute("aria-pressed", "false");
  });

  it("does not render 'Reset filters' when disabled=true even if defaultStance is set", () => {
    render(<SituationalSplits stats={STATS} disabled={true} defaultStance="orthodox" />);
    expect(screen.queryByRole("button", { name: "Reset filters" })).not.toBeInTheDocument();
  });
});

describe("SituationalSplits — two-fighter layout (statsB)", () => {
  it("renders fighter name headings when labelA, labelB, and statsB are provided", () => {
    render(
      <SituationalSplits stats={STATS} statsB={STATS_B} labelA="Fighter A" labelB="Fighter B" />
    );
    expect(screen.getByRole("heading", { name: "Fighter A" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Fighter B" })).toBeInTheDocument();
  });

  it("renders two stat grids when statsB is provided", () => {
    render(<SituationalSplits stats={STATS} statsB={STATS_B} />);
    expect(screen.getAllByRole("table")).toHaveLength(2);
  });

  it("renders one stat grid when statsB is not provided (backward compat)", () => {
    render(<SituationalSplits stats={STATS} />);
    expect(screen.getAllByRole("table")).toHaveLength(1);
  });

  it("shows Limited data warning in second panel when statsB.sampleSize < 10", () => {
    render(<SituationalSplits stats={STATS} statsB={LOW_SAMPLE_STATS_B} />);
    expect(screen.getByText(/Limited data \(n=8\)/)).toBeInTheDocument();
  });
});

describe("SituationalSplits — regression guard", () => {
  it("chip buttons have aria-pressed=false and no Reset button in initial single-fighter state", () => {
    render(<SituationalSplits stats={STATS} />);
    const chipButtons = screen
      .getAllByRole("button")
      .filter((btn) => btn.hasAttribute("aria-pressed"));
    expect(chipButtons).toHaveLength(8); // 3 stances + 5 rounds
    for (const btn of chipButtons) {
      expect(btn).toHaveAttribute("aria-pressed", "false");
    }
    expect(screen.queryByRole("button", { name: "Reset filters" })).not.toBeInTheDocument();
  });
});

describe("SituationalSplits — axe", () => {
  it("has no axe violations (unfiltered state)", async () => {
    const { container } = render(<SituationalSplits stats={STATS} />);
    expect(await axe(container)).toHaveNoViolations();
  });

  it("has no axe violations (with active stance filter)", async () => {
    const { container } = render(<SituationalSplits stats={STATS} />);
    fireEvent.click(screen.getByRole("button", { name: "Orthodox" }));
    expect(await axe(container)).toHaveNoViolations();
  });

  it("has no axe violations when isLoading={true}", async () => {
    const { container } = render(<SituationalSplits stats={STATS} isLoading={true} />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
