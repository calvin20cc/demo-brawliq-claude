import { redirect } from "next/navigation";

import type { DataExportActionState } from "@/app/actions/dataExport";
import { HomeSectionEmpty } from "@/app/components/templates/HomeViewTemplate";
import { signExportUrl } from "@/app/lib/account/exportStorage";
import {
  getLatestExportRequest,
  isPreparing,
  nextAllowedAt,
  type LatestExportRequest,
} from "@/app/lib/account/exportRequests";
import { describeFailure } from "@/app/lib/account/sanitize";
import { getCurrentUserId } from "@/app/lib/auth/user";

import { DataExportForm } from "./DataExportForm";

// The per-user part of /account/data-export. Reads cookies, so the page renders it inside
// <Suspense> (cacheComponents). The proxy normally redirects signed-out visitors first; the
// redirect below is the safety net.
//
// The signed URL is never stored: for a still-valid `ready` export it is re-minted here for the
// REMAINING lifetime (signExportUrl clamps to 24h), so a reload keeps working until it expires.
// The object path is DERIVED from the verified user id + request id (inside signExportUrl) — never
// read from the row's `storage_path` — so even a tampered row can't make the secret-key client sign
// someone else's file.
export async function DataExportContent() {
  const userId = await getCurrentUserId();
  if (!userId) redirect("/auth/signin?next=%2Faccount%2Fdata-export");

  // JSX stays outside try/catch (react-hooks/error-boundaries): capture the data first.
  let latest: LatestExportRequest | null = null;
  let readFailed = false;
  try {
    latest = await getLatestExportRequest(userId);
  } catch (err) {
    readFailed = true;
    console.error("[data-export] could not read the latest request:", describeFailure(err));
  }
  if (readFailed) {
    return <HomeSectionEmpty>We couldn&apos;t load your export status right now.</HomeSectionEmpty>;
  }

  const now = new Date();
  let initialState: DataExportActionState = null;
  let linkUnavailable = false;

  if (
    latest?.status === "ready" &&
    latest.expiresAt &&
    new Date(latest.expiresAt).getTime() > now.getTime()
  ) {
    const remaining = Math.floor((new Date(latest.expiresAt).getTime() - now.getTime()) / 1000);
    try {
      const url = await signExportUrl(userId, latest.id, remaining);
      initialState = { ok: true, url, expiresAt: new Date(latest.expiresAt).toISOString() };
    } catch (err) {
      console.error("[data-export] could not re-sign the export link:", describeFailure(err));
      linkUnavailable = true;
    }
  }

  // The link exists but couldn't be reopened right now: say so and stop. (Showing the rate-limit
  // text here would leave the user with two contradictory messages and no way forward.)
  if (linkUnavailable) {
    return (
      <HomeSectionEmpty>
        We couldn&apos;t reopen your export link right now. Please reload this page in a moment.
      </HomeSectionEmpty>
    );
  }

  const preparing = initialState === null && isPreparing(latest, now);

  if (initialState === null && !preparing) {
    const next = nextAllowedAt(latest, now);
    if (next) {
      initialState = { ok: false, error: "rate-limited", nextAllowedAt: next.toISOString() };
    }
  }

  // useActionState ignores a changed initialState, so key the form on it: a refresh / back
  // navigation after the link expired (or the window ended) remounts with the fresh server state.
  const formKey = initialState?.ok
    ? `ready-${initialState.expiresAt}`
    : initialState
      ? `limited-${initialState.error === "rate-limited" ? initialState.nextAllowedAt : "x"}`
      : preparing
        ? "preparing"
        : "idle";

  return <DataExportForm key={formKey} initialState={initialState} preparing={preparing} />;
}
