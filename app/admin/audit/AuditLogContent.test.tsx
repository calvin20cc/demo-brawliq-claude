import { render, screen } from "@testing-library/react";
import { axe } from "vitest-axe";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  order: [] as string[],
  requireAdminStrict: vi.fn(),
  getAuditLogPage: vi.fn(),
  fetchDistinctActions: vi.fn(),
  fetchDistinctActorRoles: vi.fn(),
  fetchDistinctTargetTables: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/app/lib/auth/admin", () => ({ requireAdminStrict: m.requireAdminStrict }));
vi.mock("@/app/lib/db/queries/auditLog", () => ({
  getAuditLogPage: m.getAuditLogPage,
  fetchDistinctActions: m.fetchDistinctActions,
  fetchDistinctActorRoles: m.fetchDistinctActorRoles,
  fetchDistinctTargetTables: m.fetchDistinctTargetTables,
}));

import { AuditLogContent } from "./AuditLogContent";

const ENTRY = {
  id: "11111111-1111-1111-1111-111111111111",
  timestamp: new Date("2026-12-23T12:00:00.000Z"),
  actorId: "22222222-2222-2222-2222-222222222222",
  actorRole: "admin",
  action: "admin.cache.purge",
  targetTable: null,
  targetId: null,
  payloadJsonb: { mode: "tags", tags: ["fighters"] },
  requestId: null,
};

const EMPTY_PAGE = { entries: [], nextCursor: null };

beforeEach(() => {
  vi.clearAllMocks();
  m.order = [];
  m.requireAdminStrict.mockImplementation(async () => {
    m.order.push("requireAdminStrict");
    return { userId: "u" };
  });
  m.getAuditLogPage.mockImplementation(async () => {
    m.order.push("query");
    return EMPTY_PAGE;
  });
  m.fetchDistinctActions.mockResolvedValue(["admin.cache.purge", "admin.ingest.rerun"]);
  m.fetchDistinctActorRoles.mockResolvedValue(["admin", "system", "user"]);
  m.fetchDistinctTargetTables.mockResolvedValue(["ingest_runs", "users"]);
});

function sp(params: Record<string, string> = {}) {
  return Promise.resolve(params);
}

describe("AuditLogContent", () => {
  it("checks admin status BEFORE it queries", async () => {
    render(await AuditLogContent({ searchParams: sp() }));
    expect(m.order[0]).toBe("requireAdminStrict");
    expect(m.order).toContain("query");
  });

  it("never reaches the query for a non-admin (the redirect propagates)", async () => {
    m.requireAdminStrict.mockRejectedValue(new Error("NEXT_REDIRECT:/"));
    await expect(AuditLogContent({ searchParams: sp() })).rejects.toThrow("NEXT_REDIRECT:/");
    expect(m.getAuditLogPage).not.toHaveBeenCalled();
  });

  it("renders a row per entry, the actor/target ids, and the action, and passes axe", async () => {
    m.getAuditLogPage.mockResolvedValue({ entries: [ENTRY], nextCursor: null });
    const { container } = render(await AuditLogContent({ searchParams: sp() }));
    expect(screen.getByText("admin.cache.purge", { selector: "td" })).toBeInTheDocument();
    expect(screen.getByText(ENTRY.actorId)).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });

  it("renders a dash, not blank/crash, for null actorId/targetTable/targetId", async () => {
    m.getAuditLogPage.mockResolvedValue({
      entries: [{ ...ENTRY, actorId: null, targetTable: null, targetId: null }],
      nextCursor: null,
    });
    render(await AuditLogContent({ searchParams: sp() }));
    expect(screen.getAllByText("—").length).toBeGreaterThan(0);
  });

  it("shows the full payload JSON behind a details/summary expand control", async () => {
    m.getAuditLogPage.mockResolvedValue({ entries: [ENTRY], nextCursor: null });
    render(await AuditLogContent({ searchParams: sp() }));
    expect(screen.getByText(/"mode": "tags"/)).toBeInTheDocument();
  });

  it("shows an empty state when no entries match", async () => {
    render(await AuditLogContent({ searchParams: sp() }));
    expect(screen.getByText(/No audit entries match/)).toBeInTheDocument();
  });

  it("renders a Load more link carrying the next cursor when another page exists", async () => {
    m.getAuditLogPage.mockResolvedValue({
      entries: [ENTRY],
      nextCursor: { timestamp: "2026-12-22T00:00:00.000Z", id: "cursor-id" },
    });
    render(await AuditLogContent({ searchParams: sp({ action: "admin.cache.purge" }) }));
    const link = screen.getByRole("link", { name: "Load more" });
    expect(link).toHaveAttribute(
      "href",
      "/admin/audit?action=admin.cache.purge&cursorTs=2026-12-22T00%3A00%3A00.000Z&cursorId=cursor-id"
    );
  });

  it("omits Load more when there is no next page", async () => {
    render(await AuditLogContent({ searchParams: sp() }));
    expect(screen.queryByRole("link", { name: "Load more" })).not.toBeInTheDocument();
  });

  it("builds the CSV export link from the current filters, dropping any cursor", async () => {
    render(
      await AuditLogContent({
        searchParams: sp({ actorRole: "admin", cursorTs: "x", cursorId: "y" }),
      })
    );
    const link = screen.getByRole("link", { name: "Export CSV" });
    expect(link).toHaveAttribute("href", "/api/admin/audit/export?actorRole=admin");
  });
});
