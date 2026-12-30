import Link from "next/link";

// Filters for the admin audit log (Story 6.5). Deliberately a plain `<form method="get">` — no
// client JS, no useSearchParams — rather than FilterChips.tsx's instant-apply chip pattern: this
// page mixes free-text (actorId) and date-range inputs, which don't suit a toggle-on-click chip,
// and a review tool doesn't need the fighter directory's snappier UX. Submitting always replaces
// the whole query string (the browser's native GET-form behaviour), which drops any previous
// `cursor`/`cursorTs`/`cursorId` for free — the same "any filter change resets pagination" rule
// FilterChips enforces by hand.

const FIELD = "border-border bg-bg text-text rounded border px-2 py-1.5 text-sm";
const LABEL = "text-text-muted text-xs";

// The dropdown options come from a live DISTINCT query (Story 6.5), which can lag the filter
// actually in effect — a renamed/retired action still in the URL, or a value the query missed.
// Keep the current value in the list even when the distinct query no longer has it, so the
// dropdown never silently renders "Any" while the filter is still applied server-side.
function withCurrent(values: string[], current: string): string[] {
  return current && !values.includes(current) ? [...values, current] : values;
}

export interface AuditFilterBarProps {
  actorId: string;
  actorRole: string;
  action: string;
  targetTable: string;
  dateFrom: string;
  dateTo: string;
  actions: string[];
  actorRoles: string[];
  targetTables: string[];
}

export function AuditFilterBar({
  actorId,
  actorRole,
  action,
  targetTable,
  dateFrom,
  dateTo,
  actions,
  actorRoles,
  targetTables,
}: AuditFilterBarProps) {
  return (
    <form
      method="get"
      aria-label="Filter audit log"
      className="bg-surface flex flex-wrap items-end gap-3 rounded p-4"
    >
      <div className="flex flex-col gap-1">
        <label htmlFor="audit-actorId" className={LABEL}>
          Actor ID
        </label>
        <input
          id="audit-actorId"
          name="actorId"
          defaultValue={actorId}
          placeholder="uuid"
          className={FIELD}
        />
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor="audit-actorRole" className={LABEL}>
          Actor role
        </label>
        <select id="audit-actorRole" name="actorRole" defaultValue={actorRole} className={FIELD}>
          <option value="">Any</option>
          {withCurrent(actorRoles, actorRole).map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </select>
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor="audit-action" className={LABEL}>
          Action
        </label>
        <select id="audit-action" name="action" defaultValue={action} className={FIELD}>
          <option value="">Any</option>
          {withCurrent(actions, action).map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </select>
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor="audit-targetTable" className={LABEL}>
          Target table
        </label>
        <select
          id="audit-targetTable"
          name="targetTable"
          defaultValue={targetTable}
          className={FIELD}
        >
          <option value="">Any</option>
          {withCurrent(targetTables, targetTable).map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor="audit-dateFrom" className={LABEL}>
          From
        </label>
        <input
          id="audit-dateFrom"
          type="date"
          name="dateFrom"
          defaultValue={dateFrom}
          className={FIELD}
        />
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor="audit-dateTo" className={LABEL}>
          To
        </label>
        <input
          id="audit-dateTo"
          type="date"
          name="dateTo"
          defaultValue={dateTo}
          className={FIELD}
        />
      </div>

      <button
        type="submit"
        className="bg-brand-gold text-bg rounded px-4 py-1.5 text-sm font-medium"
      >
        Apply filters
      </button>
      <Link
        href="/admin/audit"
        className="text-text-muted hover:text-text text-sm underline underline-offset-2"
      >
        Clear
      </Link>
    </form>
  );
}
