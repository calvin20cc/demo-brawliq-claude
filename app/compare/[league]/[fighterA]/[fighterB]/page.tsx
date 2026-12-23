import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import type { Metadata } from "next";

import { getComparisonPageData, buildComparisonRows } from "@/app/lib/db/queries/compare";
import type { ComparisonFighterInfo as DBFighterInfo } from "@/app/lib/db/queries/compare";
import { CompareFilterController } from "./CompareFilterController";
import { getMatchupPrediction } from "@/app/lib/ml/predictMatchup";
import { getSituationalStats } from "@/app/lib/db/queries/situational";
import type { SituationalFilters } from "@/app/lib/db/queries/situational";
import type { FighterComparisonInfo } from "@/app/components/composite/ComparisonView";
import type {
  OpponentStance,
  SituationalStatsDisplay,
} from "@/app/components/composite/SituationalSplits";

// Public route — no auth required (FR36).

// ── Params types ──────────────────────────────────────────────────────────────
// In Next.js 15+, both params and searchParams are Promises that must be awaited.

type Params = Promise<{ league: string; fighterA: string; fighterB: string }>;
type SearchParams = Promise<{
  stance?: string | string[];
  round?: string | string[];
  [key: string]: string | string[] | undefined;
}>;

// ── Memoize across generateMetadata + page render ─────────────────────────────
// React cache() deduplicates the DB call within a single request so generateMetadata
// and the page default export both call this without firing a second query.
const getCachedData = cache(getComparisonPageData);

// Note: generateStaticParams is intentionally omitted — same rationale as the
// fighter page (app/[league]/fighter/[slug]/page.tsx). With cacheComponents: true,
// generateStaticParams requires ≥1 result at build time (DB unavailable in CI/cold
// deploys). "use cache" + CDN caching gives equivalent performance on first request.

const VALID_STANCES: OpponentStance[] = ["orthodox", "southpaw", "switch"];

// ── Metadata ──────────────────────────────────────────────────────────────────

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { league, fighterA: slugA, fighterB: slugB } = await params;
  const data = await getCachedData(league, slugA, slugB);

  if (!data) {
    return { title: "Fighter Not Found — BrawlIQ" };
  }

  const nameA = data.fighterA.fighter.fullName;
  const nameB = data.fighterB.fighter.fullName;
  const title = `${nameA} vs ${nameB} — Fighter Comparison — BrawlIQ`;
  const description = `Compare ${nameA} and ${nameB} side-by-side. Stats, situational splits, and per-round breakdown on BrawlIQ.`;

  return {
    title,
    description,
    alternates: {
      canonical: `${process.env.NEXT_PUBLIC_SITE_URL ?? ""}/compare/${league}/${slugA}/${slugB}`,
    },
    openGraph: {
      title,
      description,
      type: "website",
      url: `${process.env.NEXT_PUBLIC_SITE_URL ?? ""}/compare/${league}/${slugA}/${slugB}`,
    },
    twitter: {
      card: "summary",
      title,
      description,
    },
  };
}

// ── Page ──────────────────────────────────────────────────────────────────────

function toFighterComparisonInfo(
  info: DBFighterInfo,
  overrideSituationalStats?: SituationalStatsDisplay
): FighterComparisonInfo {
  const { wins, losses, draws } = info.record;
  return {
    name: info.fighter.fullName,
    slug: info.fighter.slug,
    record: `${wins}-${losses}-${draws}`,
    rounds: info.roundStats,
    situationalStats: overrideSituationalStats ?? info.situationalStats,
    // avatarSrc intentionally omitted — no portrait_url column yet; FighterAvatar
    // gracefully falls back to initials when src is undefined.
  };
}

