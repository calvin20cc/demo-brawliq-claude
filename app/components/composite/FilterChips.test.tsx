import { fireEvent, render, screen } from "@testing-library/react";
import { axe } from "vitest-axe";
import { describe, expect, it, vi, beforeEach } from "vitest";

// ── Navigation mocks ──────────────────────────────────────────────────────────

const mockReplace = vi.fn();
let mockSearchParams = new URLSearchParams();
let mockPathname = "/ufc/fighter";

vi.mock("next/navigation", () => ({
  useSearchParams: () => mockSearchParams,
  usePathname: () => mockPathname,
  useRouter: () => ({ replace: mockReplace }),
}));

import { FilterChips, FilterChipsSkeleton } from "./FilterChips";

// ── Fixtures ──────────────────────────────────────────────────────────────────

const WEIGHT_CLASSES = ["Lightweight", "Welterweight", "Featherweight"];

// ── Helpers ───────────────────────────────────────────────────────────────────

function setup(params: Record<string, string> = {}) {
  mockSearchParams = new URLSearchParams(params);
}

// ── Tests ─────────────────────────────────────────────────────────────────────

beforeEach(() => {
  mockReplace.mockClear();
  mockSearchParams = new URLSearchParams();
  mockPathname = "/ufc/fighter";
});

