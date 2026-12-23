"use client";

import { useState, useTransition } from "react";
import { useRouter, usePathname } from "next/navigation";

import { ComparisonViewTemplate } from "@/app/components/templates/ComparisonViewTemplate";
import { ShareableLinkCopy } from "@/app/components/atomic/ShareableLinkCopy";
import type { FighterComparisonInfo } from "@/app/components/composite/ComparisonView";
import type { ComparisonViewStatRow } from "@/app/components/composite/ComparisonView";
import type { ComparisonViewPrediction } from "@/app/components/composite/ComparisonView";
import type { OpponentStance } from "@/app/components/composite/SituationalSplits";

// Public route — no auth required (FR36).

function buildFilterParams(
  stance: OpponentStance | null,
  roundNumber: number | null,
  preserved?: Record<string, string>
): URLSearchParams {
  const params = new URLSearchParams(preserved ?? {});
  if (stance) params.set("stance", stance);
  if (roundNumber !== null) params.set("round", String(roundNumber));
  return params;
}

export interface CompareFilterControllerProps {
  fighterA: FighterComparisonInfo;
  fighterB: FighterComparisonInfo;
  comparisonRows: ComparisonViewStatRow[];
  /** null = unavailable; see ComparisonViewProps.prediction. */
  prediction?: ComparisonViewPrediction | null;
  /** Active stance chip from URL search params — passed as defaultStance to initialize chips. */
  initialStance: OpponentStance | null;
  /** Active round chip from URL search params — passed as defaultRound to initialize chips. */
  initialRound: number | null;
  /** Non-filter params from the URL (e.g. UTM) — threaded through on every filter update to prevent silent loss. */
  preservedParams?: Record<string, string>;
}

export function CompareFilterController({
  fighterA,
  fighterB,
  comparisonRows,
  prediction,
  initialStance,
  initialRound,
  preservedParams,
}: CompareFilterControllerProps) {
  const router = useRouter();
  const pathname = usePathname();
  const [isPending, startTransition] = useTransition();

  // Local state tracks in-flight selection so shareUrl stays current during useTransition.
  const [shareStance, setShareStance] = useState<OpponentStance | null>(initialStance);
  const [shareRound, setShareRound] = useState<number | null>(initialRound);

  const shareQs = buildFilterParams(shareStance, shareRound, preservedParams).toString();
  const siteOrigin = (process.env.NEXT_PUBLIC_SITE_URL ?? "").replace(/\/$/, "");
  const shareUrl = `${siteOrigin}${pathname}${shareQs ? `?${shareQs}` : ""}`;

  function handleFilterChange(stance: OpponentStance | null, roundNumber: number | null) {
    setShareStance(stance);
    setShareRound(roundNumber);
    startTransition(() => {
      const qs = buildFilterParams(stance, roundNumber, preservedParams).toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname);
    });
  }

  return (
    <>
      <div className="mx-auto w-full max-w-4xl px-4 pt-4 flex justify-end">
        <ShareableLinkCopy url={shareUrl} />
      </div>
      <ComparisonViewTemplate
        fighterA={fighterA}
        fighterB={fighterB}
        comparisonRows={comparisonRows}
        prediction={prediction}
        variant="interactive"
        isLoading={isPending}
        onFilterChange={handleFilterChange}
        defaultStance={initialStance}
        defaultRound={initialRound}
      />
    </>
  );
}
