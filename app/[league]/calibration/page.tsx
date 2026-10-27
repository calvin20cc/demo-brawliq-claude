import { cache } from "react";
import { notFound } from "next/navigation";
import type { Metadata } from "next";

import { getCalibrationPageData } from "@/app/lib/db/queries/calibration";
import { CalibrationPageTemplate } from "@/app/components/templates/CalibrationPageTemplate";

type Params = Promise<{ league: string }>;

// React cache() deduplicates the DB call within a single request —
// generateMetadata and the page default export both call this without firing a
// second query. ("use cache" inside getCalibrationPageData handles CDN-level caching.)
const getCachedCalibrationPageData = cache(getCalibrationPageData);

// ── Metadata ──────────────────────────────────────────────────────────────────

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { league } = await params;
  const data = await getCachedCalibrationPageData(league);

  if (!data) {
    return { title: "Not Found — BrawlIQ" };
  }

  const leagueName = league.toUpperCase();
  const title = `${leagueName} Prediction Accuracy — BrawlIQ`;
  const description = `How accurate BrawlIQ's ${leagueName} predictions have actually been, broken down by weight class.`;
  return {
    title,
    description,
    alternates: { canonical: `/${league}/calibration` },
    openGraph: { title, description, type: "website" },
    twitter: { card: "summary", title, description },
  };
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default async function CalibrationPage({ params }: { params: Params }) {
  const { league } = await params;
  const data = await getCachedCalibrationPageData(league);

  if (!data) {
    notFound();
  }

  return (
    <main className="bg-bg mx-auto max-w-2xl px-4 py-8">
      <CalibrationPageTemplate data={data} league={league} />
    </main>
  );
}