describe("FilterChips", () => {
  describe("rendering", () => {
    it("renders weight class chips from props", () => {
      render(<FilterChips weightClasses={WEIGHT_CLASSES} />);
      expect(screen.getByRole("button", { name: "Lightweight" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Welterweight" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Featherweight" })).toBeInTheDocument();
    });

    it("renders gender chips regardless of weight class count", () => {
      render(<FilterChips weightClasses={[]} />);
      expect(screen.getByRole("button", { name: "Men" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Women" })).toBeInTheDocument();
    });

    it("renders status chips regardless of weight class count", () => {
      render(<FilterChips weightClasses={[]} />);
      expect(screen.getByRole("button", { name: "Active" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Retired" })).toBeInTheDocument();
    });

    it("does not render weight class section when list is empty", () => {
      render(<FilterChips weightClasses={[]} />);
      WEIGHT_CLASSES.forEach((wc) => {
        expect(screen.queryByRole("button", { name: wc })).not.toBeInTheDocument();
      });
    });

    it("omits gender chips when showGender is false", () => {
      render(<FilterChips weightClasses={WEIGHT_CLASSES} showGender={false} />);
      expect(screen.queryByRole("button", { name: "Men" })).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Women" })).not.toBeInTheDocument();
    });

    it("omits status chips when showStatus is false", () => {
      render(<FilterChips weightClasses={WEIGHT_CLASSES} showStatus={false} />);
      expect(screen.queryByRole("button", { name: "Active" })).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Retired" })).not.toBeInTheDocument();
    });

    it("renders weight class chips alone when both gender and status are hidden", () => {
      render(<FilterChips weightClasses={WEIGHT_CLASSES} showGender={false} showStatus={false} />);
      expect(screen.getByRole("button", { name: "Lightweight" })).toBeInTheDocument();
      expect(screen.getAllByRole("button")).toHaveLength(WEIGHT_CLASSES.length);
    });
  });

  describe("aria-pressed state", () => {
    it("marks weight class chip as pressed when it matches the active filter", () => {
      setup({ weightClass: "Lightweight" });
      render(<FilterChips weightClasses={WEIGHT_CLASSES} />);
      expect(screen.getByRole("button", { name: "Lightweight" })).toHaveAttribute(
        "aria-pressed",
        "true"
      );
      expect(screen.getByRole("button", { name: "Welterweight" })).toHaveAttribute(
        "aria-pressed",
        "false"
      );
    });

    it("marks gender chip as pressed when it matches the active filter", () => {
      setup({ gender: "f" });
      render(<FilterChips weightClasses={[]} />);
      expect(screen.getByRole("button", { name: "Women" })).toHaveAttribute("aria-pressed", "true");
      expect(screen.getByRole("button", { name: "Men" })).toHaveAttribute("aria-pressed", "false");
    });

    it("marks status chip as pressed when it matches the active filter", () => {
      setup({ status: "active" });
      render(<FilterChips weightClasses={[]} />);
      expect(screen.getByRole("button", { name: "Active" })).toHaveAttribute(
        "aria-pressed",
        "true"
      );
      expect(screen.getByRole("button", { name: "Retired" })).toHaveAttribute(
        "aria-pressed",
        "false"
      );
    });

    it("all chips are aria-pressed=false when no filter is active", () => {
      render(<FilterChips weightClasses={WEIGHT_CLASSES} />);
      screen.getAllByRole("button").forEach((btn) => {
        expect(btn).toHaveAttribute("aria-pressed", "false");
      });
    });
  });

  describe("navigation", () => {
    it("navigates with new weight class when inactive chip is clicked", () => {
      render(<FilterChips weightClasses={WEIGHT_CLASSES} />);
      fireEvent.click(screen.getByRole("button", { name: "Lightweight" }));
      expect(mockReplace).toHaveBeenCalledWith(expect.stringContaining("weightClass=Lightweight"), {
        scroll: false,
      });
    });

    it("removes weight class filter when active chip is clicked (toggle off)", () => {
      setup({ weightClass: "Lightweight" });
      render(<FilterChips weightClasses={WEIGHT_CLASSES} />);
      fireEvent.click(screen.getByRole("button", { name: "Lightweight" }));
      const url = mockReplace.mock.calls[0][0] as string;
      expect(url).not.toContain("weightClass");
    });

    it("navigates with gender=m when Men chip is clicked", () => {
      render(<FilterChips weightClasses={[]} />);
      fireEvent.click(screen.getByRole("button", { name: "Men" }));
      expect(mockReplace).toHaveBeenCalledWith(expect.stringContaining("gender=m"), {
        scroll: false,
      });
    });

    it("navigates with gender=f when Women chip is clicked", () => {
      render(<FilterChips weightClasses={[]} />);
      fireEvent.click(screen.getByRole("button", { name: "Women" }));
      expect(mockReplace).toHaveBeenCalledWith(expect.stringContaining("gender=f"), {
        scroll: false,
      });
    });

    it("navigates with status=active when Active chip is clicked", () => {
      render(<FilterChips weightClasses={[]} />);
      fireEvent.click(screen.getByRole("button", { name: "Active" }));
      expect(mockReplace).toHaveBeenCalledWith(expect.stringContaining("status=active"), {
        scroll: false,
      });
    });

    it("preserves existing filters when adding a new one", () => {
      setup({ gender: "m" });
      render(<FilterChips weightClasses={WEIGHT_CLASSES} />);
      fireEvent.click(screen.getByRole("button", { name: "Lightweight" }));
      const url = mockReplace.mock.calls[0][0] as string;
      expect(url).toContain("gender=m");
      expect(url).toContain("weightClass=Lightweight");
    });

    it("removes cursor param when any filter changes", () => {
      setup({ cursor: "fighter-024", gender: "m" });
      render(<FilterChips weightClasses={WEIGHT_CLASSES} />);
      fireEvent.click(screen.getByRole("button", { name: "Lightweight" }));
      const url = mockReplace.mock.calls[0][0] as string;
      expect(url).not.toContain("cursor");
    });

    it("uses the current pathname in the navigation URL", () => {
      mockPathname = "/bellator/fighter";
      render(<FilterChips weightClasses={[]} />);
      fireEvent.click(screen.getByRole("button", { name: "Men" }));
      expect(mockReplace).toHaveBeenCalledWith(expect.stringContaining("/bellator/fighter"), {
        scroll: false,
      });
    });
  });

  describe("accessibility", () => {
    it("has no axe violations", async () => {
      const { container } = render(<FilterChips weightClasses={WEIGHT_CLASSES} />);
      expect(await axe(container)).toHaveNoViolations();
    });
  });
});

describe("FilterChipsSkeleton", () => {
  it("renders without crashing and is aria-hidden", () => {
    const { container } = render(<FilterChipsSkeleton />);
    const root = container.firstChild as HTMLElement;
    expect(root).toHaveAttribute("aria-hidden", "true");
  });
});
