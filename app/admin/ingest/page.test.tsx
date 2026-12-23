import { render, screen } from "@testing-library/react";
import { axe } from "vitest-axe";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  order: [] as string[],
  requireAdminStrict: vi.fn(),
  getIngestDashboard: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/app/lib/auth/admin", () => ({ requireAdminStrict: m.requireAdminStrict }));
vi.mock("@/app/lib/db/queries/ingestRuns", () => ({ getIngestDashboard: m.getIngestDashboard }));

vi.mock("@/app/actions/adminIngest", () => ({ rerunIngestSource: vi.fn() }));

import { IngestDashboardContent } from "./IngestDashboardContent";
import AdminIngestPage, { metadata } from "./page";

const NOW = new Date("2026-12-20T12:00:00.000Z");
const okResult = {
  ok: true as const,
  generatedAt: NOW,
  sources: [
    {
      source: "ufcstats",
      status: "failing" as const,
      reason: "Latest run succeeded",
      latest: {
        id: "r1",
        status: "success" as const,
        startedAt: new Date(NOW.getTime() - 3_600_000),
        finishedAt: new Date(NOW.getTime() - 3_540_000),
        recordsProcessed: 40,
        error: null,
      },
      lastSuccessAt: new Date(NOW.getTime() - 3_540_000),
      runs: [],
    },
  ],
};

beforeEach(() => {
  vi.clearAllMocks();
  m.order = [];
  m.requireAdminStrict.mockImplementation(async () => {
    m.order.push("requireAdminStrict");
    return { userId: "u" };
  });
  m.getIngestDashboard.mockImplementation(async () => {
    m.order.push("query");
    return okResult;
  });
});

describe("IngestDashboardContent", () => {
  it("checks admin status BEFORE it queries", async () => {
    render(await IngestDashboardContent());
    expect(m.order).toEqual(["requireAdminStrict", "query"]);
  });

  it("never reaches the query for a non-admin (the redirect propagates)", async () => {
    m.requireAdminStrict.mockRejectedValue(new Error("NEXT_REDIRECT:/"));
    await expect(IngestDashboardContent()).rejects.toThrow("NEXT_REDIRECT:/");
    expect(m.getIngestDashboard).not.toHaveBeenCalled();
  });

  it("renders one row per source plus the refresher, and passes axe", async () => {
    const { container } = render(await IngestDashboardContent());
    expect(screen.getByRole("heading", { level: 2, name: "ufcstats" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Refresh" })).toBeInTheDocument();
    expect(screen.getByText(/Updated \d\d:\d\d:\d\d UTC/)).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });

  it("shows an error state with a Refresh button and no raw error text when the query fails", async () => {
    m.getIngestDashboard.mockResolvedValue({ ok: false });
    const { container } = render(await IngestDashboardContent());
    expect(screen.getByRole("alert")).toHaveTextContent(/Couldn.t load ingest status/);
    expect(screen.getByRole("button", { name: "Refresh" })).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/ECONN|postgres|password/i);
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("AdminIngestPage", () => {
  it("is noindex and titled for the admin area", () => {
    expect(metadata.robots).toEqual({ index: false, follow: false });
    expect(String(metadata.title)).toMatch(/Ingest status/);
  });

  it("is a <main> with one h1 wrapping the gated content in Suspense", () => {
    const tree = AdminIngestPage() as {
      type: string;
      props: { children: Array<{ type: unknown; props: { children?: unknown } }> };
    };
    expect(tree.type).toBe("main");
    const [h1, suspense] = tree.props.children;
    expect(h1!.type).toBe("h1");
    expect(suspense!.type).toBe(Symbol.for("react.suspense"));
  });
});
