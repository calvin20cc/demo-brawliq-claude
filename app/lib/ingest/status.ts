// Derived ingest-job status for the admin dashboard (Story 6.2). Pure — no I/O.
//
// `ingest_runs.status` only has running | success | failed. "Stale" is derived, and "running" can
// lie: a worker that crashes before finish_run() leaves its row `running` forever, so a running row
// only counts as Running while it is young.

export type JobStatus = "healthy" | "failing" | "running" | "stale";

// Cron is daily (09:00 UTC) but observed starts drift ~6 h; 36 h = cadence + drift + margin.
export const STALE_AFTER_HOURS = 36;
// The workflow's timeout is 30 min; anything still "running" after 45 min never finished.
export const RUNNING_MAX_MINUTES = 45;
// Lives here, not in ingestRuns.ts, so a presentation component (AdminJobStatus) can reference it
// without a runtime dependency on the `db` client (which throws if DATABASE_URL is unset).
export const RUNS_PER_SOURCE = 10;

const HOUR_MS = 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;

export interface RunTimes {
  status: "running" | "success" | "failed";
  startedAt: Date;
  finishedAt: Date | null;
}

export interface StatusInput {
  latest: RunTimes | null;
  lastSuccessAt: Date | null;
  now: Date;
}

export interface StatusResult {
  status: JobStatus;
  // Why, in a short human phrase (shown next to the badge).
  reason: string;
}

export function deriveJobStatus({ latest, lastSuccessAt, now }: StatusInput): StatusResult {
  if (!latest) return { status: "stale", reason: "No runs recorded" };

  if (latest.status === "running") {
    // A start time in the future (clock skew) counts as "just started".
    const ageMs = Math.max(0, now.getTime() - latest.startedAt.getTime());
    if (ageMs <= RUNNING_MAX_MINUTES * MINUTE_MS) {
      return { status: "running", reason: "Run in progress" };
    }
    return { status: "stale", reason: "Run started but never finished" };
  }

  if (latest.status === "failed") return { status: "failing", reason: "Latest run failed" };

  const successAt = lastSuccessAt ?? latest.finishedAt ?? latest.startedAt;
  const sinceSuccessMs = now.getTime() - successAt.getTime();
  if (sinceSuccessMs > STALE_AFTER_HOURS * HOUR_MS) {
    return { status: "stale", reason: `No successful run in ${STALE_AFTER_HOURS}h` };
  }
  return { status: "healthy", reason: "Latest run succeeded" };
}

// Wall-clock duration of a finished run; null while running or when the times are inconsistent.
export function runDurationMs(run: Pick<RunTimes, "startedAt" | "finishedAt">): number | null {
  if (!run.finishedAt) return null;
  const ms = run.finishedAt.getTime() - run.startedAt.getTime();
  return ms >= 0 ? ms : null;
}

export function formatDuration(ms: number | null): string {
  if (ms === null) return "—";
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${s % 60}s`;
  return `${Math.floor(m / 60)}h ${m % 60}m`;
}
