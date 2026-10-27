import { render, screen } from "@testing-library/react";
import { axe } from "vitest-axe";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockGetClaims, mockSignOut } = vi.hoisted(() => ({
  mockGetClaims: vi.fn(),
  mockSignOut: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/app/lib/auth/server", () => ({
  createClient: vi.fn(async () => ({ auth: { getClaims: mockGetClaims } })),
}));
vi.mock("@/app/actions/auth", () => ({ signOut: mockSignOut }));
vi.mock("next/navigation", () => ({ usePathname: () => "/" }));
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

import { AuthControls } from "./AuthControls";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("AuthControls", () => {
  it("renders the Sign in link when signed out", async () => {
    mockGetClaims.mockResolvedValue({ data: null, error: null });
    render(await AuthControls());
    expect(screen.getByRole("link", { name: "Sign in" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Sign out" })).not.toBeInTheDocument();
  });

  it("renders the user and a Sign out button when signed in", async () => {
    mockGetClaims.mockResolvedValue({
      data: { claims: { sub: "u1", email: "calvin@example.com" } },
      error: null,
    });
    render(await AuthControls());
    expect(screen.getByRole("button", { name: "Sign out" })).toBeInTheDocument();
    expect(screen.getByTestId("auth-user-label")).toHaveTextContent("calvin@example.com");
    expect(screen.queryByRole("link", { name: "Sign in" })).not.toBeInTheDocument();
  });

  it("falls back to a generic label when the claims have no email", async () => {
    mockGetClaims.mockResolvedValue({ data: { claims: { sub: "u1" } }, error: null });
    render(await AuthControls());
    expect(screen.getByTestId("auth-user-label")).toHaveTextContent("Account");
  });

  it("treats a thrown session read as signed out", async () => {
    mockGetClaims.mockRejectedValue(new Error("cookies unavailable"));
    render(await AuthControls());
    expect(screen.getByRole("link", { name: "Sign in" })).toBeInTheDocument();
  });

  it("has no axe violations (signed in)", async () => {
    mockGetClaims.mockResolvedValue({
      data: { claims: { sub: "u1", email: "a@b.co" } },
      error: null,
    });
    const { container } = render(await AuthControls());
    expect(await axe(container)).toHaveNoViolations();
  });
});
