import { act, fireEvent, render, screen } from "@testing-library/react";
import { axe } from "vitest-axe";
import { beforeEach, describe, expect, it, vi } from "vitest";

// ── Mocks ─────────────────────────────────────────────────────────────────────

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/",
}));

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    className,
  }: {
    href: string;
    children: React.ReactNode;
    className?: string;
  }) => (
    <a href={href} className={className}>
      {children}
    </a>
  ),
}));

vi.mock("@/app/components/nav/SearchCommandMenu", () => ({
  SearchCommandMenu: ({
    open,
    onOpenChange,
  }: {
    open: boolean;
    onOpenChange: (v: boolean) => void;
  }) =>
    open ? (
      <div data-testid="search-command-menu" role="dialog" aria-modal="true">
        <button onClick={() => onOpenChange(false)}>Close</button>
      </div>
    ) : null,
}));

// ── Import after mocks ────────────────────────────────────────────────────────

import { TopNav } from "./TopNav";

// ── Setup ─────────────────────────────────────────────────────────────────────

beforeEach(() => {
  vi.clearAllMocks();
});

// ── Tests ─────────────────────────────────────────────────────────────────────

describe("TopNav", () => {
  describe("wordmark", () => {
    it("renders BrawlIQ wordmark as a link to /", () => {
      render(<TopNav />);
      const link = screen.getByRole("link", { name: /brawliq/i });
      expect(link).toBeInTheDocument();
      expect(link).toHaveAttribute("href", "/");
    });

    it("renders the logo mark as decorative (empty alt) since the visible text already names the brand", () => {
      render(<TopNav />);
      const link = screen.getByRole("link", { name: /^brawliq$/i });
      const img = link.querySelector("img");
      expect(img).toHaveAttribute("alt", "");
    });
  });

  describe("search trigger", () => {
    it("renders at least one search trigger button with correct aria-label", () => {
      render(<TopNav />);
      const searchBtns = screen.getAllByRole("button", {
        name: /search fighters/i,
      });
      expect(searchBtns.length).toBeGreaterThanOrEqual(1);
    });

    it("opens SearchCommandMenu when the desktop search trigger is clicked", async () => {
      render(<TopNav />);
      const searchBtn = screen.getByTestId("search-trigger-desktop");
      await act(async () => {
        fireEvent.click(searchBtn);
      });
      expect(screen.getByTestId("search-command-menu")).toBeInTheDocument();
    });

    it("opens SearchCommandMenu when the mobile search trigger is clicked", async () => {
      render(<TopNav />);
      const searchBtn = screen.getByTestId("search-trigger-mobile");
      await act(async () => {
        fireEvent.click(searchBtn);
      });
      expect(screen.getByTestId("search-command-menu")).toBeInTheDocument();
    });

    it("closes SearchCommandMenu when onOpenChange(false) is called", async () => {
      render(<TopNav />);
      const searchBtn = screen.getByTestId("search-trigger-desktop");
      await act(async () => {
        fireEvent.click(searchBtn);
      });
      expect(screen.getByTestId("search-command-menu")).toBeInTheDocument();
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: /close/i }));
      });
      expect(screen.queryByTestId("search-command-menu")).not.toBeInTheDocument();
    });
  });

  describe("auth slot", () => {
    it("renders the provided authSlot in place of the default Sign in link", () => {
      render(<TopNav authSlot={<button type="button">Sign out</button>} />);
      expect(screen.getByRole("button", { name: "Sign out" })).toBeInTheDocument();
      expect(screen.queryByRole("link", { name: /sign in/i })).not.toBeInTheDocument();
    });

    it("renders Sign in link pointing to /auth/signin by default", () => {
      render(<TopNav />);
      const signIn = screen.getByRole("link", { name: /sign in/i });
      expect(signIn).toBeInTheDocument();
      expect(signIn).toHaveAttribute("href", "/auth/signin");
    });
  });

  describe("accessibility", () => {
    it("has no axe violations", async () => {
      render(<TopNav />);
      expect(await axe(document.body)).toHaveNoViolations();
    });
  });
});
