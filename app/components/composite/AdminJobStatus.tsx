import { CircleCheck, CircleX, Clock, LoaderCircle } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/app/lib/utils/cn";
import { formatTimeAgo } from "@/app/lib/utils/formatTimeAgo";
import type { IngestRunDTO, IngestSourceSummary } from "@/app/lib/db/queries/ingestRuns";
import {
  formatDuration,
  runDurationMs,
  RUNS_PER_SOURCE,
  type JobStatus,
} from "@/app/lib/ingest/status";

// One ingest source on the admin dashboard (UX-DR27, Story 6.2). A server component: no JS needed,
// and a native <details> gives keyboard- and screen-reader-operable "Inspect" for free.
//
// The error text arrives ALREADY redacted + capped by the query layer and is rendered as escaped
// text only (never HTML, never a link). Status is conveyed by an icon AND a word, never colour alone.

export const ERROR_PREVIEW_CHARS = 160;

const STATUS: Record<JobStatus, { label: string; badge: string; Icon: typeof CircleCheck }> = {
  healthy: { label: "Healthy", badge: "border-success text-success", Icon: CircleCheck },
  failing: { label: "Failing", badge: "border-danger text-danger", Icon: CircleX },
  running: { label: "Running", badge: "border-info text-info", Icon: LoaderCircle },
  stale: { label: "Stale", badge: "border-warning text-warning", Icon: Clock },
};

const RUN_LABEL: Record<IngestRunDTO["status"], string> = {
  running: "Running",
  success: "Succeeded",
  failed: "Failed",
};

// 2026-12-20 15:10 UTC — absolute, unambiguous, the same on server and client.
export function formatUtc(date: Date): string {
  return `${date.toISOString().slice(0, 16).replace("T", " ")} UTC`;
}

function preview(text: string): string {
  return text.length > ERROR_PREVIEW_CHARS ? `${text.slice(0, ERROR_PREVIEW_CHARS)}…` : text;
}

function Time({ date, now }: { date: Date; now: Date }) {
  return (
    <time dateTime={date.toISOString()}>
      {formatUtc(date)} <span className="text-text-muted">({formatTimeAgo(date, now)})</span>
    </time>
  );
}

export interface AdminJobStatusProps {
  summary: IngestSourceSummary;
  now: Date;
  // Reserved for Story 6.3 (Re-run / Purge cache). Renders nothing unless supplied.
  actions?: ReactNode;
}

export function AdminJobStatus({ summary, now, actions }: AdminJobStatusProps) {
  const { source, status, reason, latest, lastSuccessAt, runs } = summary;
  const { label, badge, Icon } = STATUS[status];
  // Source names are data: build a valid, whitespace-free id from them.
  const headingId = `ingest-${source.replace(/[^a-z0-9_-]/gi, "-")}-heading`;

  return (
    <section aria-labelledby={headingId} className="bg-surface rounded">
      <div className="flex flex-col gap-2 p-4">
        <div className="flex flex-wrap items-center gap-3">
          <h2 id={headingId} className="font-display text-h3 text-text">
            {source}
          </h2>
          <span
            className={cn(
              "inline-flex items-center gap-1.5 rounded border px-2 py-0.5 font-mono text-xs",
              badge
            )}
          >
            <Icon aria-hidden="true" className="h-4 w-4" />
            <span>{label}</span>
          </span>
          <span className="text-text-muted text-sm">{reason}</span>
        </div>

        {latest ? (
          <p className="text-text-muted flex flex-wrap gap-x-6 gap-y-1 text-sm">
            <span>
              Last run: <Time date={latest.startedAt} now={now} />
            </span>
            <span>Duration: {formatDuration(runDurationMs(latest))}</span>
            <span>Records: {latest.recordsProcessed}</span>
            <span>
              Last success: {lastSuccessAt ? <Time date={lastSuccessAt} now={now} /> : "never"}
            </span>
          </p>
        ) : (
          <p className="text-text-muted text-sm">No runs recorded for this source yet.</p>
        )}

        {latest?.error ? (
          <code className="text-danger block font-mono text-xs break-words whitespace-pre-wrap">
            {preview(latest.error)}
          </code>
        ) : null}
      </div>

      <details className="group border-border border-t">
        {/* Short label only: <summary> is phrasing content and is read out as one button name. */}
        <summary className="text-brand-gold flex min-h-[44px] cursor-pointer list-none items-center px-4 text-sm underline-offset-2 hover:underline [&::-webkit-details-marker]:hidden">
          <span className="group-open:hidden">
            Inspect last {Math.min(runs.length, RUNS_PER_SOURCE)} run{runs.length === 1 ? "" : "s"}
          </span>
          <span className="hidden group-open:inline">Hide runs</span>
        </summary>

        <div className="p-4">
          {runs.length === 0 ? (
            <p className="text-text-muted text-sm">Nothing to inspect yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <caption className="sr-only">
                  Last {runs.length} runs for {source}
                </caption>
                <thead className="text-text-muted font-mono text-xs">
                  <tr>
                    <th scope="col" className="py-1 pr-4 font-normal">
                      Started
                    </th>
                    <th scope="col" className="py-1 pr-4 font-normal">
                      Duration
                    </th>
                    <th scope="col" className="py-1 pr-4 font-normal">
                      Outcome
                    </th>
                    <th scope="col" className="py-1 pr-4 font-normal">
                      Records
                    </th>
                    <th scope="col" className="py-1 font-normal">
                      Error
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {runs.map((run) => (
                    <tr key={run.id} className="border-border border-t align-top">
                      <td className="py-2 pr-4">
                        <Time date={run.startedAt} now={now} />
                      </td>
                      <td className="py-2 pr-4">{formatDuration(runDurationMs(run))}</td>
                      <td className="py-2 pr-4">{RUN_LABEL[run.status]}</td>
                      <td className="py-2 pr-4">{run.recordsProcessed}</td>
                      <td className="py-2">
                        {run.error ? (
                          <code className="text-danger font-mono text-xs break-words whitespace-pre-wrap">
                            {run.error}
                          </code>
                        ) : (
                          <span className="text-text-muted">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </details>
      {actions ? <div className="border-border flex gap-2 border-t p-4">{actions}</div> : null}
    </section>
  );
}
