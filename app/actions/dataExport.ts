"use server";

import { buildDataExport, serializeDataExport } from "@/app/lib/account/dataExport";
import {
  EXPORT_TTL_SECONDS,
  deleteExportObject,
  deleteUserExports,
  signExportUrl,
  uploadExport,
} from "@/app/lib/account/exportStorage";
import {
  claimExportRequest,
  markExportFailed,
  markExportReady,
  recordExportAudit,
} from "@/app/lib/account/exportRequests";
import { describeFailure } from "@/app/lib/account/sanitize";
import { getCurrentUserId } from "@/app/lib/auth/user";

// Request a personal-data export (Story 5.8). Server Actions are public POST endpoints: the user
// comes ONLY from the verified session (the action takes no identifier), and nothing throws to the
// client — callers get a discriminated result.
//
// Flow: claim the 1-per-24h allowance atomically → build the JSON → upload it to the private bucket
// → mark the request ready → mint the signed URL (24h from the CLAIM time, so the link expires at
// the same instant the next export is allowed) → best-effort delete the user's older exports →
// audit entry. The signed URL is a bearer credential: it is returned to the owner only, never
// logged, never stored, never put in the audit payload.

export type DataExportResult =
  | { ok: true; url: string; expiresAt: string }
  | { ok: false; error: "unauthenticated" | "failed" }
  | { ok: false; error: "rate-limited"; nextAllowedAt: string };

export type DataExportActionState = DataExportResult | null;

// `useActionState` passes (previousState, formData); both are deliberately ignored.
export async function requestDataExport(
  _previousState?: DataExportActionState,
  _formData?: FormData
): Promise<DataExportResult> {
  void _previousState;
  void _formData;

  const userId = await getCurrentUserId();
  if (!userId) return { ok: false, error: "unauthenticated" };

  let requestId: string;
  let createdAt: Date;
  try {
    const claim = await claimExportRequest(userId);
    if (!claim.claimed) {
      // A deleted account can't export (Story 5.9): treat it like a signed-out session.
      if ("deleted" in claim) return { ok: false, error: "unauthenticated" };
      return { ok: false, error: "rate-limited", nextAllowedAt: claim.nextAllowedAt.toISOString() };
    }
    requestId = claim.requestId;
    createdAt = claim.createdAt;
  } catch (err) {
    console.error("[data-export] could not claim a request:", describeFailure(err));
    return { ok: false, error: "failed" };
  }

  let uploaded = false;
  try {
    const json = serializeDataExport(await buildDataExport(userId));
    const { path, bytes } = await uploadExport(userId, requestId, json);
    uploaded = true;

    // The link lives exactly until the next export is allowed (claim time + 24h, DB clock).
    const expiresAt = new Date(createdAt.getTime() + EXPORT_TTL_SECONDS * 1000);
    const remainingSeconds = Math.floor((expiresAt.getTime() - Date.now()) / 1000);
    await markExportReady(userId, requestId, { storagePath: path, bytes, expiresAt });
    const url = await signExportUrl(userId, requestId, remainingSeconds);

    // Only now that the new export is confirmed: drop the older ones. Best-effort — a failed
    // cleanup must not turn a finished export into a failure.
    try {
      await deleteUserExports(userId, { keepRequestId: requestId });
    } catch (cleanupErr) {
      console.error("[data-export] could not remove older exports:", describeFailure(cleanupErr));
    }

    // The export already exists: an audit hiccup must never turn it into a failure.
    try {
      await recordExportAudit(userId, requestId, { status: "ready", bytes });
    } catch (auditErr) {
      console.error("[data-export] audit entry failed:", describeFailure(auditErr));
    }
    return { ok: true, url, expiresAt: expiresAt.toISOString() };
  } catch (err) {
    console.error("[data-export] export failed:", describeFailure(err));
    if (uploaded) {
      // Don't leave a personal-data file behind for a request that failed.
      try {
        await deleteExportObject(userId, requestId);
      } catch (removeErr) {
        console.error("[data-export] could not remove the new object:", describeFailure(removeErr));
      }
    }
    try {
      // A failed attempt does not consume the 24h allowance (failed rows don't count).
      await markExportFailed(userId, requestId, describeFailure(err));
    } catch (markErr) {
      console.error("[data-export] could not mark the request failed:", describeFailure(markErr));
    }
    try {
      await recordExportAudit(userId, requestId, { status: "failed" });
    } catch (auditErr) {
      console.error("[data-export] audit entry failed:", describeFailure(auditErr));
    }
    return { ok: false, error: "failed" };
  }
}
