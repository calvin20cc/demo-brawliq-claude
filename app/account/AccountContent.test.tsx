import { render, screen } from "@testing-library/react";
import { axe } from "vitest-axe";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  getClaims: vi.fn(),
  createClient: vi.fn(),
  redirect: vi.fn(),
  signOut: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ redirect: m.redirect }));
vi.mock("@/app/lib/auth/server", () => ({ createClient: m.createClient }));
vi.mock("@/app/actions/auth", () => ({ signOut: m.signOut }));

import { AccountContent } from "./AccountContent";

beforeEach(() => {
  vi.clearAllMocks();
  m.createClient.mockResolvedValue({ auth: { getClaims: m.getClaims } });
  m.redirect.mockImplementation((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  });
});

describe("AccountContent", () => {
  it("shows the signed-in email and a Sign out button inside a form", async () => {
    m.getClaims.mockResolvedValue({ data: { claims: { email: "fan@example.com" } } });
    const { container } = render(await AccountContent());
    expect(screen.getByText("fan@example.com")).toBeInTheDocument();
    const button = screen.getByRole("button", { name: "Sign out" });
    expect(button).toHaveAttribute("type", "submit");
    expect(button.closest("form")).not.toBeNull();
    expect(await axe(container)).toHaveNoViolations();
  });

  it.each([
    ["no email claim", { sub: "u1" }],
    ["an empty-string email", { sub: "u1", email: "" }],
    ["a whitespace email", { sub: "u1", email: "  " }],
  ])(
    "stays signed in and omits the address for %s (no redirect, no placeholder)",
    async (_n, claims) => {
      m.getClaims.mockResolvedValue({ data: { claims } });
      const { container } = render(await AccountContent());
      expect(m.redirect).not.toHaveBeenCalled();
      expect(screen.getByRole("heading", { name: "Signed in" })).toBeInTheDocument();
      expect(screen.queryByText("Account")).not.toBeInTheDocument();
      expect(container.querySelector("p")).toBeNull();
      expect(screen.getByRole("button", { name: "Sign out" })).toBeInTheDocument();
    }
  );

  it("links to the data export page and the (destructive) delete page — nothing else", async () => {
    m.getClaims.mockResolvedValue({ data: { claims: { email: "fan@example.com" } } });
    const { container } = render(await AccountContent());
    const links = screen.getAllByRole("link");
    expect(links.map((l) => [l.textContent, l.getAttribute("href")])).toEqual([
      ["Export your data", "/account/data-export"],
      ["Delete account", "/account/delete"],
    ]);
    for (const link of links) expect(link.className).toContain("min-h-[44px]");
    // Deleting looks destructive (not the neutral secondary style).
    expect(links[1].className).toContain("border-danger");
    expect(links[0].className).not.toContain("border-danger");
    expect(await axe(container)).toHaveNoViolations();
  });

  it.each([
    ["no claims", () => m.getClaims.mockResolvedValue({ data: null })],
    ["an unreadable session", () => m.getClaims.mockRejectedValue(new Error("boom"))],
  ])("redirects to sign-in with next=/account on %s", async (_n, arrange) => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    arrange();
    await expect(AccountContent()).rejects.toThrow("NEXT_REDIRECT:/auth/signin?next=%2Faccount");
    spy.mockRestore();
  });
});
