import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { axe } from "vitest-axe";
import { beforeEach, describe, expect, it, vi, afterEach } from "vitest";

// ── Mocks ─────────────────────────────────────────────────────────────────────

const mockPush = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush }),
}));

const mockFetch = vi.fn();

// ── Helpers ───────────────────────────────────────────────────────────────────

const PLACEHOLDER = "Search fighters, events, fights…";

function makeSuggestions(count = 2) {
  return Array.from({ length: count }, (_, i) => ({
    type: "fighter" as const,
    label: `Fighter ${i + 1}`,
    sublabel: `UFC · Active`,
    href: `/ufc/fighter/fighter-${i + 1}`,
  }));
}

const MIXED_RESULTS = [
  {
    type: "fighter" as const,
    label: "Alex Pereira",
    sublabel: "UFC · Active",
    href: "/ufc/fighter/alex-pereira",
  },
  {
    type: "fight" as const,
    label: "Alex Pereira vs. Jiri Prochazka",
    sublabel: "Ufc 300",
    href: "/ufc/fight/ufc-300/alex-pereira-vs-jiri-prochazka",
  },
  {
    type: "event" as const,
    label: "UFC 300",
    sublabel: "Apr 12, 2025",
    href: "/ufc/event/ufc-300",
  },
];

function stubFetch(
  results: Array<{ type: string; label: string; sublabel?: string; href: string }> = []
) {
  mockFetch.mockResolvedValue({
    ok: true,
    json: () => Promise.resolve({ results }),
  });
}

// ── Import after mocks ────────────────────────────────────────────────────────

import { SearchCommandMenu } from "./SearchCommandMenu";

// ── Setup ─────────────────────────────────────────────────────────────────────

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

