import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";

// ── Mocks ─────────────────────────────────────────────────────────────────────

vi.mock("server-only", () => ({}));

const { mockSearchFighters, mockSearchEvents, mockSearchFights } = vi.hoisted(() => ({
  mockSearchFighters: vi.fn(),
  mockSearchEvents: vi.fn(),
  mockSearchFights: vi.fn(),
}));

vi.mock("@/app/lib/search", () => ({
  searchFighters: mockSearchFighters,
  searchEvents: mockSearchEvents,
  searchFights: mockSearchFights,
}));

import { SearchResultsContent } from "./SearchResultsContent";
import { metadata } from "./page";

// ── Fixtures ──────────────────────────────────────────────────────────────────

const FIGHTER = { slug: "alex-pereira", fullName: "Alex Pereira", isActive: true, league: "ufc" };
const FIGHT = {
  fighterASlug: "alex-pereira",
  fighterAName: "Alex Pereira",
  fighterBSlug: "jiri-prochazka",
  fighterBName: "Jiri Prochazka",
  eventSlug: "ufc-300",
  league: "ufc",
};
const EVENT = {
  slug: "ufc-300",
  name: "UFC 300",
  league: "ufc",
  eventDate: new Date("2025-04-12T23:00:00Z"),
};

// ── Setup ─────────────────────────────────────────────────────────────────────

beforeEach(() => {
  mockSearchFighters.mockReset().mockResolvedValue([]);
  mockSearchEvents.mockReset().mockResolvedValue([]);
  mockSearchFights.mockReset().mockResolvedValue([]);
});

// ── Tests ─────────────────────────────────────────────────────────────────────

describe("SearchResultsContent", () => {
  describe("short / missing query", () => {
    it("renders 'Enter at least 2 characters' and does not call search functions for a 1-char query", async () => {
      const Content = await SearchResultsContent({ searchParams: Promise.resolve({ q: "a" }) });
      render(Content);
      expect(screen.getByText("Enter at least 2 characters to search.")).toBeInTheDocument();
      expect(mockSearchFighters).not.toHaveBeenCalled();
    });

    it("renders the short-query message when q is missing", async () => {
      const Content = await SearchResultsContent({
        searchParams: Promise.resolve({ q: undefined }),
      });
      render(Content);
      expect(screen.getByText("Enter at least 2 characters to search.")).toBeInTheDocument();
      expect(mockSearchFighters).not.toHaveBeenCalled();
    });
  });

  describe("no results", () => {
    it("renders 'No results found.' when all three searches return empty", async () => {
      const Content = await SearchResultsContent({ searchParams: Promise.resolve({ q: "xyz" }) });
      render(Content);
      expect(screen.getByText("No results found.")).toBeInTheDocument();
    });
  });

  describe("fighter results", () => {
    it("renders fighter name as a link when fighters are found", async () => {
      mockSearchFighters.mockResolvedValue([FIGHTER]);
      const Content = await SearchResultsContent({
        searchParams: Promise.resolve({ q: "pereira" }),
      });
      render(Content);
      expect(screen.getByText("Alex Pereira")).toBeInTheDocument();
      const link = screen.getByRole("link", { name: /Alex Pereira/i });
      expect(link).toHaveAttribute("href", "/ufc/fighter/alex-pereira");
    });
  });

  describe("section headings", () => {
    it("renders Fighters, Fights, Events h2 headings when all three types have results", async () => {
      mockSearchFighters.mockResolvedValue([FIGHTER]);
      mockSearchFights.mockResolvedValue([FIGHT]);
      mockSearchEvents.mockResolvedValue([EVENT]);
      const Content = await SearchResultsContent({ searchParams: Promise.resolve({ q: "ufc" }) });
      render(Content);
      expect(screen.getByRole("heading", { name: "Fighters", level: 2 })).toBeInTheDocument();
      expect(screen.getByRole("heading", { name: "Fights", level: 2 })).toBeInTheDocument();
      expect(screen.getByRole("heading", { name: "Events", level: 2 })).toBeInTheDocument();
    });
  });

  describe("metadata", () => {
    it("has robots.index set to false", () => {
      expect((metadata.robots as { index: boolean }).index).toBe(false);
    });
  });
});
