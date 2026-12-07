import { notFound } from "next/navigation";

import { FollowButton } from "@/app/components/atomic/FollowButton";
import { FollowButtonFallback } from "@/app/components/atomic/FollowButtonFallback";
import { FighterAvatar, FighterAvatarSkeleton } from "@/app/components/atomic/FighterAvatar";
import { StatGrid, StatGridSkeleton } from "@/app/components/atomic/StatGrid";
import { StatRow, StatRowSkeleton } from "@/app/components/atomic/StatRow";
import { EventCard, EventCardSkeleton } from "@/app/components/composite/EventCard";
import { FightCard, FightCardSkeleton } from "@/app/components/composite/FightCard";
import { FighterCard, FighterCardSkeleton } from "@/app/components/composite/FighterCard";
import {
  PerRoundTimeline,
  PerRoundTimelineSkeleton,
} from "@/app/components/composite/PerRoundTimeline";
import { SituationalSplitsSkeleton } from "@/app/components/composite/SituationalSplits";
import { ComparisonView, ComparisonViewSkeleton } from "@/app/components/composite/ComparisonView";
import type {
  ComparisonViewStatRow,
  FighterComparisonInfo,
} from "@/app/components/composite/ComparisonView";
import { SearchCommandMenu } from "@/app/components/nav/SearchCommandMenu";
import { ComparisonViewDemo } from "./ComparisonViewDemo";
import { SituationalSplitsDemo } from "./SituationalSplitsDemo";
import { ThemeToggle } from "./ThemeToggle";

// Dev-only route (Story 1.2, AC#5): visual verification of tokens. Not reachable in production.
export const metadata = { title: "Styleguide — BrawlIQ" };

// Literal class strings so Tailwind v4's scanner generates each utility.
const SWATCHES: { group: string; items: { cls: string; label: string }[] }[] = [
  {
    group: "Brand",
    items: [
      { cls: "bg-brand-gold", label: "brand-gold" },
      { cls: "bg-brand-gold-soft", label: "brand-gold-soft" },
      { cls: "bg-brand-gold-deep", label: "brand-gold-deep" },
      { cls: "bg-brand-ink", label: "brand-ink" },
      { cls: "bg-paper", label: "paper" },
    ],
  },
  {
    group: "Surface (theme-aware)",
    items: [
      { cls: "bg-bg", label: "bg" },
      { cls: "bg-surface", label: "surface" },
      { cls: "bg-surface-2", label: "surface-2" },
    ],
  },
  {
    group: "Functional",
    items: [
      { cls: "bg-success", label: "success" },
      { cls: "bg-warning", label: "warning" },
      { cls: "bg-danger", label: "danger" },
      { cls: "bg-info", label: "info" },
    ],
  },
  {
    group: "Prediction (no red/green)",
    items: [
      { cls: "bg-prediction-favored", label: "prediction-favored" },
      { cls: "bg-prediction-other", label: "prediction-other" },
      { cls: "bg-prediction-confidence", label: "prediction-confidence" },
      { cls: "bg-prediction-uncertain", label: "prediction-uncertain" },
    ],
  },
];

const TYPE_SCALE: { cls: string; family: string; label: string }[] = [
  { cls: "text-display", family: "font-display", label: "display 56/72" },
  { cls: "text-h1", family: "font-display", label: "h1 40/56" },
  { cls: "text-h2", family: "font-display", label: "h2 28/36" },
  { cls: "text-h3", family: "font-display", label: "h3 22/28" },
  { cls: "text-body-lg", family: "font-sans", label: "body-lg 18/28" },
  { cls: "text-body", family: "font-sans", label: "body 16/24" },
  { cls: "text-body-sm", family: "font-sans", label: "body-sm 14/20" },
  { cls: "text-stat-hero", family: "font-mono", label: "stat-hero 32/36" },
  { cls: "text-stat", family: "font-mono", label: "stat 14/18" },
  { cls: "text-mono", family: "font-mono", label: "mono 14/20" },
];