describe("SearchCommandMenu", () => {
  describe("initial state", () => {
    it("renders without the dialog visible by default (uncontrolled)", () => {
      render(<SearchCommandMenu />);
      expect(screen.queryByPlaceholderText(PLACEHOLDER)).not.toBeInTheDocument();
    });

    it("renders as open when open=true is passed", () => {
      render(<SearchCommandMenu open={true} onOpenChange={vi.fn()} />);
      expect(screen.getByPlaceholderText(PLACEHOLDER)).toBeInTheDocument();
    });
  });

  describe("/ keyboard shortcut", () => {
    it("opens the menu when / is pressed outside an input", async () => {
      render(<SearchCommandMenu />);
      await act(async () => {
        fireEvent.keyDown(document, { key: "/" });
      });
      expect(screen.getByPlaceholderText(PLACEHOLDER)).toBeInTheDocument();
    });

    it("does NOT open when / is pressed while an input is focused", async () => {
      render(
        <>
          <input data-testid="other-input" />
          <SearchCommandMenu />
        </>
      );
      const input = screen.getByTestId("other-input");
      input.focus();
      await act(async () => {
        fireEvent.keyDown(document, { key: "/" });
      });
      expect(screen.queryByPlaceholderText(PLACEHOLDER)).not.toBeInTheDocument();
    });

    it("does NOT open when / is pressed while a textarea is focused", async () => {
      render(
        <>
          <textarea data-testid="other-textarea" />
          <SearchCommandMenu />
        </>
      );
      const ta = screen.getByTestId("other-textarea");
      ta.focus();
      await act(async () => {
        fireEvent.keyDown(document, { key: "/" });
      });
      expect(screen.queryByPlaceholderText(PLACEHOLDER)).not.toBeInTheDocument();
    });

    it("does NOT open when / is pressed while a contenteditable element is focused", async () => {
      render(
        <>
          <div
            data-testid="editable"
            contentEditable="true"
            tabIndex={0}
            suppressContentEditableWarning
          />
          <SearchCommandMenu />
        </>
      );
      const editable = screen.getByTestId("editable");
      editable.focus();
      // Verify jsdom actually moved focus to the contenteditable element
      expect(document.activeElement).toBe(editable);
      await act(async () => {
        fireEvent.keyDown(document, { key: "/" });
      });
      expect(screen.queryByPlaceholderText(PLACEHOLDER)).not.toBeInTheDocument();
    });
  });

  describe("search fetch", () => {
    it("does NOT fetch when query is fewer than 2 characters", async () => {
      stubFetch();
      render(<SearchCommandMenu open={true} onOpenChange={vi.fn()} />);
      const input = screen.getByPlaceholderText(PLACEHOLDER);
      fireEvent.change(input, { target: { value: "k" } });
      await act(async () => {
        await vi.runAllTimersAsync();
      });
      expect(mockFetch).not.toHaveBeenCalled();
    });

    it("fetches after 300ms debounce when query has 2+ characters", async () => {
      stubFetch();
      render(<SearchCommandMenu open={true} onOpenChange={vi.fn()} />);
      const input = screen.getByPlaceholderText(PLACEHOLDER);
      fireEvent.change(input, { target: { value: "kha" } });
      await act(async () => {
        await vi.runAllTimersAsync();
      });
      expect(mockFetch).toHaveBeenCalledWith(
        "/api/search/suggestions?q=kha",
        expect.objectContaining({ signal: expect.any(AbortSignal) })
      );
    });

    it("includes league param when league prop is provided", async () => {
      stubFetch();
      render(<SearchCommandMenu open={true} onOpenChange={vi.fn()} league="ufc" />);
      const input = screen.getByPlaceholderText(PLACEHOLDER);
      fireEvent.change(input, { target: { value: "kha" } });
      await act(async () => {
        await vi.runAllTimersAsync();
      });
      expect(mockFetch).toHaveBeenCalledWith(
        "/api/search/suggestions?q=kha&league=ufc",
        expect.anything()
      );
    });

    it("does NOT fetch before debounce period expires", async () => {
      stubFetch();
      render(<SearchCommandMenu open={true} onOpenChange={vi.fn()} />);
      const input = screen.getByPlaceholderText(PLACEHOLDER);
      fireEvent.change(input, { target: { value: "kha" } });
      await act(async () => {
        vi.advanceTimersByTime(200);
      });
      expect(mockFetch).not.toHaveBeenCalled();
    });
  });

  describe("results display", () => {
    it("renders suggestion labels in the list", async () => {
      stubFetch(makeSuggestions(2));
      render(<SearchCommandMenu open={true} onOpenChange={vi.fn()} />);
      const input = screen.getByPlaceholderText(PLACEHOLDER);
      fireEvent.change(input, { target: { value: "fighter" } });
      await act(async () => {
        await vi.runAllTimersAsync();
      });
      expect(screen.getByText("Fighter 1")).toBeInTheDocument();
      expect(screen.getByText("Fighter 2")).toBeInTheDocument();
    });

    it("navigates to fighter href when a suggestion is clicked", async () => {
      const suggestions = makeSuggestions(1);
      stubFetch(suggestions);
      render(<SearchCommandMenu open={true} onOpenChange={vi.fn()} />);
      const input = screen.getByPlaceholderText(PLACEHOLDER);
      fireEvent.change(input, { target: { value: "fighter" } });
      await act(async () => {
        await vi.runAllTimersAsync();
      });
      fireEvent.click(screen.getByText("Fighter 1"));
      expect(mockPush).toHaveBeenCalledWith("/ufc/fighter/fighter-1");
    });
  });

  describe("grouped results", () => {
    it("renders section headings for all three entity types when mixed results are shown", async () => {
      stubFetch(MIXED_RESULTS);
      render(<SearchCommandMenu open={true} onOpenChange={vi.fn()} />);
      const input = screen.getByPlaceholderText(PLACEHOLDER);
      fireEvent.change(input, { target: { value: "ufc" } });
      await act(async () => {
        await vi.runAllTimersAsync();
      });
      expect(screen.getByText("Fighters")).toBeInTheDocument();
      expect(screen.getByText("Fights")).toBeInTheDocument();
      expect(screen.getByText("Events")).toBeInTheDocument();
    });

    it("renders only Fighters heading when results contain only fighter type", async () => {
      stubFetch(makeSuggestions(1));
      render(<SearchCommandMenu open={true} onOpenChange={vi.fn()} />);
      const input = screen.getByPlaceholderText(PLACEHOLDER);
      fireEvent.change(input, { target: { value: "fighter" } });
      await act(async () => {
        await vi.runAllTimersAsync();
      });
      expect(screen.getByText("Fighters")).toBeInTheDocument();
      expect(screen.queryByText("Fights")).not.toBeInTheDocument();
      expect(screen.queryByText("Events")).not.toBeInTheDocument();
    });
  });

  describe("View all results item", () => {
    it("renders 'View all results for ...' item when query >= 2 chars", async () => {
      stubFetch([]);
      render(<SearchCommandMenu open={true} onOpenChange={vi.fn()} />);
      const input = screen.getByPlaceholderText(PLACEHOLDER);
      fireEvent.change(input, { target: { value: "ufc" } });
      await act(async () => {
        await vi.runAllTimersAsync();
      });
      expect(screen.getByText(/View all results for/i)).toBeInTheDocument();
    });

    it("navigates to /search?q=... and closes when 'View all results' is clicked", async () => {
      const onOpenChange = vi.fn();
      stubFetch([]);
      render(<SearchCommandMenu open={true} onOpenChange={onOpenChange} />);
      const input = screen.getByPlaceholderText(PLACEHOLDER);
      fireEvent.change(input, { target: { value: "ufc" } });
      await act(async () => {
        await vi.runAllTimersAsync();
      });
      fireEvent.click(screen.getByText(/View all results for/i));
      expect(mockPush).toHaveBeenCalledWith("/search?q=ufc");
      expect(onOpenChange).toHaveBeenCalledWith(false);
    });

    it("does NOT render 'View all results' when query is shorter than 2 chars", async () => {
      render(<SearchCommandMenu open={true} onOpenChange={vi.fn()} />);
      const input = screen.getByPlaceholderText(PLACEHOLDER);
      fireEvent.change(input, { target: { value: "u" } });
      await act(async () => {
        await vi.runAllTimersAsync();
      });
      expect(screen.queryByText(/View all results for/i)).not.toBeInTheDocument();
    });
  });

  describe("empty state", () => {
    it("shows 'No results found.' when query >= 2 chars and no results returned", async () => {
      stubFetch([]);
      render(<SearchCommandMenu open={true} onOpenChange={vi.fn()} />);
      const input = screen.getByPlaceholderText(PLACEHOLDER);
      fireEvent.change(input, { target: { value: "xyz" } });
      await act(async () => {
        await vi.runAllTimersAsync();
      });
      expect(screen.getByText("No results found.")).toBeInTheDocument();
    });
  });

  describe("close behaviour", () => {
    it("calls onOpenChange(false) when Esc is pressed on the input", async () => {
      const onOpenChange = vi.fn();
      render(<SearchCommandMenu open={true} onOpenChange={onOpenChange} />);
      const input = screen.getByPlaceholderText(PLACEHOLDER);
      fireEvent.keyDown(input, { key: "Escape" });
      await act(async () => {}); // flush React updates
      expect(onOpenChange).toHaveBeenCalledWith(false);
    });
  });

  describe("accessibility", () => {
    it("has no axe violations when open with mixed results", async () => {
      vi.useRealTimers(); // axe and waitFor require real timers
      stubFetch(MIXED_RESULTS);
      render(<SearchCommandMenu open={true} onOpenChange={vi.fn()} />);
      const input = screen.getByPlaceholderText(PLACEHOLDER);
      fireEvent.change(input, { target: { value: "ufc" } });
      // Wait for debounce + fetch to complete
      await waitFor(() => expect(screen.getByText("Alex Pereira")).toBeInTheDocument(), {
        timeout: 1000,
      });
      // axe checks document.body to include portalled dialog content
      expect(await axe(document.body)).toHaveNoViolations();
    });
  });
});
