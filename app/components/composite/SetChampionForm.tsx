"use client";

import { useActionState } from "react";

import { setDivisionChampion, type SetChampionActionState } from "@/app/actions/adminChampions";
import { Button } from "@/app/components/atomic/Button";

// Story 7.5, Task 8: set (or change) a division's champion by fighter slug. Plain text input,
// server-validated — same "admin inputs are plain text, not a fancy picker" posture as
// CachePurgeForm's free-text box, not a new autocomplete component.

const REASON_COPY: Record<string, string> = {
  forbidden: "You no longer have admin access.",
  "invalid-division": "This division no longer has any rated fighters.",
  "fighter-not-found": "No fighter with that slug in this league.",
};

export function SetChampionForm({ league, weightClass }: { league: string; weightClass: string }) {
  const [state, formAction, pending] = useActionState<SetChampionActionState, FormData>(
    setDivisionChampion.bind(null, league, weightClass),
    null
  );

  const inputId = `champion-slug-${league}-${weightClass.replace(/[^a-z0-9_-]/gi, "-")}`;

  return (
    <form action={formAction} className="flex flex-col gap-1">
      <div className="flex flex-wrap items-end gap-2">
        <div className="flex flex-col gap-1">
          <label htmlFor={inputId} className="text-text-muted text-xs">
            Fighter slug
          </label>
          <input
            id={inputId}
            name="fighterSlug"
            type="text"
            placeholder="jon-jones"
            required
            className="bg-surface-2 border-border text-text min-h-[44px] rounded border px-2 py-1 font-mono text-sm"
          />
        </div>
        <Button type="submit" variant="secondary" isLoading={pending} disabled={pending}>
          Set champion
        </Button>
      </div>
      <p role="status" aria-live="polite" className="text-text-muted text-xs">
        {pending
          ? "Setting…"
          : state?.ok
            ? `Set ${state.fighterName} as champion.`
            : state && !state.ok
              ? (REASON_COPY[state.error] ?? "Couldn't set the champion.")
              : ""}
      </p>
    </form>
  );
}
