import { fireEvent, render, screen, within } from "@testing-library/react";
import { axe } from "vitest-axe";
import { describe, expect, it, vi } from "vitest";

// Must mock next/image before importing components that use it (FighterAvatar).
vi.mock("next/image", () => ({
  default: ({
    src,
    alt,
    width,
    height,
    className,
  }: {
    src: string;
    alt: string;
    width: number;
    height: number;
    className?: string;
  }) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={alt} width={width} height={height} className={className} />
  ),
}));

import { ComparisonView, ComparisonViewSkeleton } from "./ComparisonView";
import type {
  FighterComparisonInfo,
  ComparisonViewStatRow,
  ComparisonViewPrediction,
} from "./ComparisonView";

// ── Fixtures ──────────────────────────────────────────────────────────────────

const SITUATIONAL_STATS = {
  sigStrikesLanded: 120,
  sigStrikesAttempted: 200,
  takedownsLanded: 15,
  takedownsAttempted: 25,
  controlTimeSeconds: 300,
  knockdowns: 4,
  sampleSize: 18,
};

const FIGHTER_A: FighterComparisonInfo = {
  name: "Ilia Topuria",
  slug: "ilia-topuria",
  record: "16-0-0",
  rounds: [
    {
      roundNumber: 1,
      sigStrikesLanded: 42,
      sigStrikesAttempted: 68,
      takedownsLanded: 1,
      knockdowns: 1,
    },
    {
      roundNumber: 2,
      sigStrikesLanded: 35,
      sigStrikesAttempted: 55,
      takedownsLanded: 0,
      knockdowns: 0,
    },
  ],
  situationalStats: SITUATIONAL_STATS,
};

const FIGHTER_B: FighterComparisonInfo = {
  name: "Max Holloway",
  slug: "max-holloway",
  record: "26-7-0",
  rounds: [
    {
      roundNumber: 1,
      sigStrikesLanded: 55,
      sigStrikesAttempted: 80,
      takedownsLanded: 0,
      knockdowns: 0,
    },
    {
      roundNumber: 2,
      sigStrikesLanded: 48,
      sigStrikesAttempted: 70,
      takedownsLanded: 0,
      knockdowns: 0,
    },
  ],
  situationalStats: { ...SITUATIONAL_STATS, sigStrikesLanded: 210 },
};

const COMPARISON_ROWS: ComparisonViewStatRow[] = [
  {
    label: "Sig. Strikes",
    leftValue: 120,
    rightValue: 210,
    favored: "right",
    tooltip: "Total significant strikes landed",
  },
  { label: "Takedowns", leftValue: 15, rightValue: 3, favored: "left" },
];

function renderInteractive(prediction?: ComparisonViewPrediction | null) {
  return render(
    <ComparisonView
      fighterA={FIGHTER_A}
      fighterB={FIGHTER_B}
      comparisonRows={COMPARISON_ROWS}
      prediction={prediction}
      variant="interactive"
    />
  );
}

