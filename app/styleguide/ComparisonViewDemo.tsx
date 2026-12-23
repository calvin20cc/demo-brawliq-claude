"use client";

import { useState } from "react";

import { ComparisonView } from "@/app/components/composite/ComparisonView";
import type {
  ComparisonViewStatRow,
  FighterComparisonInfo,
} from "@/app/components/composite/ComparisonView";

const DEMO_FIGHTER_A: FighterComparisonInfo = {
  name: "Ilia Topuria",
  slug: "ilia-topuria",
  record: "16-0-0",
  rounds: [
    {
      roundNumber: 1,
      sigStrikesLanded: 42,
      sigStrikesAttempted: 68,
      takedownsLanded: 1,
      knockdowns: 1,
    },
    {
      roundNumber: 2,
      sigStrikesLanded: 35,
      sigStrikesAttempted: 55,
      takedownsLanded: 0,
      knockdowns: 0,
    },
    {
      roundNumber: 3,
      sigStrikesLanded: 28,
      sigStrikesAttempted: 40,
      takedownsLanded: 2,
      knockdowns: 0,
    },
  ],
  situationalStats: {
    sigStrikesLanded: 120,
    sigStrikesAttempted: 200,
    takedownsLanded: 15,
    takedownsAttempted: 25,
    controlTimeSeconds: 300,
    knockdowns: 4,
    sampleSize: 18,
  },
};

const DEMO_FIGHTER_B: FighterComparisonInfo = {
  name: "Max Holloway",
  slug: "max-holloway",
  record: "26-7-0",
  rounds: [
    {
      roundNumber: 1,
      sigStrikesLanded: 55,
      sigStrikesAttempted: 80,
      takedownsLanded: 0,
      knockdowns: 0,
    },
    {
      roundNumber: 2,
      sigStrikesLanded: 48,
      sigStrikesAttempted: 70,
      takedownsLanded: 0,
      knockdowns: 0,
    },
    {
      roundNumber: 3,
      sigStrikesLanded: 60,
      sigStrikesAttempted: 88,
      takedownsLanded: 0,
      knockdowns: 0,
    },
  ],
  situationalStats: {
    sigStrikesLanded: 210,
    sigStrikesAttempted: 320,
    takedownsLanded: 3,
    takedownsAttempted: 8,
    controlTimeSeconds: 120,
    knockdowns: 1,
    sampleSize: 22,
  },
};

const DEMO_COMPARISON_ROWS: ComparisonViewStatRow[] = [
  {
    label: "Sig. Strikes",
    leftValue: 120,
    rightValue: 210,
    favored: "right",
    tooltip: "Total significant strikes landed across all fights in the selected filter.",
  },
  { label: "Takedowns", leftValue: 15, rightValue: 3, favored: "left" },
  { label: "Control (s)", leftValue: 300, rightValue: 120, favored: "left" },
  { label: "Knockdowns", leftValue: 4, rightValue: 1, favored: "left" },
];

export function ComparisonViewDemo() {
  const [isLoading, setIsLoading] = useState(false);

  function handleFilterChange() {
    setIsLoading(true);
    setTimeout(() => setIsLoading(false), 150);
  }

  return (
    <ComparisonView
      fighterA={DEMO_FIGHTER_A}
      fighterB={DEMO_FIGHTER_B}
      comparisonRows={DEMO_COMPARISON_ROWS}
      prediction={{
        probFighterA: 0.64,
        confidenceLow: 0.55,
        confidenceHigh: 0.73,
        confident: true,
      }}
      variant="interactive"
      isLoading={isLoading}
      onFilterChange={handleFilterChange}
    />
  );
}
