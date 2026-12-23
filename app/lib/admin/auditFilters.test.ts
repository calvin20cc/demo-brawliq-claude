import { describe, expect, it } from "vitest";

import { parseAuditCursor, parseAuditFilters } from "./auditFilters";

function getFrom(params: Record<string, string>) {
  return (key: string) => params[key];
}

describe("parseAuditFilters", () => {
  it("extracts every known filter key", () => {
    const get = getFrom({
      actorId: "u1",
      actorRole: "admin",
      action: "admin.cache.purge",
      targetTable: "ingest_runs",
      dateFrom: "2026-12-01",
      dateTo: "2026-12-23",
    });
    expect(parseAuditFilters(get)).toEqual({
      actorId: "u1",
      actorRole: "admin",
      action: "admin.cache.purge",
      targetTable: "ingest_runs",
      dateFrom: "2026-12-01",
      dateTo: "2026-12-23",
    });
  });

  it("turns an absent or empty key into undefined, not an empty string", () => {
    const result = parseAuditFilters(getFrom({ actorId: "" }));
    expect(result.actorId).toBeUndefined();
    expect(result.action).toBeUndefined();
  });
});

describe("parseAuditCursor", () => {
  it("builds a cursor only when both parts are present", () => {
    const get = getFrom({ cursorTs: "2026-12-23T00:00:00.000Z", cursorId: "id-1" });
    expect(parseAuditCursor(get)).toEqual({ timestamp: "2026-12-23T00:00:00.000Z", id: "id-1" });
  });

  it("returns undefined when only one part is present", () => {
    expect(parseAuditCursor(getFrom({ cursorTs: "2026-12-23T00:00:00.000Z" }))).toBeUndefined();
    expect(parseAuditCursor(getFrom({ cursorId: "id-1" }))).toBeUndefined();
  });

  it("returns undefined when neither part is present", () => {
    expect(parseAuditCursor(getFrom({}))).toBeUndefined();
  });
});
