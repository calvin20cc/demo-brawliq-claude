import "server-only";

import { AUDIT_EXPORT_ROW_CAP, toAuditCsv } from "@/app/lib/admin/auditCsv";
import { parseAuditFilters } from "@/app/lib/admin/auditFilters";
import { forbiddenResponse, requireAdminAction } from "@/app/lib/auth/admin";
import { getAuditLogPage } from "@/app/lib/db/queries/auditLog";

// CSV export for the admin audit log (Story 6.5). A Route Handler, not a Server Action, since the
// result is a file download — and the FIRST real call site for forbiddenResponse() (it already
// existed, unit-tested in admin.test.ts, but nothing had wired it into an actual route before this).
//
// Re-validates admin status itself: the /admin layout's gate only wraps RENDERED pages, and the
// proxy's matcher explicitly excludes /api/* (see auth/proxy.ts) — this route is reachable without
// either of those, so it must not trust a caller's cookies alone.

export async function GET(request: Request): Promise<Response> {
  const admin = await requireAdminAction();
  if (!admin.ok) return forbiddenResponse();

  const url = new URL(request.url);
  const get = (key: string) => url.searchParams.get(key) ?? undefined;
  const filters = parseAuditFilters(get);

  // The SAME filtered query the page itself uses (AC8: no separate, divergent code path) — just a
  // larger pageSize, which doubles as the export's hard row cap. The page's "Capped at N rows" note
  // already tells the admin about the limit up front, so a truncated export is never a surprise.
  const { entries } = await getAuditLogPage(filters, AUDIT_EXPORT_ROW_CAP);

  const csv = toAuditCsv(entries);

  return new Response(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="audit-log.csv"',
      "Cache-Control": "private, no-store",
    },
  });
}
