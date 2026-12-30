"use client";

import { useActionState } from "react";

import { clearDivisionChampion, type ClearChampionActionState } from "@/app/actions/adminChampions";
import { Button } from "@/app/components/atomic/Button";

// Story 7.5, Task 8: vacate a division (e.g. a champion retiring or moving up in weight, the real
// case Task 5 found Islam Makhachev was in). A single explicit click already clears — no
// confirmation dialog, since the worst case is re-setting the same champion again, unlike cache's
// "purge everything".
export function ClearChampionButton({
  league,
  weightClass,
}: {
  league: string;
  weightClass: string;
}) {
  const [state, formAction, pending] = useActionState<ClearChampionActionState, FormData>(
    clearDivisionChampion.bind(null, league, weightClass),
    null
  );

  return (
    <form action={formAction} className="flex flex-col gap-1">
      <Button type="submit" variant="destructive" isLoading={pending} disabled={pending}>
        Clear champion
      </Button>
      <p role="status" aria-live="polite" className="text-text-muted text-xs">
        {pending
          ? "Clearing…"
          : state?.ok
            ? "Cleared — this division is now vacant."
            : state && !state.ok && state.error === "forbidden"
              ? "You no longer have admin access."
              : ""}
      </p>
    </form>
  );
}
