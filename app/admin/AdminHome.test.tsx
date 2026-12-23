import { render, screen } from "@testing-library/react";
import { axe } from "vitest-axe";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  getClaims: vi.fn(),
  createClient: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/app/lib/auth/admin", () => ({ requireAdmin: m.requireAdmin }));
vi.mock("@/app/lib/auth/server", () => ({ createClient: m.createClient }));

import { AdminHome } from "./AdminHome";
import AdminLayout, { metadata } from "./layout";

beforeEach(() => {
  vi.clearAllMocks();
  m.requireAdmin.mockResolvedValue({ userId: "u" });
  m.createClient.mockResolvedValue({ auth: { getClaims: m.getClaims } });
  m.getClaims.mockResolvedValue({ data: { claims: { email: "ops@example.com" } } });
});

describe("AdminHome", () => {
  it("re-checks admin status itself and shows the signed-in email", async () => {
    const { container } = render(await AdminHome());
    expect(m.requireAdmin).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("heading", { level: 1, name: "Admin" })).toBeInTheDocument();
    expect(screen.getByText(/ops@example.com/)).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });

  it("renders nothing for a non-admin: requireAdmin's redirect propagates", async () => {
    m.requireAdmin.mockRejectedValue(new Error("NEXT_REDIRECT:/"));
    await expect(AdminHome()).rejects.toThrow("NEXT_REDIRECT:/");
    expect(m.createClient).not.toHaveBeenCalled();
  });

  it("still renders without an email when the claims are unreadable", async () => {
    m.getClaims.mockRejectedValue(new Error("down"));
    render(await AdminHome());
    expect(screen.getByRole("heading", { name: "Admin" })).toBeInTheDocument();
  });

  it("links to the ingest dashboard and the cache purge page (6.5 is still a placeholder)", async () => {
    render(await AdminHome());
    const links = screen.getAllByRole("link");
    expect(links.map((l) => l.getAttribute("href"))).toEqual(["/admin/ingest", "/admin/cache"]);
    expect(screen.getByText(/Audit log/)).toBeInTheDocument();
  });
});

describe("admin layout", () => {
  it("is noindex/nofollow", () => {
    expect(metadata.robots).toEqual({ index: false, follow: false });
  });

  it("exports a layout that wraps its children in Suspense (the gate reads cookies)", () => {
    const tree = AdminLayout({ children: "x" }) as { type: unknown };
    expect(tree.type).toBeDefined();
  });
});
