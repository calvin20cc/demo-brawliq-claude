"use client";

import Link from "next/link";
import { useActionState } from "react";

import {
  requestDataExport,
  type DataExportActionState,
  type DataExportResult,
} from "@/app/actions/dataExport";
import { Button, buttonClasses } from "@/app/components/atomic/Button";

// The request form for /account/data-export (Story 5.8). A real <form action> driven by
// useActionState; every state announces itself politely. Dates are formatted in UTC so the server
// render and the client agree (no hydration mismatch).

const formatUtc = (iso: string): string =>
  `${new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  }).format(new Date(iso))} UTC`;

function Time({ iso }: { iso: string }) {
  return <time dateTime={iso}>{formatUtc(iso)}</time>;
}

export interface DataExportFormProps {
  /** Server-computed starting state: an existing ready link, a rate limit, or null (can request). */
  initialState: DataExportActionState;
  /** A request is being prepared right now (a fresh `pending` row): no button, no 24h message. */
  preparing?: boolean;
}

export function DataExportForm({ initialState, preparing = false }: DataExportFormProps) {
  const [state, formAction, pending] = useActionState<DataExportActionState, FormData>(
    requestDataExport,
    initialState
  );

  const canRequest = !pending && (state === null || (!state.ok && state.error !== "rate-limited"));

  if (preparing && state === null) {
    return (
      <div role="status" aria-live="polite" className="flex flex-col gap-3">
        <p className="text-text text-body">
          An export is already being prepared. Please reload this page in a minute.
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div role="status" aria-live="polite" className="flex flex-col gap-3">
        {pending ? <p className="text-text-muted text-body">Preparing your export…</p> : null}
        {!pending ? <Result state={state} /> : null}
      </div>

      {state?.ok || (state && !state.ok && state.error === "rate-limited") ? null : (
        <form action={formAction}>
          <Button type="submit" disabled={!canRequest} isLoading={pending}>
            Request my data
          </Button>
        </form>
      )}
    </div>
  );
}

function Result({ state }: { state: DataExportActionState }) {
  if (state === null) return null;

  if (state.ok) {
    return (
      <>
        <p className="text-text text-body">Your export is ready.</p>
        <a
          href={state.url}
          download
          rel="noopener noreferrer"
          className={`${buttonClasses("primary")} w-fit`}
        >
          Download your data
        </a>
        <p className="text-text-muted text-body-sm">
          This private link expires on <Time iso={state.expiresAt} />. You can request another
          export from that time (one every 24 hours).
        </p>
      </>
    );
  }

  return <FailureMessage state={state} />;
}

function FailureMessage({ state }: { state: Exclude<DataExportResult, { ok: true }> }) {
  if (state.error === "rate-limited") {
    return (
      <p className="text-text text-body">
        You can request another export on <Time iso={state.nextAllowedAt} />. (One export every 24
        hours.)
      </p>
    );
  }
  if (state.error === "unauthenticated") {
    return (
      <p className="text-text text-body">
        Your session has expired.{" "}
        <Link
          href="/auth/signin?next=%2Faccount%2Fdata-export"
          className="text-brand-gold inline-flex min-h-[44px] items-center underline-offset-2 hover:underline"
        >
          Sign in again
        </Link>{" "}
        to continue.
      </p>
    );
  }
  return (
    <p className="text-text text-body">
      Something went wrong and your export wasn&apos;t created. Please try again — this attempt
      didn&apos;t count toward your one export per 24 hours.
    </p>
  );
}