export default async function ComparePage({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: SearchParams;
}) {
  const { league, fighterA: slugA, fighterB: slugB } = await params;
  const sp = await searchParams;

  // Guards: self-comparison → 404; non-alphabetical slug order → redirect to canonical URL
  if (slugA === slugB) notFound();
  if (slugA > slugB) redirect(`/compare/${league}/${slugB}/${slugA}`);

  // Coerce to string — Next.js may produce string[] for duplicate query params
  const rawStance = Array.isArray(sp.stance) ? sp.stance[0] : sp.stance;
  const rawRound = Array.isArray(sp.round) ? sp.round[0] : sp.round;

  // Validate URL filter params — invalid values are silently treated as unset.
  const stance: OpponentStance | null = VALID_STANCES.includes(rawStance as OpponentStance)
    ? (rawStance as OpponentStance)
    : null;
  // Reject non-integer strings (e.g. "1.5", "2e1") before parsing
  const parsedRound =
    rawRound !== undefined && /^\d+$/.test(rawRound) ? parseInt(rawRound, 10) : NaN;
  const round: number | null =
    !isNaN(parsedRound) && parsedRound >= 1 && parsedRound <= 5 ? parsedRound : null;

  // Preserve non-filter params (e.g. UTM) through filter interactions
  const preservedParams = Object.fromEntries(
    Object.entries(sp)
      .filter(([k]) => k !== "stance" && k !== "round")
      .filter((e): e is [string, string] => typeof e[1] === "string")
  );

  const data = await getCachedData(league, slugA, slugB);
  if (!data) notFound();

  // Live prediction call (never cached — see app/lib/ml/predictMatchup.ts) kicked
  // off alongside the situational-stats fetch below so neither blocks the other.
  const predictionPromise = getMatchupPrediction(
    data.fighterA.fighter.id,
    data.fighterB.fighter.id
  );

  // When filters are active, fetch filtered situational stats for both fighters in
  // parallel. getSituationalStats has "use cache" so each (fighterId, filters)
  // combination is cached independently — cache hits keep filter changes fast.
  // When no filters are set, reuse the unfiltered stats already in the page data.
  const hasFilters = stance !== null || round !== null;

  let filteredStatsA: SituationalStatsDisplay = data.fighterA.situationalStats;
  let filteredStatsB: SituationalStatsDisplay = data.fighterB.situationalStats;

  if (hasFilters) {
    const filters: SituationalFilters = {};
    if (stance) filters.opponentStance = stance;
    if (round !== null) filters.roundNumber = round;

    const [rawA, rawB] = await Promise.all([
      getSituationalStats(data.fighterA.fighter.id, filters),
      getSituationalStats(data.fighterB.fighter.id, filters),
    ]);

    // Strip fightCount — SituationalStatsDisplay does not include it.
    filteredStatsA = {
      sigStrikesLanded: rawA.sigStrikesLanded,
      sigStrikesAttempted: rawA.sigStrikesAttempted,
      takedownsLanded: rawA.takedownsLanded,
      takedownsAttempted: rawA.takedownsAttempted,
      controlTimeSeconds: rawA.controlTimeSeconds,
      knockdowns: rawA.knockdowns,
      sampleSize: rawA.sampleSize,
    };
    filteredStatsB = {
      sigStrikesLanded: rawB.sigStrikesLanded,
      sigStrikesAttempted: rawB.sigStrikesAttempted,
      takedownsLanded: rawB.takedownsLanded,
      takedownsAttempted: rawB.takedownsAttempted,
      controlTimeSeconds: rawB.controlTimeSeconds,
      knockdowns: rawB.knockdowns,
      sampleSize: rawB.sampleSize,
    };
  }

  const fighterA = toFighterComparisonInfo(data.fighterA, filteredStatsA);
  const fighterB = toFighterComparisonInfo(data.fighterB, filteredStatsB);
  const comparisonRows = buildComparisonRows(data.fighterA.careerStats, data.fighterB.careerStats);
  const prediction = await predictionPromise;

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "WebPage",
    name: `${data.fighterA.fighter.fullName} vs ${data.fighterB.fighter.fullName} — BrawlIQ`,
    url: `${process.env.NEXT_PUBLIC_SITE_URL ?? ""}/compare/${league}/${slugA}/${slugB}`,
    about: [
      { "@type": "Person", name: data.fighterA.fighter.fullName },
      { "@type": "Person", name: data.fighterB.fighter.fullName },
    ],
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          // Unicode-escape <, >, & so the embedded JSON is always safe HTML
          // (a name containing "</script>" would terminate the tag early).
          __html: JSON.stringify(jsonLd)
            .replace(/</g, "\\u003c")
            .replace(/>/g, "\\u003e")
            .replace(/&/g, "\\u0026"),
        }}
      />
      <CompareFilterController
        fighterA={fighterA}
        fighterB={fighterB}
        comparisonRows={comparisonRows}
        prediction={prediction}
        initialStance={stance}
        initialRound={round}
        preservedParams={preservedParams}
      />
    </>
  );
}
