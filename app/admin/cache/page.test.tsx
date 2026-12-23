import { render, screen } from "@testing-library/react";
import { axe } from "vitest-axe";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  order: [] as string[],
  requireAdmin: vi.fn(),
  purgeCachePreset: vi.fn(),
  purgeCacheText: vi.fn(),
  purgeCacheEverything: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/app/lib/auth/admin", () => ({ requireAdmin: m.requireAdmin }));
vi.mock("@/app/actions/adminCache", () => ({
  purgeCachePreset: m.purgeCachePreset,
  purgeCacheText: m.purgeCacheText,
  purgeCacheEverything: m.purgeCacheEverything,
}));

import { AdminCacheContent } from "./AdminCacheContent";
import AdminCachePage, { metadata } from "./page";

beforeEach(() => {
  vi.clearAllMocks();
  m.order = [];
  m.requireAdmin.mockImplementation(async () => {
    m.order.push("requireAdmin");
    return { userId: "u" };
  });
});

describe("AdminCacheContent", () => {
  it("checks admin status before rendering the forms", async () => {
    render(await AdminCacheContent());
    expect(m.order).toEqual(["requireAdmin"]);
  });

  it("never renders for a non-admin — the redirect propagates", async () => {
    m.requireAdmin.mockRejectedValue(new Error("NEXT_REDIRECT:/"));
    await expect(AdminCacheContent()).rejects.toThrow("NEXT_REDIRECT:/");
  });

  it("renders the three presets, the free-text form and the mass-purge button, and passes axe", async () => {
    const { container } = render(await AdminCacheContent());
    expect(screen.getByRole("button", { name: "Purge fighters" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Purge events" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Purge predictions" })).toBeInTheDocument();
    expect(screen.getByLabelText("Purge by path or tag")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Purge everything" })).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("AdminCachePage", () => {
  it("is noindex", () => {
    expect(metadata.robots).toEqual({ index: false, follow: false });
  });

  it("is a <main> with one h1 wrapping gated content in Suspense", () => {
    const tree = AdminCachePage() as {
      type: string;
      props: { children: Array<{ type: unknown }> };
    };
    expect(tree.type).toBe("main");
    const [h1, suspense] = tree.props.children;
    expect(h1!.type).toBe("h1");
    expect(suspense!.type).toBe(Symbol.for("react.suspense"));
  });
});
