import type { AuditLogFilters } from "@/app/lib/db/queries/auditLog";

// Shared between the /admin/audit page and its CSV export route (Story 6.5) so the two never
// diverge on what a given query string means. `get` abstracts over the two different input shapes:
// Next's `searchParams` (page) and `URLSearchParams` (route handler).
export function parseAuditFilters(get: (key: string) => string | undefined): AuditLogFilters {
  return {
    actorId: get("actorId") || undefined,
    actorRole: get("actorRole") || undefined,
    action: get("action") || undefined,
    targetTable: get("targetTable") || undefined,
    dateFrom: get("dateFrom") || undefined,
    dateTo: get("dateTo") || undefined,
  };
}

export function parseAuditCursor(
  get: (key: string) => string | undefined
): AuditLogFilters["cursor"] {
  const timestamp = get("cursorTs");
  const id = get("cursorId");
  return timestamp && id ? { timestamp, id } : undefined;
}
