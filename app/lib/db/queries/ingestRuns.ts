import "server-only";

import { sql } from "drizzle-orm";

import { describeFailure, redact } from "@/app/lib/account/sanitize";
import { db } from "@/app/lib/db/client";
import { INGEST_SOURCES, mergeSources } from "@/app/lib/ingest/sources";
import { deriveJobStatus, RUNS_PER_SOURCE, type JobStatus } from "@/app/lib/ingest/status";

export { RUNS_PER_SOURCE };

// Read model for the admin ingest dashboard (Story 6.2).
//
// NOT `"use cache"`: this is live operational data for admins. Callers MUST have passed
// requireAdmin() first — the plain `db` (role postgres) has no row-level protection of its own.
// Bounded: one round trip, last RUNS_PER_SOURCE rows per source, no N+1.
// `ingest_runs.error` is the worker's repr(exc): untrusted, may embed URLs/hosts/ids. It is
// redacted and capped HERE so no component ever sees the raw text.
export const ERROR_MAX_CHARS = 1000;

export type RunStatus = "running" | "success" | "failed";

export interface IngestRunDTO {
  id: string;
  status: RunStatus;
  startedAt: Date;
  finishedAt: Date | null;
  recordsProcessed: number;
  error: string | null;
}

export interface IngestSourceSummary {
  source: string;
  status: JobStatus;
  reason: string;
  latest: IngestRunDTO | null;
  lastSuccessAt: Date | null;
  runs: IngestRunDTO[];
}

export type IngestDashboardResult =
  | { ok: true; generatedAt: Date; sources: IngestSourceSummary[] }
  | { ok: false };

interface Row {
  id: string;
  source: string;
  status: string;
  started_at: Date | string;
  finished_at: Date | string | null;
  records_processed: number | string | null;
  error: string | null;
  last_success: Date | string | null;
}

const toDate = (v: Date | string): Date => (v instanceof Date ? v : new Date(v));

export function sanitizeError(raw: string | null): string | null {
  if (raw === null || raw === undefined) return null;
  const text = redact(String(raw)).trim();
  if (text === "") return null;
  return text.length > ERROR_MAX_CHARS ? `${text.slice(0, ERROR_MAX_CHARS)}…` : text;
}

function toRun(row: Row): IngestRunDTO {
  const status: RunStatus =
    row.status === "success" || row.status === "failed" ? row.status : "running";
  return {
    id: String(row.id),
    status,
    startedAt: toDate(row.started_at),
    finishedAt: row.finished_at ? toDate(row.finished_at) : null,
    recordsProcessed: Number(row.records_processed ?? 0) || 0,
    error: sanitizeError(row.error),
  };
}

export async function getIngestDashboard(now: Date): Promise<IngestDashboardResult> {
  try {
    const rows = (await db.execute(sql`
      select id, source, status, started_at, finished_at, records_processed, error, last_success
      from (
        select
          id, source, status, started_at, finished_at, records_processed, error,
          row_number() over (partition by source order by started_at desc, id) as rn,
          max(coalesce(finished_at, started_at)) filter (where status = 'success')
            over (partition by source) as last_success
        from ingest_runs
      ) ranked
      where rn <= ${RUNS_PER_SOURCE}
      order by source, started_at desc, id
    `)) as unknown as Row[];

    const bySource = new Map<string, Row[]>();
    for (const row of rows) {
      // Keyed by the TRIMMED name so it matches mergeSources(), which trims: a source stored with
      // stray whitespace must not render as "no runs" while its rows exist.
      const key = String(row.source).trim();
      const list = bySource.get(key) ?? [];
      list.push(row);
      bySource.set(key, list);
    }

    const names = mergeSources(INGEST_SOURCES, [...bySource.keys()]);
    const sources: IngestSourceSummary[] = names.map((source) => {
      const sourceRows = bySource.get(source) ?? [];
      const runs = sourceRows.map(toRun);
      const latest = runs[0] ?? null;
      const lastSuccessRaw = sourceRows[0]?.last_success ?? null;
      const lastSuccessAt = lastSuccessRaw ? toDate(lastSuccessRaw) : null;
      const { status, reason } = deriveJobStatus({ latest, lastSuccessAt, now });
      return { source, status, reason, latest, lastSuccessAt, runs };
    });

    return { ok: true, generatedAt: now, sources };
  } catch (err) {
    // Sanitised: driver messages can contain hostnames, ids and query text.
    console.error("[admin] ingest dashboard query failed:", describeFailure(err));
    return { ok: false };
  }
}
