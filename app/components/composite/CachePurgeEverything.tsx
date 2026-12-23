"use client";

import { useActionState } from "react";

import { purgeCacheEverything, type PurgeActionState } from "@/app/actions/adminCache";
import { AlertDialog } from "@/app/components/atomic/AlertDialog";
import { Button } from "@/app/components/atomic/Button";

// "Purge everything" (Story 6.3, UX-DR44): all three known tags at once, behind an AlertDialog
// confirmation — a single preset or path purge is already one explicit click and needs none. The
// form the dialog submits is bound to `confirmed: true`; `purgeCache()` ALSO re-checks that
// server-side, so the confirmation is never only a client-side gate.
const FORM_ID = "purge-everything-form";

export function CachePurgeEverything() {
  const [state, formAction, pending] = useActionState<PurgeActionState, FormData>(
    purgeCacheEverything,
    null
  );

  return (
    <div className="flex flex-col gap-1">
      <form id={FORM_ID} action={formAction} />
      <AlertDialog
        trigger={
          <Button type="button" variant="destructive" isLoading={pending} disabled={pending}>
            Purge everything
          </Button>
        }
        title="Purge every cache tag?"
        description={
          <p>
            This purges fighters, events and predictions all at once — every cached page on the site
            will be rebuilt on its next request. Consider a single preset instead if you only need
            to fix one thing.
          </p>
        }
        cancelLabel="Cancel"
        confirmLabel="Purge everything"
        confirmForm={FORM_ID}
      />
      <p role="status" aria-live="polite" className="text-text-muted font-mono text-xs">
        {pending ? "Purging…" : state?.ok ? "Purged everything." : ""}
      </p>
    </div>
  );
}
