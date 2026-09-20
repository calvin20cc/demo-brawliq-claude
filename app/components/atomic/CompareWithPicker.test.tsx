import { vi, describe, it, expect, beforeEach, afterEach } from "vitest";

const mockPush = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush }),
}));

import { act, fireEvent, render, screen } from "@testing-library/react";
import { CompareWithPicker } from "./CompareWithPicker";

// ── Helpers ───────────────────────────────────────────────────────────────────

const PLACEHOLDER = "Search fighters…";
const CURRENT_SLUG = "ilia-topuria";
const LEAGUE = "ufc";

const mockFetch = vi.fn();

function stubFetch(
  results: Array<{ type: string; label: string; sublabel?: string; href: string }> = []
) {
  mockFetch.mockResolvedValue({
    ok: true,
    json: () => Promise.resolve({ results }),
  });
}

function renderPicker(fighterSlug = CURRENT_SLUG, league = LEAGUE) {
  return render(<CompareWithPicker league={league} fighterSlug={fighterSlug} />);
}

beforeEach(() => {
  vi.stubGlobal("fetch", mockFetch);
  mockPush.mockClear();
  mockFetch.mockReset();
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

// ── Tests ─────────────────────────────────────────────────────────────────────

describe("CompareWithPicker — idle state", () => {
  it("renders 'Compare with…' button", () => {
    renderPicker();
    expect(screen.getByRole("button", { name: /compare with/i })).toBeInTheDocument();
  });

  it("does not render the picker dialog before button is clicked", () => {
    renderPicker();
    expect(screen.queryByPlaceholderText(PLACEHOLDER)).not.toBeInTheDocument();
  });
});

describe("CompareWithPicker — open/close", () => {
  it("opens the picker dialog when the button is clicked", async () => {
    renderPicker();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /compare with/i }));
    });
    expect(screen.getByPlaceholderText(PLACEHOLDER)).toBeInTheDocument();
  });

  it("closes the picker when Escape is pressed", async () => {
    renderPicker();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /compare with/i }));
    });
    const input = screen.getByPlaceholderText(PLACEHOLDER);
    fireEvent.keyDown(input, { key: "Escape" });
    await act(async () => {});
    expect(screen.queryByPlaceholderText(PLACEHOLDER)).not.toBeInTheDocument();
  });
});

describe("CompareWithPicker — search fetch", () => {
  it("does not fetch when query is fewer than 2 characters", async () => {
    stubFetch();
    renderPicker();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /compare with/i }));
    });
    const input = screen.getByPlaceholderText(PLACEHOLDER);
    fireEvent.change(input, { target: { value: "m" } });
    await act(async () => {
      await vi.runAllTimersAsync();
    });
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("fetches after 300ms debounce when query has 2+ characters", async () => {
    stubFetch();
    renderPicker();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /compare with/i }));
    });
    const input = screen.getByPlaceholderText(PLACEHOLDER);
    fireEvent.change(input, { target: { value: "max" } });
    await act(async () => {
      await vi.runAllTimersAsync();
    });
    expect(mockFetch).toHaveBeenCalledWith(
      `/api/search/suggestions?q=max&league=${LEAGUE}`,
      expect.objectContaining({ signal: expect.any(AbortSignal) })
    );
  });

  it("does not fetch before debounce expires", async () => {
    stubFetch();
    renderPicker();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /compare with/i }));
    });
    const input = screen.getByPlaceholderText(PLACEHOLDER);
    fireEvent.change(input, { target: { value: "max" } });
    await act(async () => {
      vi.advanceTimersByTime(200);
    });
    expect(mockFetch).not.toHaveBeenCalled();
  });
});

