import { render, screen } from "@testing-library/react";
import { axe } from "vitest-axe";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockUsePathname } = vi.hoisted(() => ({ mockUsePathname: vi.fn() }));

vi.mock("next/navigation", () => ({ usePathname: mockUsePathname }));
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

import { AuthControlsFallback, SignInLink } from "./SignInLink";

beforeEach(() => {
  mockUsePathname.mockReturnValue("/");
});

describe("SignInLink", () => {
  it("links to plain /auth/signin from the homepage", () => {
    render(<SignInLink />);
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/auth/signin");
  });

  it("carries the current path as ?next=", () => {
    mockUsePathname.mockReturnValue("/ufc/fighter/jon-jones");
    render(<SignInLink />);
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute(
      "href",
      `/auth/signin?next=${encodeURIComponent("/ufc/fighter/jon-jones")}`
    );
  });

  it("does not loop back into /auth/* routes", () => {
    mockUsePathname.mockReturnValue("/auth/callback");
    render(<SignInLink />);
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/auth/signin");
  });

  it("has no axe violations", async () => {
    const { container } = render(<SignInLink />);
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("AuthControlsFallback", () => {
  it("is hidden from assistive tech", async () => {
    const { container } = render(<AuthControlsFallback />);
    expect(screen.getByTestId("auth-controls-fallback")).toHaveAttribute("aria-hidden", "true");
    expect(await axe(container)).toHaveNoViolations();
  });
});
