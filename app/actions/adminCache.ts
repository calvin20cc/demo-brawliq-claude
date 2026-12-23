"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { z } from "zod";

import { describeFailure } from "@/app/lib/account/sanitize";
import { requireAdminAction } from "@/app/lib/auth/admin";
import { db } from "@/app/lib/db/client";
import { auditLog } from "@/app/lib/db/schema";
import {
  AUDIT_ACTION_CACHE_PURGE,
  KNOWN_TAGS,
  parsePurgeInput,
  type KnownTag,
  type RejectedEntry,
} from "@/app/lib/ingest/cachePurge";

// Admin cache purge (Story 6.3). A direct Server Action — already gated by `requireAdminAction()` —
// calling `revalidatePath`/`revalidateTag` itself, NOT a loopback through the HMAC-signed
// `/api/revalidate` route (that route is for the external ingest worker, a different trust
// boundary; looping back through it here would add latency/complexity for no safety benefit).

export type PurgeResult =
  | { ok: true; paths: string[]; tags: string[]; rejected: RejectedEntry[] }
  | { ok: false; error: "forbidden" }
  | { ok: false; error: "empty"; rejected: RejectedEntry[] }
  | { ok: false; error: "confirm-required" };

const inputSchema = z.object({
  raw: z.string().max(5000).optional(),
  presetTags: z.array(z.enum(KNOWN_TAGS)).max(KNOWN_TAGS.length).optional(),
  // "Purge everything" (all KNOWN_TAGS at once) requires the AlertDialog's confirmation — the
  // client only ever sets this after the dialog's confirm button, but the SERVER re-checks it
  // (AC4 must not be a client-only gate).
  confirmed: z.boolean().optional(),
});

async function audit(
  actorId: string,
  payload: { paths: string[]; tags: string[]; rejectedCount: number }
): Promise<void> {
  try {
    await db.insert(auditLog).values({
      actorId,
      actorRole: "admin",
      action: AUDIT_ACTION_CACHE_PURGE,
      payloadJsonb: payload,
    });
  } catch (err) {
    console.error("[admin] could not write the cache-purge audit row:", describeFailure(err));
  }
}

export async function purgeCache(input: {
  raw?: string;
  presetTags?: string[];
  confirmed?: boolean;
}): Promise<PurgeResult> {
  const admin = await requireAdminAction();
  if (!admin.ok) return { ok: false, error: "forbidden" };

  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "empty", rejected: [] };

  const fromText = parsePurgeInput(parsed.data.raw);
  const presetTags = [...new Set(parsed.data.presetTags ?? [])];
  const tags = [...new Set([...fromText.tags, ...presetTags])];
  const paths = [...new Set(fromText.paths)];

  if (paths.length === 0 && tags.length === 0) {
    // AC5: audited even when nothing was purged, so there's a trail of the attempt.
    await audit(admin.userId, { paths, tags, rejectedCount: fromText.rejected.length });
    return { ok: false, error: "empty", rejected: fromText.rejected };
  }

  const isMassPurge = KNOWN_TAGS.every((t) => tags.includes(t));
  if (isMassPurge && !parsed.data.confirmed) {
    // AC5: a refused mass purge is still an attempt worth a trail, same as the "empty" branch above.
    await audit(admin.userId, { paths, tags, rejectedCount: fromText.rejected.length });
    return { ok: false, error: "confirm-required" };
  }

  for (const path of paths) revalidatePath(path);
  for (const tag of tags) revalidateTag(tag, "max");

  await audit(admin.userId, { paths, tags, rejectedCount: fromText.rejected.length });
  return { ok: true, paths, tags, rejected: fromText.rejected };
}

// ── Thin FormData/useActionState wrappers around purgeCache() (Story 6.3) ──────────────────────
// `purgeCache` takes a plain object so its tests stay simple; these three are the only things a
// <form action> ever binds to, keeping the "parse FormData" boundary in one place per form shape.

export type PurgeActionState = PurgeResult | null;

// One preset-tag button = one tiny form, bound with that tag (`purgeCachePreset.bind(null, tag)`),
// matching the leading-bound-arg + (prevState, formData) shape used by rerunIngestSource (6.3).
export async function purgeCachePreset(
  tag: KnownTag,
  _previousState?: PurgeActionState,
  _formData?: FormData
): Promise<PurgeResult> {
  void _previousState;
  void _formData;
  return purgeCache({ presetTags: [tag] });
}

// The free-text box: whatever the admin pasted, no presets, never pre-confirmed.
export async function purgeCacheText(
  _previousState: PurgeActionState,
  formData: FormData
): Promise<PurgeResult> {
  const raw = formData.get("raw");
  return purgeCache({ raw: typeof raw === "string" ? raw : undefined });
}

// "Purge everything": all KNOWN_TAGS, pre-confirmed. Only ever reachable through the AlertDialog's
// confirm button (DeleteAccountForm's confirmForm pattern) — never a plain, unconfirmed click.
export async function purgeCacheEverything(
  _previousState?: PurgeActionState,
  _formData?: FormData
): Promise<PurgeResult> {
  void _previousState;
  void _formData;
  return purgeCache({ presetTags: [...KNOWN_TAGS], confirmed: true });
}
