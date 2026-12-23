import Link from "next/link";

import { formatUtc } from "@/app/components/composite/AdminJobStatus";
import { AuditFilterBar } from "@/app/components/composite/AuditFilterBar";
import { AUDIT_EXPORT_ROW_CAP } from "@/app/lib/admin/auditCsv";
import { parseAuditCursor, parseAuditFilters } from "@/app/lib/admin/auditFilters";
import { requireAdminStrict } from "@/app/lib/auth/admin";
import {
  fetchDistinctActions,
  fetchDistinctActorRoles,
  fetchDistinctTargetTables,
  getAuditLogPage,
} from "@/app/lib/db/queries/auditLog";

// The per-request part of /admin/audit (Story 6.5). Re-checks admin status ITSELF — a layout does
// not re-run on client-side navigation — and uses the STRICT check (claim + the role in the
// database), same as /admin/ingest, because this page exposes real operational/compliance data: a
// revoked or banned admin must lose it on the next request, not when their token expires.

type SearchParams = Record<string, string | string[] | undefined>;

function str(v: string | string[] | undefined): string {
  return Array.isArray(v) ? v[0] : (v ?? "");
}

// Carries the current filters into a new URL under `basePath`, always dropping any existing
// cursor — pagination only ever moves forward from the CURRENT filtered view, never across one.
function buildHref(
  basePath: string,
  sp: SearchParams,
  overrides: Record<string, string | undefined>
): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(sp)) {
    const v = Array.isArray(value) ? value[0] : value;
    if (v) params.set(key, v);
  }
  params.delete("cursorTs");
  params.delete("cursorId");
  for (const [key, value] of Object.entries(overrides)) {
    if (value) params.set(key, value);
    else params.delete(key);
  }
  const qs = params.toString();
  return qs ? `${basePath}?${qs}` : basePath;
}

function orDash(v: string | null): string {
  return v && v.trim() !== "" ? v : "—";
}

export async function AuditLogContent({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireAdminStrict();

  const sp = await searchParams;
  const get = (key: string) => str(sp[key]) || undefined;
  const filters = parseAuditFilters(get);
  const cursor = parseAuditCursor(get);

  const [page, actions, actorRoles, targetTables] = await Promise.all([
    getAuditLogPage({ ...filters, cursor }),
    fetchDistinctActions(),
    fetchDistinctActorRoles(),
    fetchDistinctTargetTables(),
  ]);

  const { entries, nextCursor } = page;
  const loadMoreHref = nextCursor
    ? buildHref("/admin/audit", sp, { cursorTs: nextCursor.timestamp, cursorId: nextCursor.id })
    : null;
  const exportHref = buildHref("/api/admin/audit/export", sp, {});

  return (
    <div className="flex flex-col gap-6">
      <AuditFilterBar
        actorId={filters.actorId ?? ""}
        actorRole={filters.actorRole ?? ""}
        action={filters.action ?? ""}
        targetTable={filters.targetTable ?? ""}
        dateFrom={filters.dateFrom ?? ""}
        dateTo={filters.dateTo ?? ""}
        actions={actions}
        actorRoles={actorRoles}
        targetTables={targetTables}
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-text-muted text-sm">
          Showing {entries.length} entr{entries.length === 1 ? "y" : "ies"}.
        </p>
        <div className="flex flex-col items-end gap-1">
          <a
            href={exportHref}
            className="bg-surface border-border text-text hover:border-brand-gold rounded border px-3 py-1.5 text-sm transition-colors"
          >
            Export CSV
          </a>
          <span className="text-text-muted text-xs">
            Capped at {AUDIT_EXPORT_ROW_CAP.toLocaleString()} rows for the current filters.
          </span>
        </div>
      </div>

      {entries.length === 0 ? (
        <p className="text-text-muted text-body py-12 text-center">
          No audit entries match the selected filters.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">Audit log entries</caption>
            <thead className="text-text-muted font-mono text-xs">
              <tr>
                <th scope="col" className="py-1 pr-4 font-normal">
                  Timestamp
                </th>
                <th scope="col" className="py-1 pr-4 font-normal">
                  Actor
                </th>
                <th scope="col" className="py-1 pr-4 font-normal">
                  Action
                </th>
                <th scope="col" className="py-1 pr-4 font-normal">
                  Target
                </th>
                <th scope="col" className="py-1 font-normal">
                  Payload
                </th>
              </tr>
            </thead>
            <tbody>
              {entries.map((entry) => (
                <tr key={entry.id} className="border-border border-t align-top">
                  <td className="py-2 pr-4">
                    <time dateTime={entry.timestamp.toISOString()}>
                      {formatUtc(entry.timestamp)}
                    </time>
                  </td>
                  <td className="py-2 pr-4">
                    <div className="break-all">{orDash(entry.actorId)}</div>
                    <div className="text-text-muted text-xs">{orDash(entry.actorRole)}</div>
                  </td>
                  <td className="py-2 pr-4 font-mono text-xs">{entry.action}</td>
                  <td className="py-2 pr-4">
                    <div>{orDash(entry.targetTable)}</div>
                    <div className="text-text-muted text-xs break-all">
                      {orDash(entry.targetId)}
                    </div>
                  </td>
                  <td className="py-2">
                    <details className="group">
                      <summary className="text-brand-gold cursor-pointer text-xs underline-offset-2 hover:underline [&::-webkit-details-marker]:hidden">
                        <span className="group-open:hidden">View</span>
                        <span className="hidden group-open:inline">Hide</span>
                      </summary>
                      <pre className="bg-bg mt-1 max-w-md overflow-x-auto rounded p-2 text-xs">
                        {JSON.stringify(entry.payloadJsonb, null, 2)}
                      </pre>
                    </details>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {loadMoreHref ? (
        <div className="flex justify-center">
          <Link
            href={loadMoreHref}
            className="bg-surface border-border text-text hover:border-brand-gold rounded border px-6 py-2 transition-colors"
          >
            Load more
          </Link>
        </div>
      ) : null}
    </div>
  );
}
