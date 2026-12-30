import { describe, expect, it } from "vitest";

import { AUDIT_CSV_HEADERS, toAuditCsv } from "./auditCsv";
import { auditLog } from "@/app/lib/db/schema";
import type { AuditLogEntry } from "@/app/lib/db/queries/auditLog";

function entry(overrides: Partial<AuditLogEntry> = {}): AuditLogEntry {
  return {
    id: "11111111-1111-1111-1111-111111111111",
    timestamp: new Date("2026-12-23T12:00:00.000Z"),
    actorId: "22222222-2222-2222-2222-222222222222",
    actorRole: "admin",
    action: "admin.cache.purge",
    targetTable: null,
    targetId: null,
    payloadJsonb: { mode: "tags", tags: ["fighters"] },
    requestId: null,
    ...overrides,
  };
}

describe("toAuditCsv", () => {
  it("header row matches toAuditCsv's own header constant", () => {
    const csv = toAuditCsv([]);
    expect(csv.split("\r\n")[0]).toBe(AUDIT_CSV_HEADERS.join(","));
  });

  it("header constant matches the real audit_log column names (catches a schema rename)", () => {
    const expected = [
      auditLog.id.name,
      auditLog.timestamp.name,
      auditLog.actorId.name,
      auditLog.actorRole.name,
      auditLog.action.name,
      auditLog.targetTable.name,
      auditLog.targetId.name,
      auditLog.payloadJsonb.name,
      auditLog.requestId.name,
    ];
    expect(AUDIT_CSV_HEADERS).toEqual(expected);
  });

  it("emits one row per entry, serializing the payload as JSON", () => {
    const csv = toAuditCsv([entry()]);
    const lines = csv.split("\r\n");
    expect(lines[1]).toContain("admin.cache.purge");
    expect(lines[1]).toContain('"{""mode"":""tags"",""tags"":[""fighters""]}"');
  });

  it("renders a null field as an empty cell", () => {
    const csv = toAuditCsv([entry({ actorId: null, targetTable: null, targetId: null })]);
    const cells = csv.split("\r\n")[1].split(",");
    expect(cells[2]).toBe(""); // actor_id
  });

  it("quotes and escapes a value containing a comma", () => {
    const csv = toAuditCsv([entry({ action: "a,b" })]);
    expect(csv).toContain('"a,b"');
  });

  it("quotes and escapes a value containing a double quote", () => {
    const csv = toAuditCsv([entry({ action: 'a"b' })]);
    expect(csv).toContain('"a""b"');
  });

  it("quotes a value containing a newline", () => {
    const csv = toAuditCsv([entry({ action: "a\nb" })]);
    expect(csv).toContain('"a\nb"');
  });

  it("prefixes a value starting with = with an apostrophe to defuse formula injection", () => {
    const csv = toAuditCsv([entry({ action: "=cmd|'/c calc'!A1" })]);
    const row = csv.split("\r\n")[1];
    expect(row).toContain("'=cmd|'/c calc'!A1");
  });

  it.each([["+1"], ["-1"], ["@SUM(A1)"]])(
    "prefixes a value starting with %s with an apostrophe",
    (value) => {
      const csv = toAuditCsv([entry({ action: value })]);
      const row = csv.split("\r\n")[1];
      expect(row.startsWith(`${entry().id},${entry().timestamp.toISOString()},`)).toBe(true);
      expect(row).toContain(`'${value}`);
    }
  );

  it("does not prefix a value that merely contains = elsewhere", () => {
    const csv = toAuditCsv([entry({ action: "a=b" })]);
    const row = csv.split("\r\n")[1];
    expect(row).toContain("a=b");
    expect(row).not.toContain("'a=b");
  });

  it("ends the output with a trailing CRLF and no extra blank rows", () => {
    const csv = toAuditCsv([entry()]);
    expect(csv.endsWith("\r\n")).toBe(true);
    expect(csv.split("\r\n")).toHaveLength(3); // header + 1 row + trailing empty
  });

  it("returns just the header for an empty row list", () => {
    const csv = toAuditCsv([]);
    expect(csv).toBe(AUDIT_CSV_HEADERS.join(",") + "\r\n");
  });
});
