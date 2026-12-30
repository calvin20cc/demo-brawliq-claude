import type { AuditLogEntry } from "@/app/lib/db/queries/auditLog";

// A small, from-scratch CSV builder (Story 6.5) — no CSV helper existed anywhere in this codebase
// before this story (Story 5.8's data export is JSON-only), and one call site doesn't earn a
// dependency. RFC 4180: CRLF line endings, a cell containing a comma/quote/newline is quoted, an
// embedded quote is doubled.

// The CSV export is not an unbounded table dump — it reuses getAuditLogPage() with this as its
// pageSize, so one request never tries to serialize an ever-growing table.
export const AUDIT_EXPORT_ROW_CAP = 5000;

export const AUDIT_CSV_HEADERS = [
  "id",
  "timestamp",
  "actor_id",
  "actor_role",
  "action",
  "target_table",
  "target_id",
  "payload_jsonb",
  "request_id",
] as const;

function cellValue(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (v instanceof Date) return v.toISOString();
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
}

function csvCell(raw: unknown): string {
  const value = cellValue(raw);
  // Formula-injection guard: a cell starting with =, +, -, or @ is read as a formula by
  // Excel/Sheets when this CSV is opened there. A leading apostrophe forces text
  // interpretation without changing the visible value.
  const safe = /^[=+\-@]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function toAuditCsv(rows: AuditLogEntry[]): string {
  const lines = [AUDIT_CSV_HEADERS.join(",")];
  for (const row of rows) {
    lines.push(
      [
        row.id,
        row.timestamp,
        row.actorId,
        row.actorRole,
        row.action,
        row.targetTable,
        row.targetId,
        row.payloadJsonb,
        row.requestId,
      ]
        .map(csvCell)
        .join(",")
    );
  }
  return lines.join("\r\n") + "\r\n";
}
