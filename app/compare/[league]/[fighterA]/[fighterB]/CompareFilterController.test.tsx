import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi, beforeEach } from "vitest";

// next/image mock — must appear before component imports (hoisting requirement)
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

vi.mock("sonner", () => ({ toast: vi.fn() }));

const mockReplace = vi.fn();
const writeText = vi.fn();
const MOCK_PATHNAME = "/compare/ufc/ilia-topuria/max-holloway";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: mockReplace }),
  usePathname: () => MOCK_PATHNAME,
}));

import { CompareFilterController } from "./CompareFilterController";
import type { FighterComparisonInfo } from "@/app/components/composite/ComparisonView";
import type { ComparisonViewStatRow } from "@/app/components/composite/ComparisonView";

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
  ],
  situationalStats: { ...SITUATIONAL_STATS, sigStrikesLanded: 210 },
};

const COMPARISON_ROWS: ComparisonViewStatRow[] = [
  { label: "Sig. Strikes", leftValue: 120, rightValue: 210, favored: "right" },
  { label: "Takedowns", leftValue: 15, rightValue: 3, favored: "left" },
];

function renderController(
  initialStance: "orthodox" | "southpaw" | "switch" | null = null,
  initialRound: number | null = null
) {
  return render(
    <CompareFilterController
      fighterA={FIGHTER_A}
      fighterB={FIGHTER_B}
      comparisonRows={COMPARISON_ROWS}
      initialStance={initialStance}
      initialRound={initialRound}
    />
  );
}

beforeEach(() => {
  mockReplace.mockReset();
  writeText.mockReset();
  Object.defineProperty(navigator, "clipboard", {
    value: { writeText },
    writable: true,
    configurable: true,
  });
});

// ── Tests ─────────────────────────────────────────────────────────────────────

describe("CompareFilterController — rendering", () => {
  it("renders ComparisonViewTemplate (main element present)", () => {
    renderController();
    expect(screen.getByRole("main")).toBeInTheDocument();
  });

  it("renders both fighter names", () => {
    renderController();
    const main = screen.getByRole("main");
    expect(main.textContent).toContain("Ilia Topuria");
    expect(main.textContent).toContain("Max Holloway");
  });

  it("renders filter chips in interactive mode (not aria-disabled)", () => {
    renderController();
    const orthodox = screen.getByRole("button", { name: "Orthodox" });
    expect(orthodox).not.toHaveAttribute("aria-disabled");
  });

  it("renders the ShareableLinkCopy share button", () => {
    renderController();
    expect(screen.getByRole("button", { name: /share/i })).toBeInTheDocument();
  });

  it("share button URL includes stance and round params when set", async () => {
    writeText.mockResolvedValue(undefined);
    render(
      <CompareFilterController
        fighterA={FIGHTER_A}
        fighterB={FIGHTER_B}
        comparisonRows={COMPARISON_ROWS}
        initialStance="orthodox"
        initialRound={2}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: /share/i }));
    await waitFor(() =>
      expect(writeText).toHaveBeenCalledWith(expect.stringContaining("stance=orthodox"))
    );
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining("round=2"));
  });
});

describe("CompareFilterController — URL updates via onFilterChange", () => {
  it("calls router.replace with ?stance=orthodox when Orthodox chip is clicked", () => {
    renderController();
    fireEvent.click(screen.getByRole("button", { name: "Orthodox" }));
    expect(mockReplace).toHaveBeenCalledWith(`${MOCK_PATHNAME}?stance=orthodox`);
  });

  it("calls router.replace with ?stance=southpaw when Southpaw chip is clicked", () => {
    renderController();
    fireEvent.click(screen.getByRole("button", { name: "Southpaw" }));
    expect(mockReplace).toHaveBeenCalledWith(`${MOCK_PATHNAME}?stance=southpaw`);
  });

  it("calls router.replace with ?round=3 when R3 chip is clicked", () => {
    renderController();
    fireEvent.click(screen.getByRole("button", { name: "R3" }));
    expect(mockReplace).toHaveBeenCalledWith(`${MOCK_PATHNAME}?round=3`);
  });

  it("calls router.replace with both params when stance is active and round is clicked", () => {
    renderController();
    fireEvent.click(screen.getByRole("button", { name: "Orthodox" }));
    mockReplace.mockReset();
    fireEvent.click(screen.getByRole("button", { name: "R2" }));
    expect(mockReplace).toHaveBeenCalledWith(`${MOCK_PATHNAME}?stance=orthodox&round=2`);
  });

  it("calls router.replace without query string when active stance is deselected", () => {
    renderController();
    fireEvent.click(screen.getByRole("button", { name: "Orthodox" })); // activate
    mockReplace.mockReset();
    fireEvent.click(screen.getByRole("button", { name: "Orthodox" })); // deactivate
    expect(mockReplace).toHaveBeenCalledWith(MOCK_PATHNAME);
  });
});

describe("CompareFilterController — UTM / non-filter param preservation", () => {
  it("preserves non-filter params in URL when a filter chip is clicked", () => {
    render(
      <CompareFilterController
        fighterA={FIGHTER_A}
        fighterB={FIGHTER_B}
        comparisonRows={COMPARISON_ROWS}
        initialStance={null}
        initialRound={null}
        preservedParams={{ utm_source: "share" }}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: "Orthodox" }));
    expect(mockReplace).toHaveBeenCalledWith(`${MOCK_PATHNAME}?utm_source=share&stance=orthodox`);
  });

  it("share URL includes preserved non-filter params", async () => {
    writeText.mockResolvedValue(undefined);
    render(
      <CompareFilterController
        fighterA={FIGHTER_A}
        fighterB={FIGHTER_B}
        comparisonRows={COMPARISON_ROWS}
        initialStance={null}
        initialRound={null}
        preservedParams={{ utm_source: "share" }}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: /share/i }));
    await waitFor(() =>
      expect(writeText).toHaveBeenCalledWith(expect.stringContaining("utm_source=share"))
    );
  });
});

describe("CompareFilterController — initial filter state from URL params", () => {
  it("Orthodox chip starts active when initialStance='orthodox'", () => {
    renderController("orthodox");
    expect(screen.getByRole("button", { name: "Orthodox" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
  });

  it("R2 chip starts active when initialRound=2", () => {
    renderController(null, 2);
    expect(screen.getByRole("button", { name: "R2" })).toHaveAttribute("aria-pressed", "true");
  });

  it("no chips active when initialStance and initialRound are null", () => {
    renderController(null, null);
    // Filter to only chip buttons (those with aria-pressed); excludes ShareableLinkCopy share button.
    const chipBtns = screen
      .getAllByRole("button")
      .filter((btn) => btn.hasAttribute("aria-pressed"));
    for (const btn of chipBtns) {
      expect(btn).toHaveAttribute("aria-pressed", "false");
    }
  });
});
