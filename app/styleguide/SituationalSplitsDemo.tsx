"use client";

import { useState } from "react";

import { SituationalSplits } from "@/app/components/composite/SituationalSplits";
import type { SituationalStatsDisplay } from "@/app/components/composite/SituationalSplits";

const DEMO_STATS: SituationalStatsDisplay = {
  sigStrikesLanded: 120,
  sigStrikesAttempted: 200,
  takedownsLanded: 15,
  takedownsAttempted: 25,
  controlTimeSeconds: 300,
  knockdowns: 4,
  sampleSize: 18,
};

export function SituationalSplitsDemo() {
  const [isLoading, setIsLoading] = useState(false);

  function handleFilterChange() {
    setIsLoading(true);
    setTimeout(() => setIsLoading(false), 150);
  }

  return (
    <SituationalSplits
      stats={DEMO_STATS}
      isLoading={isLoading}
      onFilterChange={handleFilterChange}
    />
  );
}
