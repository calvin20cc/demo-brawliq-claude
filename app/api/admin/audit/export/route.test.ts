import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  requireAdminAction: vi.fn(),
  getAuditLogPage: vi.fn(),
}));

vi.mock("server-only", () => ({}));
// forbiddenResponse() itself is unit-tested in admin.test.ts (404, empty body, private/no-store) —
// this mock mirrors that exact shape so this file only has to assert route.ts CALLS it, not that
// it's shaped correctly, without pulling in admin.ts's real (DATABASE_URL-requiring) import chain.
vi.mock("@/app/lib/auth/admin", () => ({
  requireAdminAction: m.requireAdminAction,
  forbiddenResponse: () =>
    new Response(null, { status: 404, headers: { "Cache-Control": "private, no-store" } }),
}));
vi.mock("@/app/lib/db/queries/auditLog", () => ({ getAuditLogPage: m.getAuditLogPage }));

import { GET } from "./route";

function makeRequest(search = "") {
  return new Request(`http://localhost/api/admin/audit/export${search}`);
}

const ENTRY = {
  id: "11111111-1111-1111-1111-111111111111",
  timestamp: new Date("2026-12-23T12:00:00.000Z"),
  actorId: "22222222-2222-2222-2222-222222222222",
  actorRole: "admin",
  action: "admin.cache.purge",
  targetTable: null,
  targetId: null,
  payloadJsonb: { mode: "tags" },
  requestId: null,
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe("GET /api/admin/audit/export", () => {
  it("is a 404 with an empty body for a non-admin, same shape as every other forbiddenResponse()", async () => {
    m.requireAdminAction.mockResolvedValue({ ok: false, error: "forbidden" });
    const res = await GET(makeRequest());
    expect(res.status).toBe(404);
    expect(await res.text()).toBe("");
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(m.getAuditLogPage).not.toHaveBeenCalled();
  });

  it("returns a CSV attachment for an admin", async () => {
    m.requireAdminAction.mockResolvedValue({ ok: true, userId: "u" });
    m.getAuditLogPage.mockResolvedValue({ entries: [ENTRY], nextCursor: null });
    const res = await GET(makeRequest());
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/csv; charset=utf-8");
    expect(res.headers.get("content-disposition")).toBe('attachment; filename="audit-log.csv"');
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    const body = await res.text();
    expect(body.split("\r\n")[0]).toBe(
      "id,timestamp,actor_id,actor_role,action,target_table,target_id,payload_jsonb,request_id"
    );
    expect(body).toContain("admin.cache.purge");
  });

  it("parses filter query params and forwards them to the query layer", async () => {
    m.requireAdminAction.mockResolvedValue({ ok: true, userId: "u" });
    m.getAuditLogPage.mockResolvedValue({ entries: [], nextCursor: null });
    await GET(makeRequest("?actorRole=admin&action=admin.cache.purge&dateFrom=2026-12-01"));
    expect(m.getAuditLogPage).toHaveBeenCalledWith(
      expect.objectContaining({
        actorRole: "admin",
        action: "admin.cache.purge",
        dateFrom: "2026-12-01",
      }),
      expect.any(Number)
    );
  });

  it("requests exactly AUDIT_EXPORT_ROW_CAP as the pageSize (the row cap), not the page viewer's PAGE_SIZE", async () => {
    m.requireAdminAction.mockResolvedValue({ ok: true, userId: "u" });
    m.getAuditLogPage.mockResolvedValue({ entries: [], nextCursor: null });
    await GET(makeRequest());
    expect(m.getAuditLogPage).toHaveBeenCalledWith(expect.anything(), 5000);
  });
});
