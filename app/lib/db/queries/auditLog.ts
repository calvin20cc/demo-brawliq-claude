import "server-only";

import { and, asc, desc, eq, gte, lte, sql } from "drizzle-orm";
import type { SQL } from "drizzle-orm";

import { db } from "@/app/lib/db/client";
import { auditLog } from "@/app/lib/db/schema";
import { isUuid } from "@/app/lib/utils/isUuid";

// Read model for the admin audit log viewer (Story 6.5). NOT `"use cache"`: this is live
// operational/compliance data for admins, same rule as `ingestRuns.ts`. Callers MUST have passed
// requireAdminStrict() first — the plain `db` (role postgres) has no row-level protection of its own.

export const PAGE_SIZE = 24;

const COLUMNS = {
  id: auditLog.id,
  timestamp: auditLog.timestamp,
  actorId: auditLog.actorId,
  actorRole: auditLog.actorRole,
  action: auditLog.action,
  targetTable: auditLog.targetTable,
  targetId: auditLog.targetId,
  payloadJsonb: auditLog.payloadJsonb,
  requestId: auditLog.requestId,
};

export interface AuditLogEntry {
  id: string;
  timestamp: Date;
  actorId: string | null;
  actorRole: string | null;
  action: string;
  targetTable: string | null;
  targetId: string | null;
  payloadJsonb: unknown;
  requestId: string | null;
}

// Opaque to callers: a page's last row, re-submitted as the next page's lower bound. `timestamp`
// alone is NOT unique (unlike e.g. `fighters.slug`), so the cursor is a composite (timestamp, id)
// pair compared as a row — a single-column cursor could skip or duplicate rows whenever two entries
// share a timestamp.
export interface AuditLogCursor {
  timestamp: string;
  id: string;
}

export interface AuditLogFilters {
  actorId?: string;
  actorRole?: string;
  action?: string;
  targetTable?: string;
  /** Inclusive, `YYYY-MM-DD`, interpreted as 00:00:00.000 UTC that day. */
  dateFrom?: string;
  /** Inclusive, `YYYY-MM-DD`, interpreted as 23:59:59.999 UTC that day. */
  dateTo?: string;
  cursor?: AuditLogCursor;
}

export interface AuditLogPage {
  entries: AuditLogEntry[];
  /** Cursor for the next page, or null if this is the last page. */
  nextCursor: AuditLogCursor | null;
}

function startOfDayUtc(dateOnly: string): Date | null {
  const d = new Date(`${dateOnly}T00:00:00.000Z`);
  return Number.isNaN(d.getTime()) ? null : d;
}

function endOfDayUtc(dateOnly: string): Date | null {
  const d = new Date(`${dateOnly}T23:59:59.999Z`);
  return Number.isNaN(d.getTime()) ? null : d;
}

// `pageSize` defaults to PAGE_SIZE for the page viewer; the CSV export route reuses this exact
// function with a larger pageSize (its row cap) instead of a separate, divergent query path.
export async function getAuditLogPage(
  filters: AuditLogFilters,
  pageSize: number = PAGE_SIZE
): Promise<AuditLogPage> {
  const conditions: SQL[] = [];

  if (filters.actorId && isUuid(filters.actorId)) {
    conditions.push(eq(auditLog.actorId, filters.actorId));
  }
  if (filters.actorRole) conditions.push(eq(auditLog.actorRole, filters.actorRole));
  if (filters.action) conditions.push(eq(auditLog.action, filters.action));
  if (filters.targetTable) conditions.push(eq(auditLog.targetTable, filters.targetTable));

  const from = filters.dateFrom ? startOfDayUtc(filters.dateFrom) : null;
  if (from) conditions.push(gte(auditLog.timestamp, from));
  const to = filters.dateTo ? endOfDayUtc(filters.dateTo) : null;
  if (to) conditions.push(lte(auditLog.timestamp, to));

  if (filters.cursor) {
    const cursorTs = new Date(filters.cursor.timestamp);
    if (!Number.isNaN(cursorTs.getTime()) && isUuid(filters.cursor.id)) {
      conditions.push(
        sql`(${auditLog.timestamp}, ${auditLog.id}) < (${cursorTs}::timestamptz, ${filters.cursor.id}::uuid)`
      );
    }
  }

  const rows = await db
    .select(COLUMNS)
    .from(auditLog)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .orderBy(desc(auditLog.timestamp), desc(auditLog.id))
    .limit(pageSize + 1);

  const hasNextPage = rows.length > pageSize;
  const pageRows = hasNextPage ? rows.slice(0, pageSize) : rows;
  const last = pageRows[pageRows.length - 1];
  const nextCursor =
    hasNextPage && last ? { timestamp: last.timestamp.toISOString(), id: last.id } : null;

  return { entries: pageRows, nextCursor };
}

// Filter-dropdown options come from the data itself, not a hardcoded enum — a hardcoded list would
// go stale the next time a story adds a new `action` string (same reasoning as fighters-directory's
// `fetchWeightClasses()`).
export async function fetchDistinctActions(): Promise<string[]> {
  const rows = await db
    .selectDistinct({ v: auditLog.action })
    .from(auditLog)
    .orderBy(asc(auditLog.action));
  return rows.map((r) => r.v).filter((v): v is string => Boolean(v));
}

export async function fetchDistinctActorRoles(): Promise<string[]> {
  const rows = await db
    .selectDistinct({ v: auditLog.actorRole })
    .from(auditLog)
    .orderBy(asc(auditLog.actorRole));
  return rows.map((r) => r.v).filter((v): v is string => Boolean(v));
}

export async function fetchDistinctTargetTables(): Promise<string[]> {
  const rows = await db
    .selectDistinct({ v: auditLog.targetTable })
    .from(auditLog)
    .orderBy(asc(auditLog.targetTable));
  return rows.map((r) => r.v).filter((v): v is string => Boolean(v));
}
