import { render, screen, within } from "@testing-library/react";
import { axe } from "vitest-axe";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ pathname: "/home" }));
vi.mock("next/navigation", () => ({ usePathname: () => m.pathname }));

import { SecondaryNav, SecondaryNavFallback } from "./SecondaryNav";

beforeEach(() => {
  m.pathname = "/home";
});

describe("SecondaryNav", () => {
  it("renders the same four destinations, only from lg up", () => {
    render(<SecondaryNav />);
    const nav = screen.getByRole("navigation", { name: "Secondary" });
    expect(nav).toHaveClass("hidden", "lg:block");
    expect(
      within(nav)
        .getAllByRole("link")
        .map((l) => [l.textContent, l.getAttribute("href")])
    ).toEqual([
      ["Home", "/home"],
      ["Explore", "/ufc/fighter"],
      ["Follows", "/follows"],
      ["Account", "/account"],
    ]);
  });

  it("marks the active destination with aria-current and a gold underline", () => {
    m.pathname = "/follows";
    render(<SecondaryNav />);
    const current = screen.getAllByRole("link").filter((l) => l.hasAttribute("aria-current"));
    expect(current).toHaveLength(1);
    expect(current[0]).toHaveTextContent("Follows");
    expect(current[0]).toHaveClass("border-brand-gold");
  });

  it("is not sticky (TopNav stays the only sticky bar) and links are ≥44px", () => {
    render(<SecondaryNav />);
    expect(screen.getByRole("navigation", { name: "Secondary" }).className).not.toMatch(
      /sticky|fixed/
    );
    for (const link of screen.getAllByRole("link")) {
      expect(link.className).toContain("min-h-[44px]");
    }
  });

  it("passes axe, including the fallback", async () => {
    const a = render(<SecondaryNav />);
    expect(await axe(a.container)).toHaveNoViolations();
    a.unmount();
    const b = render(<SecondaryNavFallback />);
    expect(b.container.querySelector("[aria-current]")).toBeNull();
    expect(await axe(b.container)).toHaveNoViolations();
  });
});
