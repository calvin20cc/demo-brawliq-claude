"use server";

import { z } from "zod";

import { describeFailure } from "@/app/lib/account/sanitize";
import { requireAdminAction } from "@/app/lib/auth/admin";
import { db } from "@/app/lib/db/client";
import { getIngestDashboard } from "@/app/lib/db/queries/ingestRuns";
import { auditLog } from "@/app/lib/db/schema";
import { triggerIngestWorkflow } from "@/app/lib/ingest/githubDispatch";
import { RERUN_ACTION, wasRecentlyDispatched } from "@/app/lib/ingest/rerun";
import { INGEST_SOURCES } from "@/app/lib/ingest/sources";

// Manual ingest re-run (Story 6.3). A Server Action is a public POST endpoint: every argument is
// hostile — `source` is re-validated against the dashboard's own source list, not trusted as-is.
//
// There is no synchronous worker call here (Vercel cannot run the standalone Python package): this
// dispatches the existing scheduled GitHub Actions workflow and returns immediately. The 6.2
// dashboard (polling `ingest_runs` every 30s) is what shows the real Running → Healthy/Failing
// transition once the worker's own run starts — this action only confirms the dispatch succeeded.
export type RerunResult =
  | { ok: true }
  | {
      ok: false;
      error: "forbidden" | "not-failing" | "cooldown" | "dispatch-failed";
      reason?: string;
    };

export type RerunActionState = RerunResult | null;

const sourceSchema = z.string().min(1).max(100);

async function audit(
  actorId: string,
  source: string,
  payload: { status: "dispatched" } | { status: "failed"; reason: string }
): Promise<void> {
  try {
    await db.insert(auditLog).values({
      actorId,
      actorRole: "admin",
      action: RERUN_ACTION,
      targetTable: "ingest_runs",
      payloadJsonb: { source, ...payload },
    });
  } catch (err) {
    // The dispatch attempt already happened (or already failed) — an audit hiccup must not change
    // what is reported back to the admin.
    console.error("[admin] could not write the ingest re-run audit row:", describeFailure(err));
  }
}

// `source` is bound first (`rerunIngestSource.bind(null, source)`) so the remaining signature
// matches `useActionState`'s `(previousState, formData)`.
export async function rerunIngestSource(
  source: string,
  _previousState?: RerunActionState,
  _formData?: FormData
): Promise<RerunResult> {
  void _previousState;
  void _formData;

  const admin = await requireAdminAction();
  if (!admin.ok) return { ok: false, error: "forbidden" };

  const parsed = sourceSchema.safeParse(source);
  if (!parsed.success) return { ok: false, error: "not-failing" };
  const validSource = parsed.data;

  // The workflow has no `workflow_dispatch.inputs` today (Open Question 3) — it always dispatches
  // `--source ufcstats` regardless of what's passed here. A source that only shows up because a
  // manual/dev-fixture run wrote a row to `ingest_runs` (mergeSources() never hides those) is NOT
  // one this dispatch can actually re-run, so refuse rather than silently re-run the wrong source.
  if (!(INGEST_SOURCES as readonly string[]).includes(validSource)) {
    return { ok: false, error: "not-failing" };
  }

  const now = new Date();

  const dashboard = await getIngestDashboard(now);
  // Fail closed: if the dashboard itself can't be read, we cannot confirm the source is actually
  // Failing/Stale, so refuse rather than dispatch blind.
  if (!dashboard.ok) return { ok: false, error: "not-failing" };

  const summary = dashboard.sources.find((s) => s.source === validSource);
  if (!summary || (summary.status !== "failing" && summary.status !== "stale")) {
    return { ok: false, error: "not-failing" };
  }

  if (await wasRecentlyDispatched(validSource, now)) {
    return { ok: false, error: "cooldown" };
  }

  const dispatch = await triggerIngestWorkflow(validSource);
  if (!dispatch.ok) {
    await audit(admin.userId, validSource, { status: "failed", reason: dispatch.reason });
    return { ok: false, error: "dispatch-failed", reason: dispatch.reason };
  }

  await audit(admin.userId, validSource, { status: "dispatched" });
  return { ok: true };
}