describe("CompareWithPicker — results filtering", () => {
  it("shows only fighter results (filters out fight and event types)", async () => {
    stubFetch([
      {
        type: "fighter",
        label: "Max Holloway",
        sublabel: "UFC · Active",
        href: "/ufc/fighter/max-holloway",
      },
      {
        type: "fight",
        label: "Max Holloway vs. Calvin Kattar",
        sublabel: "UFC Fight Night",
        href: "/ufc/fight/xxx/max-vs-calvin",
      },
      {
        type: "event",
        label: "UFC Fight Night 185",
        sublabel: "Jan 15, 2025",
        href: "/ufc/event/ufc-fight-night-185",
      },
    ]);
    renderPicker();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /compare with/i }));
    });
    const input = screen.getByPlaceholderText(PLACEHOLDER);
    fireEvent.change(input, { target: { value: "max" } });
    await act(async () => {
      await vi.runAllTimersAsync();
    });
    expect(screen.getByText("Max Holloway")).toBeInTheDocument();
    expect(screen.queryByText("Max Holloway vs. Calvin Kattar")).not.toBeInTheDocument();
    expect(screen.queryByText("UFC Fight Night 185")).not.toBeInTheDocument();
  });

  it("excludes the current fighter from results", async () => {
    stubFetch([
      {
        type: "fighter",
        label: "Ilia Topuria",
        sublabel: "UFC · Active",
        href: `/ufc/fighter/${CURRENT_SLUG}`,
      },
      {
        type: "fighter",
        label: "Max Holloway",
        sublabel: "UFC · Active",
        href: "/ufc/fighter/max-holloway",
      },
    ]);
    renderPicker();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /compare with/i }));
    });
    const input = screen.getByPlaceholderText(PLACEHOLDER);
    fireEvent.change(input, { target: { value: "top" } });
    await act(async () => {
      await vi.runAllTimersAsync();
    });
    expect(screen.queryByText("Ilia Topuria")).not.toBeInTheDocument();
    expect(screen.getByText("Max Holloway")).toBeInTheDocument();
  });

  it("shows 'No fighters found.' when results are empty after filtering", async () => {
    stubFetch([]);
    renderPicker();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /compare with/i }));
    });
    const input = screen.getByPlaceholderText(PLACEHOLDER);
    fireEvent.change(input, { target: { value: "xyz" } });
    await act(async () => {
      await vi.runAllTimersAsync();
    });
    expect(screen.getByText("No fighters found.")).toBeInTheDocument();
  });
});

describe("CompareWithPicker — navigation", () => {
  it("navigates to canonical compare URL with slugs in alphabetical order", async () => {
    stubFetch([
      {
        type: "fighter",
        label: "Max Holloway",
        sublabel: "UFC · Active",
        href: "/ufc/fighter/max-holloway",
      },
    ]);
    renderPicker("ilia-topuria");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /compare with/i }));
    });
    const input = screen.getByPlaceholderText(PLACEHOLDER);
    fireEvent.change(input, { target: { value: "max" } });
    await act(async () => {
      await vi.runAllTimersAsync();
    });
    fireEvent.click(screen.getByText("Max Holloway"));
    // "ilia-topuria" < "max-holloway" → ilia is slugA
    expect(mockPush).toHaveBeenCalledWith("/compare/ufc/ilia-topuria/max-holloway");
  });

  it("reverses slug order when selected slug is alphabetically first", async () => {
    stubFetch([
      {
        type: "fighter",
        label: "Alexander Volkanovski",
        sublabel: "UFC · Active",
        href: "/ufc/fighter/alexander-volkanovski",
      },
    ]);
    renderPicker("ilia-topuria");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /compare with/i }));
    });
    const input = screen.getByPlaceholderText(PLACEHOLDER);
    fireEvent.change(input, { target: { value: "alex" } });
    await act(async () => {
      await vi.runAllTimersAsync();
    });
    fireEvent.click(screen.getByText("Alexander Volkanovski"));
    // "alexander-volkanovski" < "ilia-topuria" → alexander is slugA
    expect(mockPush).toHaveBeenCalledWith("/compare/ufc/alexander-volkanovski/ilia-topuria");
  });

  it("closes the picker after navigating", async () => {
    stubFetch([
      {
        type: "fighter",
        label: "Max Holloway",
        sublabel: "UFC · Active",
        href: "/ufc/fighter/max-holloway",
      },
    ]);
    renderPicker();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /compare with/i }));
    });
    const input = screen.getByPlaceholderText(PLACEHOLDER);
    fireEvent.change(input, { target: { value: "max" } });
    await act(async () => {
      await vi.runAllTimersAsync();
    });
    fireEvent.click(screen.getByText("Max Holloway"));
    await act(async () => {});
    expect(screen.queryByPlaceholderText(PLACEHOLDER)).not.toBeInTheDocument();
  });
});

describe("CompareWithPicker — keyboard navigation", () => {
  it("arrow keys move selection through list items (AC4)", async () => {
    // jsdom doesn't implement scrollIntoView; cmdk calls it on selection change
    Element.prototype.scrollIntoView = vi.fn();
    stubFetch([
      {
        type: "fighter",
        label: "Max Holloway",
        sublabel: "UFC · Active",
        href: "/ufc/fighter/max-holloway",
      },
      {
        type: "fighter",
        label: "Islam Makhachev",
        sublabel: "UFC · Active",
        href: "/ufc/fighter/islam-makhachev",
      },
    ]);
    renderPicker();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /compare with/i }));
    });
    const input = screen.getByPlaceholderText(PLACEHOLDER);
    fireEvent.change(input, { target: { value: "ma" } });
    await act(async () => {
      await vi.runAllTimersAsync();
    });
    expect(screen.getByText("Max Holloway")).toBeInTheDocument();
    // ArrowDown from the input moves cmdk selection to the first option
    fireEvent.keyDown(input, { key: "ArrowDown" });
    await act(async () => {});
    const options = screen.getAllByRole("option");
    expect(options.some((el) => el.getAttribute("data-selected") === "true")).toBe(true);
  });
});
