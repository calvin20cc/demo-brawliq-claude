import { render, screen, within } from "@testing-library/react";
import { axe } from "vitest-axe";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ pathname: "/home" }));
vi.mock("next/navigation", () => ({ usePathname: () => m.pathname }));

import { BottomTabBar, BottomTabBarFallback } from "./BottomTabBar";

beforeEach(() => {
  m.pathname = "/home";
});

describe("BottomTabBar", () => {
  it("renders the four tabs in order with the right destinations", () => {
    render(<BottomTabBar />);
    const nav = screen.getByRole("navigation", { name: "Primary" });
    const links = within(nav).getAllByRole("link");
    expect(links.map((l) => [l.textContent, l.getAttribute("href")])).toEqual([
      ["Home", "/home"],
      ["Explore", "/ufc/fighter"],
      ["Follows", "/follows"],
      ["Account", "/account"],
    ]);
  });

  it("is hidden from lg up and fixed to the bottom with a safe-area inset", () => {
    render(<BottomTabBar />);
    const nav = screen.getByRole("navigation", { name: "Primary" });
    expect(nav).toHaveClass("lg:hidden", "fixed", "bottom-0");
    expect(nav.className).toContain("env(safe-area-inset-bottom)");
  });

  it.each([
    ["/home", "Home"],
    ["/follows", "Follows"],
    ["/account/data-export", "Account"],
    ["/ufc/fighter/jon-jones", "Explore"],
    ["/", "Explore"],
  ])("on %s only %s is current and shows the gold indicator", (path, label) => {
    m.pathname = path;
    render(<BottomTabBar />);
    const current = screen.getAllByRole("link").filter((l) => l.hasAttribute("aria-current"));
    expect(current).toHaveLength(1);
    expect(current[0]).toHaveTextContent(label);
    expect(current[0]).toHaveAttribute("aria-current", "page");
    expect(within(current[0]).getByTestId("active-indicator")).toBeInTheDocument();
    expect(screen.getAllByTestId("active-indicator")).toHaveLength(1);
  });

  it.each([["/auth/signin"], ["/ufc"], ["/some-404"]])(
    "on %s no tab is current (no false aria-current)",
    (path) => {
      m.pathname = path;
      const { container } = render(<BottomTabBar />);
      expect(container.querySelector("[aria-current]")).toBeNull();
      expect(screen.queryByTestId("active-indicator")).not.toBeInTheDocument();
    }
  );

  it("takes its height from the shared --bottom-tab-bar-h variable", () => {
    const { container } = render(<BottomTabBar />);
    expect(container.querySelector("ul")?.className).toContain("h-[var(--bottom-tab-bar-h)]");
  });

  it("every tab is a full-height ≥44px target", () => {
    render(<BottomTabBar />);
    for (const link of screen.getAllByRole("link")) {
      expect(link.className).toContain("min-h-[44px]");
      expect(link.className).toContain("h-full");
    }
  });

  it("hides icons from assistive tech (the label is the accessible name)", () => {
    const { container } = render(<BottomTabBar />);
    const svgs = container.querySelectorAll("svg");
    expect(svgs).toHaveLength(4);
    svgs.forEach((svg) => expect(svg).toHaveAttribute("aria-hidden", "true"));
  });

  it("passes axe (Home active and Explore active)", async () => {
    const home = render(<BottomTabBar />);
    expect(await axe(home.container)).toHaveNoViolations();
    home.unmount();
    m.pathname = "/ufc/fighter";
    const explore = render(<BottomTabBar />);
    expect(await axe(explore.container)).toHaveNoViolations();
  });
});

describe("BottomTabBarFallback", () => {
  it("renders the same four tabs with none active", async () => {
    const { container } = render(<BottomTabBarFallback />);
    expect(screen.getAllByRole("link")).toHaveLength(4);
    expect(container.querySelector("[aria-current]")).toBeNull();
    expect(screen.queryByTestId("active-indicator")).not.toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });
});
