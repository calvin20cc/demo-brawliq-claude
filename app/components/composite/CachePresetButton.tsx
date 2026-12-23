"use client";

import { useActionState } from "react";

import { purgeCachePreset, type PurgeActionState } from "@/app/actions/adminCache";
import { Button } from "@/app/components/atomic/Button";
import type { KnownTag } from "@/app/lib/ingest/cachePurge";

// One known-tag preset purge (Story 6.3). A single explicit click already purges — no confirmation
// dialog, unlike "Purge everything" (CachePurgeEverything), which purges all three of these at once.
export function CachePresetButton({ tag, label }: { tag: KnownTag; label: string }) {
  const [state, formAction, pending] = useActionState<PurgeActionState, FormData>(
    purgeCachePreset.bind(null, tag),
    null
  );

  return (
    <form action={formAction} className="flex flex-col gap-1">
      <Button type="submit" variant="secondary" isLoading={pending} disabled={pending}>
        Purge {label}
      </Button>
      <p role="status" aria-live="polite" className="text-text-muted font-mono text-xs">
        {pending
          ? "Purging…"
          : state?.ok
            ? `Purged "${tag}".`
            : state && !state.ok && state.error === "forbidden"
              ? "You no longer have admin access."
              : ""}
      </p>
    </form>
  );
}