function renderSharedLink() {
  return render(
    <ComparisonView
      fighterA={FIGHTER_A}
      fighterB={FIGHTER_B}
      comparisonRows={COMPARISON_ROWS}
      variant="shared-link"
    />
  );
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe("ComparisonView — structure", () => {
  it("renders an <article> as the root element", () => {
    renderInteractive();
    expect(screen.getByRole("article")).toBeInTheDocument();
  });

  it("renders both fighter names in the article", () => {
    renderInteractive();
    const article = screen.getByRole("article");
    expect(article.textContent).toContain("Ilia Topuria");
    expect(article.textContent).toContain("Max Holloway");
  });

  it("renders fighter records when provided", () => {
    renderInteractive();
    expect(screen.getByRole("article").textContent).toContain("16-0-0");
    expect(screen.getByRole("article").textContent).toContain("26-7-0");
  });

  it("renders the unavailable state when prediction is undefined (not passed)", () => {
    renderInteractive();
    expect(screen.getByText(/prediction temporarily unavailable/i)).toBeInTheDocument();
  });

  it("renders the unavailable state when prediction is null (service down / insufficient history)", () => {
    renderInteractive(null);
    expect(screen.getByText(/prediction temporarily unavailable/i)).toBeInTheDocument();
  });

  it("renders a real PredictionBar when a prediction is provided", () => {
    renderInteractive({
      probFighterA: 0.64,
      confidenceLow: 0.55,
      confidenceHigh: 0.73,
      confident: true,
    });
    expect(
      screen.getByRole("img", { name: /favors ilia topuria with 64% probability/i })
    ).toBeInTheDocument();
  });

  it("favors fighter B when probFighterA is below 0.5", () => {
    renderInteractive({
      probFighterA: 0.3,
      confidenceLow: 0.2,
      confidenceHigh: 0.4,
      confident: true,
    });
    expect(
      screen.getByRole("img", { name: /favors max holloway with 70% probability/i })
    ).toBeInTheDocument();
  });

  // PredictionBar's fill always starts at the left regardless of which fighter is
  // favored — this visible label is the only sighted-user-visible way to tell which
  // name the fill refers to (the aria-label alone isn't enough for sighted users).
  it("shows a visible label naming the favored fighter and percentage", () => {
    renderInteractive({
      probFighterA: 0.64,
      confidenceLow: 0.55,
      confidenceHigh: 0.73,
      confident: true,
    });
    const predictionSection = screen.getByRole("region", { name: /fight prediction/i });
    expect(within(predictionSection).getByText("Ilia Topuria")).toBeInTheDocument();
    expect(within(predictionSection).getByText(/favored/i)).toBeInTheDocument();
    expect(within(predictionSection).getByText("64%")).toBeInTheDocument();
  });

  it("shows the visible label for the correct fighter when fighter B is favored", () => {
    renderInteractive({
      probFighterA: 0.3,
      confidenceLow: 0.2,
      confidenceHigh: 0.4,
      confident: true,
    });
    const predictionSection = screen.getByRole("region", { name: /fight prediction/i });
    expect(within(predictionSection).getByText("Max Holloway")).toBeInTheDocument();
    expect(within(predictionSection).getByText("70%")).toBeInTheDocument();
  });

  it("does not show the favored-fighter label when the prediction is not confident", () => {
    renderInteractive({
      probFighterA: 0.5,
      confidenceLow: 0.45,
      confidenceHigh: 0.55,
      confident: false,
    });
    const predictionSection = screen.getByRole("region", { name: /fight prediction/i });
    expect(within(predictionSection).queryByText(/favored/i)).not.toBeInTheDocument();
  });
});

describe("ComparisonView — paired StatGrid", () => {
  it("renders at least one table", () => {
    renderInteractive();
    expect(screen.getAllByRole("table").length).toBeGreaterThanOrEqual(1);
  });

  it("uses fighter A name as a left column header", () => {
    renderInteractive();
    expect(screen.getByRole("columnheader", { name: "Ilia Topuria" })).toBeInTheDocument();
  });

  it("uses fighter B name as a right column header", () => {
    renderInteractive();
    expect(screen.getByRole("columnheader", { name: "Max Holloway" })).toBeInTheDocument();
  });

  it("renders a <details> tooltip element for stat rows with tooltips", () => {
    const { container } = renderInteractive();
    expect(container.querySelector("details")).toBeInTheDocument();
    expect(screen.getByText("Total significant strikes landed")).toBeInTheDocument();
  });
});

describe("ComparisonView — doubled PerRoundTimeline", () => {
  it("renders fighter A's per-round timeline", () => {
    renderInteractive();
    expect(
      screen.getByRole("img", { name: /per-round breakdown for ilia topuria/i })
    ).toBeInTheDocument();
  });

  it("renders fighter B's per-round timeline", () => {
    renderInteractive();
    expect(
      screen.getByRole("img", { name: /per-round breakdown for max holloway/i })
    ).toBeInTheDocument();
  });
});

describe("ComparisonView — default filter props (URL-driven chip initialization)", () => {
  it("Orthodox chip starts with aria-pressed=true when defaultStance='orthodox'", () => {
    render(
      <ComparisonView
        fighterA={FIGHTER_A}
        fighterB={FIGHTER_B}
        comparisonRows={COMPARISON_ROWS}
        variant="interactive"
        defaultStance="orthodox"
      />
    );
    expect(screen.getByRole("button", { name: "Orthodox" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
  });

  it("R2 chip starts with aria-pressed=true when defaultRound=2", () => {
    render(
      <ComparisonView
        fighterA={FIGHTER_A}
        fighterB={FIGHTER_B}
        comparisonRows={COMPARISON_ROWS}
        variant="interactive"
        defaultRound={2}
      />
    );
    expect(screen.getByRole("button", { name: "R2" })).toHaveAttribute("aria-pressed", "true");
  });
});

describe("ComparisonView — interactive variant", () => {
  it("chip buttons are interactive (no aria-disabled attribute)", () => {
    renderInteractive();
    const buttons = screen.getAllByRole("button");
    for (const btn of buttons) {
      expect(btn).not.toHaveAttribute("aria-disabled");
    }
  });

  it("chip buttons respond to clicks and update aria-pressed", () => {
    renderInteractive();
    const orthodoxBtn = screen.getByRole("button", { name: "Orthodox" });
    expect(orthodoxBtn).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(orthodoxBtn);
    expect(orthodoxBtn).toHaveAttribute("aria-pressed", "true");
  });

  it("calls onFilterChange when a stance chip is clicked", () => {
    const onFilterChange = vi.fn();
    render(
      <ComparisonView
        fighterA={FIGHTER_A}
        fighterB={FIGHTER_B}
        comparisonRows={COMPARISON_ROWS}
        variant="interactive"
        onFilterChange={onFilterChange}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: "Orthodox" }));
    expect(onFilterChange).toHaveBeenCalledWith("orthodox", null);
  });
});

describe("ComparisonView — shared-link variant", () => {
  it("all chip buttons have aria-disabled=true", () => {
    renderSharedLink();
    const buttons = screen.getAllByRole("button");
    for (const btn of buttons) {
      expect(btn).toHaveAttribute("aria-disabled", "true");
    }
  });

  it("all chip buttons have tabIndex=-1", () => {
    renderSharedLink();
    const buttons = screen.getAllByRole("button");
    for (const btn of buttons) {
      expect(btn).toHaveAttribute("tabIndex", "-1");
    }
  });

  it("clicking a chip in shared-link mode does not change aria-pressed", () => {
    renderSharedLink();
    const orthodoxBtn = screen.getByRole("button", { name: "Orthodox" });
    expect(orthodoxBtn).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(orthodoxBtn);
    expect(orthodoxBtn).toHaveAttribute("aria-pressed", "false");
  });
});

describe("ComparisonViewSkeleton", () => {
  it("renders with aria-hidden=true on the root element", () => {
    const { container } = render(<ComparisonViewSkeleton />);
    expect(container.firstChild).toHaveAttribute("aria-hidden", "true");
  });

  it("renders without crashing", () => {
    const { container } = render(<ComparisonViewSkeleton />);
    expect(container.firstChild).toBeTruthy();
  });
});

describe("ComparisonView — axe", () => {
  it("has no axe violations (interactive variant)", async () => {
    const { container } = renderInteractive();
    expect(await axe(container)).toHaveNoViolations();
  });

  it("has no axe violations (shared-link variant)", async () => {
    const { container } = renderSharedLink();
    expect(await axe(container)).toHaveNoViolations();
  });
});
