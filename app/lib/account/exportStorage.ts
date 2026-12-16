import "server-only";

import { createAdminClient } from "@/app/lib/supabase/admin";
import { isUuid } from "@/app/lib/utils/isUuid";

// Storage for personal-data exports (Story 5.8). One PRIVATE bucket, no Storage policies: only server
// code holding the secret key can write, list, sign or delete these objects. EVERY object key is
// derived here from a user id + request id (UUID-checked) as `<userId>/<requestId>.json` — no
// function in this module accepts a caller-supplied path, so a future caller can't sign or delete an
// arbitrary object.
//
// The signed URL is a bearer credential: never log it, never store it (store the expiry and re-sign
// on render), never put it in an audit payload.

export const EXPORT_BUCKET = "data-exports";
export const EXPORT_TTL_SECONDS = 86_400; // 24h
export const EXPORT_DOWNLOAD_NAME = "brawliq-data-export.json";

const LIST_PAGE_SIZE = 1000;

export class ExportStorageError extends Error {
  constructor(operation: string, cause?: unknown) {
    // The cause is attached for operators but its message is never surfaced to the UI, and it can
    // never contain the signed URL (we only build errors around Supabase's own error object).
    super(`export storage ${operation} failed`, { cause });
    this.name = "ExportStorageError";
  }
}

function assertUuid(value: string, label: string): void {
  if (!isUuid(value)) throw new ExportStorageError(`${label} must be a UUID`);
}

export function exportPath(userId: string, requestId: string): string {
  assertUuid(userId, "userId");
  assertUuid(requestId, "requestId");
  return `${userId}/${requestId}.json`;
}

export async function uploadExport(
  userId: string,
  requestId: string,
  json: string
): Promise<{ path: string; bytes: number }> {
  const path = exportPath(userId, requestId);
  const body = new Blob([json], { type: "application/json" });
  const { error } = await createAdminClient()
    .storage.from(EXPORT_BUCKET)
    .upload(path, body, { contentType: "application/json", upsert: false });
  if (error) throw new ExportStorageError("upload", error);
  return { path, bytes: body.size };
}

// The path is DERIVED from the ids. `expiresInSeconds` is clamped to (0, 24h]: a link can never
// outlive the original window.
export async function signExportUrl(
  userId: string,
  requestId: string,
  expiresInSeconds: number = EXPORT_TTL_SECONDS
): Promise<string> {
  const path = exportPath(userId, requestId);
  const ttl = Math.min(EXPORT_TTL_SECONDS, Math.floor(expiresInSeconds));
  if (!Number.isFinite(ttl) || ttl <= 0) throw new ExportStorageError("sign: link already expired");
  const { data, error } = await createAdminClient()
    .storage.from(EXPORT_BUCKET)
    .createSignedUrl(path, ttl, { download: EXPORT_DOWNLOAD_NAME });
  if (error || !data?.signedUrl) throw new ExportStorageError("sign", error);
  return data.signedUrl;
}

// Removes ONE export object (e.g. the file just uploaded for a request that then failed).
export async function deleteExportObject(userId: string, requestId: string): Promise<void> {
  const path = exportPath(userId, requestId);
  const { error } = await createAdminClient().storage.from(EXPORT_BUCKET).remove([path]);
  if (error) throw new ExportStorageError("remove", error);
}

// Removes every export object of one user, optionally keeping one request's file (the export just
// written). Used when a new export replaces the previous one, and by Story 5.9 (account deletion):
// Storage objects do NOT cascade with the `users` row. Lists ALL pages and skips placeholder
// entries (names starting with ".", e.g. `.emptyFolderPlaceholder`).
export async function deleteUserExports(
  userId: string,
  options: { keepRequestId?: string } = {}
): Promise<number> {
  assertUuid(userId, "userId");
  if (options.keepRequestId !== undefined) assertUuid(options.keepRequestId, "keepRequestId");
  const keep = options.keepRequestId ? `${options.keepRequestId}.json` : null;

  const bucket = createAdminClient().storage.from(EXPORT_BUCKET);
  const names: string[] = [];
  for (let offset = 0; ; offset += LIST_PAGE_SIZE) {
    const { data, error } = await bucket.list(userId, { limit: LIST_PAGE_SIZE, offset });
    if (error) throw new ExportStorageError("list", error);
    const page = data ?? [];
    names.push(...page.map((object) => object.name));
    if (page.length < LIST_PAGE_SIZE) break;
  }

  const paths = names
    .filter((name) => !name.startsWith(".") && name !== keep)
    .map((name) => `${userId}/${name}`);
  for (let i = 0; i < paths.length; i += LIST_PAGE_SIZE) {
    const { error } = await bucket.remove(paths.slice(i, i + LIST_PAGE_SIZE));
    if (error) throw new ExportStorageError("remove", error);
  }
  return paths.length;
}
