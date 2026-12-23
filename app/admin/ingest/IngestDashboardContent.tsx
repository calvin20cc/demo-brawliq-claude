import { AdminJobStatus } from "@/app/components/composite/AdminJobStatus";
import { IngestAutoRefresh } from "@/app/components/composite/IngestAutoRefresh";
import { IngestRerunButton } from "@/app/components/composite/IngestRerunButton";
import { requireAdminStrict } from "@/app/lib/auth/admin";
import { getIngestDashboard } from "@/app/lib/db/queries/ingestRuns";
import { INGEST_SOURCES } from "@/app/lib/ingest/sources";

// Re-run only dispatches the single scheduled `cron-ingest-daily.yml` workflow (Story 6.3 — see
// githubDispatch.ts), which only re-ingests `INGEST_SOURCES`. A source that only appears because a
// manual run (or a dev fixture) wrote a row to `ingest_runs` — mergeSources() never hides those —
// is NOT one GitHub Actions can actually re-run, so the button must not promise it can.
const DISPATCHABLE_SOURCES: readonly string[] = INGEST_SOURCES;

// The per-request part of /admin/ingest (Story 6.2). Re-checks admin status ITSELF, before any
// query — a layout does not re-run on client-side navigation — and uses the STRICT check (claim + the
// role in the database) because it exposes operational data: a revoked or banned admin must lose it
// at the next 30 s refresh, not when their token expires. Not cached: live operational data.
export async function IngestDashboardContent() {
  await requireAdminStrict();

  const now = new Date();
  const result = await getIngestDashboard(now);

  if (!result.ok) {
    return (
      <div className="flex flex-col gap-4">
        <p role="alert" className="bg-surface text-danger rounded p-4 text-sm">
          Couldn&apos;t load ingest status. The database may be unreachable — try again in a moment.
        </p>
        <IngestAutoRefresh generatedAt={now.toISOString()} />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <IngestAutoRefresh generatedAt={result.generatedAt.toISOString()} />
      <div className="flex flex-col gap-4">
        {result.sources.map((summary) => (
          <AdminJobStatus
            key={summary.source}
            summary={summary}
            now={result.generatedAt}
            actions={
              (summary.status === "failing" || summary.status === "stale") &&
              DISPATCHABLE_SOURCES.includes(summary.source) ? (
                <IngestRerunButton source={summary.source} />
              ) : undefined
            }
          />
        ))}
      </div>
    </div>
  );
}
