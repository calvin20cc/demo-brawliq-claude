"use client";

import { useActionState } from "react";

import { purgeCacheText, type PurgeActionState } from "@/app/actions/adminCache";
import { Button } from "@/app/components/atomic/Button";
import type { RejectedEntry } from "@/app/lib/ingest/cachePurge";

// Free-text purge (Story 6.3): one path or per-entity tag per line (or comma-separated). Anything
// that isn't one of the app's real route/tag shapes is rejected with a reason, never silently
// dropped — `parsePurgeInput` (app/lib/ingest/cachePurge.ts) is the single source of truth for
// what's valid, shared with the Server Action that actually purges.
export function CachePurgeForm() {
  const [state, formAction, pending] = useActionState<PurgeActionState, FormData>(
    purgeCacheText,
    null
  );

  const purged: string[] = state?.ok ? [...state.paths, ...state.tags] : [];
  const rejected: RejectedEntry[] = !state
    ? []
    : state.ok
      ? state.rejected
      : state.error === "empty"
        ? state.rejected
        : [];
  const forbidden = state !== null && !state.ok && state.error === "forbidden";
  const confirmRequired = state !== null && !state.ok && state.error === "confirm-required";
  const nothingSubmitted =
    state !== null && !state.ok && state.error === "empty" && rejected.length === 0;

  return (
    <form action={formAction} className="flex flex-col gap-3">
      <label htmlFor="cache-purge-raw" className="font-display text-h3 text-text">
        Purge by path or tag
      </label>
      <p id="cache-purge-help" className="text-text-muted text-sm">
        One per line: a fighter/fight/event page path (e.g. /ufc/fighter/jon-jones) or a tag (e.g.
        fighter:jon-jones).
      </p>
      <textarea
        id="cache-purge-raw"
        name="raw"
        rows={4}
        aria-describedby="cache-purge-help"
        className="bg-surface-2 border-border text-text min-h-[44px] rounded border p-2 font-mono text-sm"
      />
      <div>
        <Button type="submit" variant="secondary" isLoading={pending} disabled={pending}>
          Purge
        </Button>
      </div>
      <div role="status" aria-live="polite" className="text-text-muted text-sm">
        {pending && "Purging…"}
        {!pending && forbidden && "You no longer have admin access."}
        {!pending &&
          confirmRequired &&
          'That would purge every known tag — use "Purge everything" for that.'}
        {!pending && nothingSubmitted && "Nothing to purge — the box was empty."}
        {!pending && purged.length > 0 && (
          <p>
            Purged{" "}
            {purged.map((v) => (
              <code key={v} className="font-mono">
                {v}{" "}
              </code>
            ))}
          </p>
        )}
        {!pending && rejected.length > 0 && (
          <ul className="list-disc pl-5">
            {rejected.map((r) => (
              <li key={r.value}>
                <code className="font-mono">{r.value}</code> —{" "}
                {r.reason === "too-many" ? "too many entries" : "not a recognised path or tag"}
              </li>
            ))}
          </ul>
        )}
      </div>
    </form>
  );
}
