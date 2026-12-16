import { render, screen } from "@testing-library/react";
import { axe } from "vitest-axe";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  getCurrentUserId: vi.fn(),
  redirect: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ redirect: m.redirect }));
vi.mock("@/app/lib/auth/user", () => ({ getCurrentUserId: m.getCurrentUserId }));
vi.mock("@/app/actions/deleteAccount", () => ({ deleteMyAccount: vi.fn() }));

import { DeleteAccountContent } from "./DeleteAccountContent";

const USER = "123e4567-e89b-12d3-a456-426614174000";

beforeEach(() => {
  vi.clearAllMocks();
  m.redirect.mockImplementation((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  });
  m.getCurrentUserId.mockResolvedValue(USER);
});

describe("DeleteAccountContent", () => {
  it("redirects a signed-out visitor to sign-in with next=/account/delete", async () => {
    m.getCurrentUserId.mockResolvedValue(null);
    await expect(DeleteAccountContent()).rejects.toThrow(
      "NEXT_REDIRECT:/auth/signin?next=%2Faccount%2Fdelete"
    );
  });

  it("explains exactly what deletion does, in a real list, before offering the form", async () => {
    render(await DeleteAccountContent());
    const items = screen.getAllByRole("listitem").map((li) => li.textContent ?? "");
    expect(items.some((t) => /follow/i.test(t) && /immediately/i.test(t))).toBe(true);
    expect(items.some((t) => /anonymized/i.test(t))).toBe(true);
    expect(items.some((t) => /exports/i.test(t))).toBe(true);
    expect(items.some((t) => /purged 30 days after/.test(t))).toBe(true);
    expect(items.some((t) => /can.t be undone/i.test(t))).toBe(true);
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual([
      "What happens when you delete your account",
      "Delete your account",
    ]);
  });

  it("links to the retention section of the Privacy Policy", async () => {
    render(await DeleteAccountContent());
    expect(screen.getByRole("link", { name: "Privacy Policy" })).toHaveAttribute(
      "href",
      "/privacy#retention"
    );
  });

  it("points to the data export first and renders the destructive form", async () => {
    render(await DeleteAccountContent());
    expect(screen.getByRole("link", { name: "Export your data" })).toHaveAttribute(
      "href",
      "/account/data-export"
    );
    expect(screen.getByRole("button", { name: "Delete my account" })).toBeInTheDocument();
  });

  it("passes axe", async () => {
    const { container } = render(await DeleteAccountContent());
    expect(await axe(container)).toHaveNoViolations();
  });
});
