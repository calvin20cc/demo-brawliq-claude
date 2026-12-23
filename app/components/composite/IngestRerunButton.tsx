"use client";

import { useActionState } from "react";

import { rerunIngestSource, type RerunActionState } from "@/app/actions/adminIngest";
import { Button } from "@/app/components/atomic/Button";

// Shown by AdminJobStatus's `actions` slot only for a Failing/Stale source (Story 6.3). The server
// is the real gate (auth + status + cooldown, re-checked in `rerunIngestSource`); this button is a
// convenience, not a security boundary — the action refuses just as hard if called some other way.
//
// Re-runs the SAME rolling window the daily cron uses for this source, not a single event
// (`packages/ingest` has no per-event CLI flag today — Story 6.3, Open Question 2).

const REASON_COPY: Record<string, string> = {
  forbidden: "You no longer have admin access.",
  "not-failing": "This source isn't currently failing or stale.",
  cooldown: "A re-run was already triggered recently — give it a few minutes.",
};
const DISPATCH_FAILURE_COPY: Record<string, string> = {
  not_configured: "Re-run isn't configured yet (no GitHub token).",
  unauthorized: "GitHub rejected the request (token problem).",
  not_found: "GitHub couldn't find the workflow.",
  invalid_request: "GitHub rejected the request.",
  network: "Couldn't reach GitHub. Try again in a moment.",
};

export function IngestRerunButton({ source }: { source: string }) {
  const [state, formAction, pending] = useActionState<RerunActionState, FormData>(
    rerunIngestSource.bind(null, source),
    null
  );

  const message =
    state && !state.ok
      ? state.error === "dispatch-failed"
        ? (DISPATCH_FAILURE_COPY[state.reason ?? ""] ?? "Couldn't trigger a re-run.")
        : REASON_COPY[state.error]
      : null;

  return (
    <form action={formAction} className="flex flex-col gap-1">
      <Button type="submit" variant="secondary" isLoading={pending} disabled={pending}>
        Re-run
      </Button>
      <p role="status" aria-live="polite" className="text-text-muted font-mono text-xs">
        {pending
          ? "Triggering…"
          : state?.ok
            ? "Triggered — waiting for the worker to start…"
            : (message ?? `Re-runs the last 7 days for ${source}.`)}
      </p>
    </form>
  );
}