// Module-level showcase data for ComparisonView (Story 3.3).
const SHOWCASE_FIGHTER_A: FighterComparisonInfo = {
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
const SHOWCASE_FIGHTER_B: FighterComparisonInfo = {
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
const SHOWCASE_COMPARISON_ROWS: ComparisonViewStatRow[] = [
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

// Module-level showcase data for PerRoundTimeline (Story 3.2).
const SHOWCASE_ROUNDS = [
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
];

// Module-level showcase dates for EventCard/FightCard — hardcoded to avoid new Date() at module scope (hydration mismatch risk).
const SHOWCASE_UPCOMING = new Date(2027, 0, 15);
const SHOWCASE_THIS_WEEK = new Date(2026, 6, 17);
const SHOWCASE_PAST = new Date(2025, 9, 26);

export default function StyleguidePage() {
  if (process.env.NODE_ENV === "production") notFound();

  return (
    <main className="bg-bg text-text mx-auto flex w-full max-w-5xl flex-col gap-12 p-8">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="font-display text-h1">BrawlIQ Styleguide</h1>
        <ThemeToggle />
      </header>

      <section className="flex flex-col gap-4">
        <h2 className="font-display text-h3">FollowButton (Story 5.4)</h2>
        <p className="text-text-muted text-body-sm">
          Static states. The signed-in buttons use a placeholder id, so tapping them while signed in
          is rejected as not-found (nothing is written) and shows the error toast.
        </p>
        <div className="flex flex-wrap items-center gap-6">
          <FollowButton
            targetType="fighter"
            targetId="00000000-0000-4000-8000-000000000000"
            name="Sample Fighter"
            initialFollowing={false}
            isSignedIn
            nextPath="/styleguide"
          />
          <FollowButton
            targetType="fighter"
            targetId="00000000-0000-4000-8000-000000000000"
            name="Sample Fighter"
            initialFollowing
            isSignedIn
            nextPath="/styleguide"
          />
          <FollowButton
            targetType="fighter"
            targetId="00000000-0000-4000-8000-000000000000"
            name="Sample Fighter"
            initialFollowing={false}
            isSignedIn={false}
            nextPath="/styleguide"
          />
          <FollowButtonFallback />
        </div>
      </section>

      {/* Story 1.12 — SearchCommandMenu. Press / to open (or click the button). */}
      <section className="flex flex-col gap-4">
        <h2 className="font-display text-h3">SearchCommandMenu (Story 1.12)</h2>
        <p className="text-text-muted text-body-sm">
          Press{" "}
          <kbd className="bg-surface-2 border-border rounded border px-1.5 py-0.5 font-mono text-body-sm">
            /
          </kbd>{" "}
          anywhere on this page to open the fighter search. Requires a running dev server with
          seeded fighters to see results.
        </p>
        <SearchCommandMenu />
      </section>

      {SWATCHES.map((section) => (
        <section key={section.group} className="flex flex-col gap-4">
          <h2 className="font-display text-h3">{section.group}</h2>
          <div className="flex flex-wrap gap-4">
            {section.items.map((item) => (
              <div key={item.label} className="flex flex-col gap-2">
                <div className={`border-border h-16 w-32 rounded border ${item.cls}`} />
                <span className="text-text-muted text-body-sm font-mono">{item.label}</span>
              </div>
            ))}
          </div>
        </section>
      ))}

      <section className="flex flex-col gap-4">
        <h2 className="font-display text-h3">Type scale</h2>
        <div className="flex flex-col gap-3">
          {TYPE_SCALE.map((t) => (
            <div key={t.cls} className="flex items-baseline gap-4">
              <span className={`${t.family} ${t.cls} tabular-nums`}>The quick brown fox 78%</span>
              <span className="text-text-muted text-body-sm font-mono">{t.label}</span>
            </div>
          ))}
        </div>
      </section>

      {/* Story 1.5 — foundational stat-display components. Default / Hover (live, on
          interaction) / Loading-skeleton shown side-by-side. */}
      <section className="flex flex-col gap-8">
        <h2 className="font-display text-h3">Components (Story 1.5)</h2>
        <p className="text-text-muted text-body-sm">
          Hover the default instances to see hover states (gold border / surface shift).
        </p>

        <div className="flex flex-col gap-3">
          <h3 className="text-text-muted text-body-sm font-mono uppercase tracking-[0.1em]">
            FighterAvatar — image · fallback · skeleton (40/48/56)
          </h3>
          <div className="flex items-end gap-6">
            <FighterAvatar src="/assets/avatar-placeholder.svg" name="Ilia Topuria" size={56} />
            <FighterAvatar name="Max Holloway" size={48} />
            <FighterAvatar name="Jon Jones" size={40} />
            <FighterAvatarSkeleton size={56} />
          </div>
        </div>

        <div className="flex flex-col gap-3">
          <h3 className="text-text-muted text-body-sm font-mono uppercase tracking-[0.1em]">
            StatRow — favored left / right / none · skeleton
          </h3>
          <div className="bg-surface flex max-w-md flex-col rounded p-4">
            <StatRow label="Sig. Strikes" left={100} right={85} favored="left" />
            <StatRow label="Takedowns" left={1} right={4} favored="right" />
            <StatRow label="Control" left="2:10" right="2:10" />
            <StatRowSkeleton />
          </div>
        </div>

        <div className="flex flex-col gap-3">
          <h3 className="text-text-muted text-body-sm font-mono uppercase tracking-[0.1em]">
            StatGrid — real table · skeleton
          </h3>
          <div className="flex max-w-md flex-col gap-4">
            <StatGrid
              caption="Striking comparison: Topuria vs Holloway"
              leftLabel="Topuria"
              rightLabel="Holloway"
              rows={[
                { label: "Sig. Strikes", left: 100, right: 85, favored: "left" },
                { label: "Takedowns", left: 1, right: 4, favored: "right" },
                { label: "Control", left: "2:10", right: "2:10", favored: "none" },
              ]}
            />
            <StatGridSkeleton rows={3} />
          </div>
        </div>

        {/* ── EventCard — Story 2.1 ─────────────────────────────── */}
        <div className="flex flex-col gap-3">
          <h3 className="text-text-muted text-body-sm font-mono uppercase tracking-[0.1em]">
            EventCard — upcoming · this-week · past · skeleton
          </h3>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <EventCard
              name="UFC 309"
              slug="ufc-309"
              league="ufc"
              eventDate={SHOWCASE_UPCOMING}
              location="New York, NY"
              fightCount={12}
              mainEventLine="Jones vs. Aspinall"
            />
            <EventCard
              name="UFC Fight Night"
              slug="ufc-fight-night-250"
              league="ufc"
              eventDate={SHOWCASE_THIS_WEEK}
              location="Las Vegas, NV"
              fightCount={9}
              mainEventLine="Garry vs. Buckley"
            />
            <EventCard
              name="UFC 308"
              slug="ufc-308"
              league="ufc"
              eventDate={SHOWCASE_PAST}
              location="Abu Dhabi"
              fightCount={12}
              mainEventLine="Topuria vs. Holloway"
            />
            <EventCardSkeleton />
          </div>
        </div>

        {/* ── FightCard — Story 2.1 ─────────────────────────────── */}
        <div className="flex flex-col gap-3">
          <h3 className="text-text-muted text-body-sm font-mono uppercase tracking-[0.1em]">
            FightCard — upcoming · this-week · past · skeleton
          </h3>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <FightCard
              fighterA={{ name: "Ilia Topuria", slug: "ilia-topuria" }}
              fighterB={{ name: "Max Holloway", slug: "max-holloway" }}
              league="ufc"
              weightClass="Featherweight"
              status="scheduled"
              eventDate={SHOWCASE_UPCOMING}
            />
            <FightCard
              fighterA={{ name: "Jon Jones", slug: "jon-jones" }}
              fighterB={{ name: "Tom Aspinall", slug: "tom-aspinall" }}
              league="ufc"
              weightClass="Heavyweight"
              status="scheduled"
              eventDate={SHOWCASE_THIS_WEEK}
            />
            <FightCard
              fighterA={{ name: "Conor McGregor", slug: "conor-mcgregor" }}
              fighterB={{ name: "Khabib Nurmagomedov", slug: "khabib-nurmagomedov" }}
              league="ufc"
              weightClass="Lightweight"
              status="completed"
              eventDate={SHOWCASE_PAST}
              result={{ winnerName: "Khabib Nurmagomedov", method: "Submission", endRound: 4 }}
            />
            <FightCardSkeleton />
          </div>
        </div>

        {/* ── PerRoundTimeline / SituationalSplits — Story 3.2 ─────── */}
        <div className="flex flex-col gap-3">
          <h3 className="text-text-muted text-body-sm font-mono uppercase tracking-[0.1em]">
            PerRoundTimeline — default · empty · skeleton
          </h3>
          <div className="flex max-w-sm flex-col gap-6">
            <PerRoundTimeline rounds={SHOWCASE_ROUNDS} fighterName="Jon Jones" />
            <PerRoundTimeline rounds={[]} />
            <PerRoundTimelineSkeleton />
          </div>
        </div>

        <div className="flex flex-col gap-3">
          <h3 className="text-text-muted text-body-sm font-mono uppercase tracking-[0.1em]">
            SituationalSplits — interactive demo · loading state · skeleton
          </h3>
          <div className="flex max-w-sm flex-col gap-6">
            <SituationalSplitsDemo />
            <SituationalSplitsSkeleton />
          </div>
        </div>

        {/* ── ComparisonView — Story 3.3 ─────────────────────────────── */}
        <div className="flex flex-col gap-3">
          <h3 className="text-text-muted text-body-sm font-mono uppercase tracking-[0.1em]">
            ComparisonView — interactive demo · shared-link (read-only) · skeleton
          </h3>
          <div className="flex flex-col gap-12">
            <ComparisonViewDemo />
            <ComparisonView
              fighterA={SHOWCASE_FIGHTER_A}
              fighterB={SHOWCASE_FIGHTER_B}
              comparisonRows={SHOWCASE_COMPARISON_ROWS}
              variant="shared-link"
            />
            <ComparisonViewSkeleton />
          </div>
        </div>

        <div className="flex flex-col gap-3">
          <h3 className="text-text-muted text-body-sm font-mono uppercase tracking-[0.1em]">
            FighterCard — list-row · grid-card · skeletons
          </h3>
          <div className="flex max-w-md flex-col gap-2">
            <FighterCard
              name="Ilia Topuria"
              record="16-0-0"
              keyStat={{ label: "KO/TKO", value: 9 }}
              avatarSrc="/assets/avatar-placeholder.svg"
              variant="list-row"
              href="/styleguide"
            />
            <FighterCardSkeleton variant="list-row" />
          </div>
          <div className="flex flex-wrap gap-4">
            <div className="w-40">
              <FighterCard
                name="Max Holloway"
                record="26-7-0"
                keyStat={{ label: "Sig. Str.", value: "12,964" }}
                variant="grid-card"
                href="/styleguide"
              />
            </div>
            <div className="w-40">
              <FighterCardSkeleton variant="grid-card" />
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
