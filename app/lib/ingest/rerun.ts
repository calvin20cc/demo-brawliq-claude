import "server-only";

import { and, desc, eq, sql } from "drizzle-orm";

import { db } from "@/app/lib/db/client";
import { auditLog } from "@/app/lib/db/schema";

// Re-run cooldown (Story 6.3, AC9). No new table (Open Question 5, recommended): read the audit
// trail that AC5 already requires, rather than add storage just to remember "when did we last ask".
//
// This is a best-effort guard, not a lock: two literally-simultaneous clicks can still both pass
// (there is no advisory lock around it), but it closes almost all of the real gap — the time
// between a successful dispatch and the worker's own `ingest_runs` row appearing (runner
// provisioning + `uv sync` + the anti-bot solve can take tens of seconds to a couple of minutes),
// during which `ingest_runs` alone would still show the source as Failing/Stale and let a second
// click re-dispatch. Worst case on the remaining race: a harmless queued duplicate GitHub Actions
// run — the workflow's own `concurrency` group still stops them running at the same time.
export const RERUN_ACTION = "admin.ingest.rerun";
export const RERUN_COOLDOWN_MINUTES = 5;

export async function wasRecentlyDispatched(source: string, now: Date): Promise<boolean> {
  const rows = await db
    .select({ timestamp: auditLog.timestamp })
    .from(auditLog)
    .where(
      and(
        eq(auditLog.action, RERUN_ACTION),
        sql`${auditLog.payloadJsonb} ->> 'source' = ${source}`,
        sql`${auditLog.payloadJsonb} ->> 'status' = 'dispatched'`
      )
    )
    .orderBy(desc(auditLog.timestamp))
    .limit(1);

  const last = rows[0]?.timestamp;
  if (!last) return false;
  return now.getTime() - last.getTime() < RERUN_COOLDOWN_MINUTES * 60_000;
}
