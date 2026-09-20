# Story 2.4: Build Fight Page (Matchup View)

Status: done

## Story

As a **fan considering a single fight**,
I want **a fight page showing the matchup, fighter records, and career stat comparison**,
so that **I have a focused view of just this fight** (Journey 4: Jake the bettor — Epic 4 prediction surface stubbed here until ML rollout).

## Acceptance Criteria

[Source: epics.md#Story-2.4]

1. **Given** a fight with two fighters and an event exists, **when** I navigate to `/[league]/fight/[event-slug]/[matchup-slug]`, **then** the `FightPageTemplate` renders `FightHero` (matchup hero section) + `StatGrid` (paired career stat comparison) (FR21, UX-DR32 + UX-DR23).
2. **And** the prediction surface inside `FightHero` is a `PredictionBar` placeholder (`variant="large"`) reading "Prediction coming with the ML rollout" — **no fake probabilities**, **no placeholder numbers** (ML gating; Epic 4 fills this in).
3. **And** the page emits `SportsEvent` JSON-LD with nested `Person` entries for each fighter.
4. **And** `generateMetadata` sets `title` = `"[FighterA] vs. [FighterB] — BrawlIQ"` and `description` includes event name + weight class.
5. **And** `alternates.canonical` = `"/${league}/fight/${eventSlug}/${matchupSlug}"`.
6. **And** the page links back to the event page (`/[league]/event/[event-slug]`) and to each fighter's profile (`/[league]/fighter/[slug]`).
7. **And** navigating for an unknown league, unknown event, unknown fighters, or non-existent fight calls `notFound()`.
8. **And** a `loading.tsx` skeleton covers the Suspense fallback.

## Scope Guardrails (read before coding)

**In scope:**
- `app/lib/db/queries/fight.ts` — NEW: `getFightPageData()` with `"use cache"`, `cacheTag`, `cacheLife`
- `app/lib/db/queries/fight.test.ts` — NEW: Vitest unit tests (9 tests)
- `app/components/templates/FightPageTemplate.tsx` — NEW: template + `FightHero` (internal sub-component) + `FightPageTemplateSkeleton`
- `app/components/templates/FightPageTemplate.test.tsx` — NEW: Vitest unit tests + axe a11y (12 tests)
- `app/[league]/fight/[eventSlug]/[matchupSlug]/page.tsx` — NEW: async RSC, `generateMetadata`, JSON-LD, `notFound()`
- `app/[league]/fight/[eventSlug]/[matchupSlug]/loading.tsx` — NEW: skeleton

**Out of scope:**
- No per-round breakdown of the specific fight (post-MVP; Epic 4 wires fight analysis)
- No ML prediction data — `PredictionBar` placeholder only; Epic 4 fills this in
- No new npm dependencies
- No new DB migrations (all tables exist)
- Do NOT add `href` to `FightCard` — the nested anchor violation is unchanged
- Do NOT touch `EventPageTemplate` or any Story 2.3 files
- Search expansion (Story 2.5), sitemap extension (Story 2.6)

## Tasks / Subtasks

- [ ] **Task 1: Read required docs before writing any code** (all ACs)
  - [ ] 1.1: Read `node_modules/next/dist/docs/01-app/01-getting-started/05-server-and-client-components.md` before writing any component or server code (AGENTS.md requirement).
  - [ ] 1.2: Read `app/[league]/fighter/[slug]/page.tsx` in full — the direct pattern to mirror (`cache()`, `generateMetadata`, JSON-LD Unicode escaping, `notFound()`).
  - [ ] 1.3: Read `app/lib/db/queries/events.ts` in full — the direct template for `fight.ts` query structure (4-query chain pattern, `"use cache"` + `cacheTag` + `cacheLife`, `inArray` batch-fetch).
  - [ ] 1.4: Read `app/components/templates/EventPageTemplate.tsx` in full — the structural template for `FightPageTemplate.tsx` (section layout, internal sub-components, skeleton pattern).
  - [ ] 1.5: Read `app/components/atomic/StatGrid.tsx` — confirm `StatGridProps`: `caption`, `leftLabel`, `rightLabel`, `rows` (each `{ label, left, right, favored }`).
  - [ ] 1.6: Read `app/components/atomic/PredictionBar.tsx` — confirm the `variant="large"` prop and the existing placeholder aria-label.
  - [ ] 1.7: Read `app/components/atomic/FighterAvatar.tsx` — confirm valid `size` values (`40 | 48 | 56`) before using in `FightHero`.
  - [ ] 1.8: Read `app/lib/db/queries/events.test.ts` in full — for the `vi.hoisted` + `makeChain` + `mockSelectQueue` pattern; story 2.4's mock chain needs `groupBy` added (see Dev Notes).

- [ ] **Task 2: Create query module `fight.ts`** (ACs 1, 3, 6, 7)
  - [ ] 2.1: Create `app/lib/db/queries/fight.ts` with the shape below. Read `events.ts` first — the structure is analogous.

    ```ts
    import "server-only";

    import { cacheLife, cacheTag } from "next/cache";
    import { and, eq, inArray, or, sql } from "drizzle-orm";

    import { db } from "@/app/lib/db/client";
    import { events, fighters, fights, leagues, rounds } from "@/app/lib/db/schema";
    import type { Event, Fight, Fighter, League } from "@/app/lib/db/types";

    // ── Exported types ────────────────────────────────────────────────────────────

    export interface FighterRecord {
      wins: number;
      losses: number;
      draws: number;
    }

    export interface CareerStats {
      sigStrikesLanded: number;
      sigStrikesAttempted: number;
      takedownsLanded: number;
      takedownsAttempted: number;
      controlTimeSeconds: number;
      knockdowns: number;
    }

    export interface FightPageFighter {
      fighter: Fighter;
      record: FighterRecord;
      careerStats: CareerStats;
    }

    export interface FightPageData {
      fight: Fight;
      event: Event;
      league: League;
      fighterA: FightPageFighter;
      fighterB: FightPageFighter;
    }

    // ── Query ─────────────────────────────────────────────────────────────────────

    const zeroStats: CareerStats = {
      sigStrikesLanded: 0,
      sigStrikesAttempted: 0,
      takedownsLanded: 0,
      takedownsAttempted: 0,
      controlTimeSeconds: 0,
      knockdowns: 0,
    };

    export async function getFightPageData(
      leagueSlug: string,
      eventSlug: string,
      matchupSlug: string,
    ): Promise<FightPageData | null> {
      "use cache";
      cacheTag("events", `fight:${eventSlug}:${matchupSlug}`);
      cacheLife("days");

      // 0. Parse matchupSlug → fighterASlug + fighterBSlug
      // Separator is "-vs-"; indexOf finds the first occurrence so fighter slugs
      // that contain "vs" (e.g. "vincent-something") parse correctly.
      const vsIdx = matchupSlug.indexOf("-vs-");
      if (vsIdx === -1) return null;
      const slugA = matchupSlug.slice(0, vsIdx);
      const slugB = matchupSlug.slice(vsIdx + 4);
      if (!slugA || !slugB) return null;

      // 1. Resolve league
      const [leagueRow] = await db
        .select()
        .from(leagues)
        .where(eq(leagues.slug, leagueSlug))
        .limit(1);
      if (!leagueRow) return null;

      // 2. Resolve event (leagueId + slug)
      const [eventRow] = await db
        .select()
        .from(events)
        .where(and(eq(events.leagueId, leagueRow.id), eq(events.slug, eventSlug)))
        .limit(1);
      if (!eventRow) return null;

      // 3. Batch-resolve both fighters by slug (one query via inArray)
      const fighterRows = await db
        .select()
        .from(fighters)
        .where(
          and(
            eq(fighters.leagueId, leagueRow.id),
            inArray(fighters.slug, [slugA, slugB]),
          ),
        );
      const fighterARow = fighterRows.find((f) => f.slug === slugA);
      const fighterBRow = fighterRows.find((f) => f.slug === slugB);
      if (!fighterARow || !fighterBRow) return null;

      // 4. Resolve fight (canonical A/B order: slugA = fighter_a_id in DB)
      const [fightRow] = await db
        .select()
        .from(fights)
        .where(
          and(
            eq(fights.eventId, eventRow.id),
            eq(fights.fighterAId, fighterARow.id),
            eq(fights.fighterBId, fighterBRow.id),
          ),
        )
        .limit(1);
      if (!fightRow) return null;

      // 5. Career stats for BOTH fighters in one query (GROUP BY fighter_id)
      const statsRows = await db
        .select({
          fighterId: rounds.fighterId,
          sigStrikesLanded: sql<number>`COALESCE(SUM(${rounds.sigStrikesLanded}), 0)::int`,
          sigStrikesAttempted: sql<number>`COALESCE(SUM(${rounds.sigStrikesAttempted}), 0)::int`,
          takedownsLanded: sql<number>`COALESCE(SUM(${rounds.takedownsLanded}), 0)::int`,
          takedownsAttempted: sql<number>`COALESCE(SUM(${rounds.takedownsAttempted}), 0)::int`,
          controlTimeSeconds: sql<number>`COALESCE(SUM(${rounds.controlTimeSeconds}), 0)::int`,
          knockdowns: sql<number>`COALESCE(SUM(${rounds.knockdowns}), 0)::int`,
        })
        .from(rounds)
        .where(inArray(rounds.fighterId, [fighterARow.id, fighterBRow.id]))
        .groupBy(rounds.fighterId);

      const statsMap = new Map(
        statsRows.map(({ fighterId, ...stats }) => [fighterId, stats as CareerStats]),
      );

      // 6. Records for BOTH fighters — one query covering all their completed fights
      const completedFightRows = await db
        .select({
          fighterAId: fights.fighterAId,
          fighterBId: fights.fighterBId,
          winnerId: fights.winnerId,
          method: fights.method,
        })
        .from(fights)
        .where(
          and(
            or(
              inArray(fights.fighterAId, [fighterARow.id, fighterBRow.id]),
              inArray(fights.fighterBId, [fighterARow.id, fighterBRow.id]),
            ),
            eq(fights.status, "completed"),
          ),
        );

      function computeRecord(fid: string): FighterRecord {
        const relevant = completedFightRows.filter(
          (f) => f.fighterAId === fid || f.fighterBId === fid,
        );
        return {
          wins: relevant.filter((f) => f.winnerId === fid).length,
          losses: relevant.filter((f) => f.winnerId !== null && f.winnerId !== fid).length,
          draws: relevant.filter(
            (f) => f.winnerId === null && (f.method?.toLowerCase().includes("draw") ?? false),
          ).length,
        };
      }

      return {
        fight: fightRow,
        event: eventRow,
        league: leagueRow,
        fighterA: {
          fighter: fighterARow,
          record: computeRecord(fighterARow.id),
          careerStats: statsMap.get(fighterARow.id) ?? zeroStats,
        },
        fighterB: {
          fighter: fighterBRow,
          record: computeRecord(fighterBRow.id),
          careerStats: statsMap.get(fighterBRow.id) ?? zeroStats,
        },
      };
    }
    ```

  - [ ] 2.2: Verify `inArray` and `or` are importable from `drizzle-orm` by checking `node_modules/drizzle-orm/index.d.ts` before writing the import. Both have been used in previous stories (`events.ts` uses `inArray`; `events-directory.ts` uses `or`).

- [ ] **Task 3: Write query unit tests** (ACs 1, 7)
  - [ ] 3.1: Create `app/lib/db/queries/fight.test.ts`. The mock queue has **6 pops per successful call** (league → event → fighters batch → fight → career stats → completed fights). The mock chain must add `groupBy` to handle query 5.

    ```ts
    import { beforeEach, describe, expect, it, vi } from "vitest";

    const { mockSelectQueue } = vi.hoisted(() => ({
      mockSelectQueue: [] as unknown[][],
    }));

    vi.mock("server-only", () => ({}));
    vi.mock("next/cache", () => ({
      cacheTag: vi.fn(),
      cacheLife: vi.fn(),
    }));

    function makeChain(data: unknown[]) {
      const p = Promise.resolve(data);
      const chain: Record<string, unknown> = {
        from: vi.fn(() => chain),
        where: vi.fn(() => chain),
        limit: vi.fn(() => chain),
        orderBy: vi.fn(() => chain),
        groupBy: vi.fn(() => chain),   // ← required for career stats query
        then: (res: Parameters<typeof p.then>[0], rej: Parameters<typeof p.then>[1]) =>
          p.then(res, rej),
        catch: p.catch.bind(p),
        finally: p.finally.bind(p),
      };
      return chain;
    }

    vi.mock("@/app/lib/db/client", () => ({
      db: { select: vi.fn(() => makeChain(mockSelectQueue.shift() ?? [])) },
    }));

    import { cacheLife, cacheTag } from "next/cache";
    import { getFightPageData } from "./fight";
    ```

    Queue order per successful call:
    1. League lookup → `[leagueRow]`
    2. Event lookup → `[eventRow]`
    3. Fighters batch → `[fighterARow, fighterBRow]` (both slugs)
    4. Fight lookup → `[fightRow]`
    5. Career stats → `[statsA, statsB]` (grouped)
    6. Completed fights → `[...completedFightRows]`

    **Tests to cover (9 total):**

    1. **Invalid matchupSlug (no "-vs-")**: call `getFightPageData("ufc", "ufc-300", "no-separator")` with empty queue → expect `null` (parsed early, no DB calls)
    2. **League not found**: push `[[]]` → expect `null`
    3. **Event not found**: push `[[LEAGUE], []]` → expect `null`
    4. **FighterA not found** (slugA absent from batch result): push `[[LEAGUE], [EVENT], [FIGHTER_B]]` (only B) → expect `null`
    5. **FighterB not found** (slugB absent from batch result): push `[[LEAGUE], [EVENT], [FIGHTER_A]]` (only A) → expect `null`
    6. **Fight not found** (no row matching the event + fighter IDs): push `[[LEAGUE], [EVENT], [FIGHTER_A, FIGHTER_B], []]` → expect `null`
    7. **Happy path**: push full 6-entry queue → expect `FightPageData` with correct `fighterA.record.wins`, `fighterB.careerStats.sigStrikesLanded`, fight/event/league fields
    8. **cacheTag called** with `("events", "fight:ufc-300:alex-pereira-vs-jiri-prochazka")`
    9. **cacheLife called** with `"days"`

    Fixture data for tests 7–9:
    ```ts
    const LEAGUE = { id: "l1", slug: "ufc", name: "UFC", createdAt: new Date(), updatedAt: new Date() };
    const EVENT = { id: "e1", leagueId: "l1", slug: "ufc-300", name: "UFC 300", eventDate: new Date("2025-04-12T23:00:00Z"), location: "Las Vegas, NV", dataSource: "ufcstats", createdAt: new Date(), updatedAt: new Date() };
    const FIGHTER_A = { id: "fa", leagueId: "l1", slug: "alex-pereira", fullName: "Alex Pereira", nickname: null, isActive: true, dataSource: "ufcstats", createdAt: new Date(), updatedAt: new Date() };
    const FIGHTER_B = { id: "fb", leagueId: "l1", slug: "jiri-prochazka", fullName: "Jiri Prochazka", nickname: null, isActive: true, dataSource: "ufcstats", createdAt: new Date(), updatedAt: new Date() };
    const FIGHT = { id: "fi1", leagueId: "l1", eventId: "e1", fighterAId: "fa", fighterBId: "fb", weightClass: "Light Heavyweight", scheduledRounds: 5, boutOrder: 10, status: "completed" as const, winnerId: "fa", method: "KO", endRound: 4, dataSource: "ufcstats", createdAt: new Date(), updatedAt: new Date() };
    const STATS_A = { fighterId: "fa", sigStrikesLanded: 300, sigStrikesAttempted: 500, takedownsLanded: 5, takedownsAttempted: 10, controlTimeSeconds: 120, knockdowns: 8 };
    const STATS_B = { fighterId: "fb", sigStrikesLanded: 200, sigStrikesAttempted: 400, takedownsLanded: 3, takedownsAttempted: 8, controlTimeSeconds: 60, knockdowns: 3 };
    // Completed fights for record: FA won 2 fights as winner, lost 1
    const COMPLETED = [
      { fighterAId: "fa", fighterBId: "fb", winnerId: "fa", method: "KO" },
      { fighterAId: "fc", fighterBId: "fa", winnerId: "fa", method: "Decision" },
      { fighterAId: "fa", fighterBId: "fd", winnerId: "fd", method: "Sub" },
    ];
    // Queue for happy path: [LEAGUE], [EVENT], [FIGHTER_A, FIGHTER_B], [FIGHT], [STATS_A, STATS_B], COMPLETED
    ```

  - [ ] 3.2: Run `npm test` after creation and confirm all existing + new tests pass.

- [ ] **Task 4: Create `FightPageTemplate`** (ACs 1, 2, 6)
  - [ ] 4.1: Read `app/components/templates/EventPageTemplate.tsx` and `app/components/atomic/StatGrid.tsx` and `app/components/atomic/FighterAvatar.tsx` and `app/components/atomic/PredictionBar.tsx` before writing.
  - [ ] 4.2: Create `app/components/templates/FightPageTemplate.tsx`:

    ```tsx
    import Link from "next/link";

    import { FighterAvatar, FighterAvatarSkeleton } from "@/app/components/atomic/FighterAvatar";
    import { PredictionBar, PredictionBarSkeleton } from "@/app/components/atomic/PredictionBar";
    import { StatGrid, StatGridSkeleton } from "@/app/components/atomic/StatGrid";
    import type { StatGridFavored } from "@/app/components/atomic/StatGrid";
    import { cn } from "@/app/lib/utils/cn";
    import type { FightPageData, FighterRecord, CareerStats } from "@/app/lib/db/queries/fight";

    // ── Helpers ───────────────────────────────────────────────────────────────────

    function recordStr(r: FighterRecord): string {
      return `${r.wins}-${r.losses}-${r.draws}`;
    }

    function favoredSide(left: number, right: number): StatGridFavored {
      if (left > right) return "left";
      if (right > left) return "right";
      return "none";
    }

    function perFight(stats: CareerStats, count: number, key: keyof CareerStats): number {
      return count > 0 ? (stats[key] as number) / count : 0;
    }

    function perFightStr(n: number): string {
      return n === 0 ? "—" : n.toFixed(1);
    }

    // ── FightHero (internal) ──────────────────────────────────────────────────────

    function FightHero({ data }: { data: FightPageData }) {
      const { fight, event, league, fighterA, fighterB } = data;
      const eventHref = `/${league.slug}/event/${event.slug}`;

      let resultLine: string | null = null;
      if (fight.status === "completed") {
        if (!fight.winnerId) {
          resultLine = "Draw";
        } else {
          const winnerName =
            fight.winnerId === fight.fighterAId
              ? fighterA.fighter.fullName
              : fighterB.fighter.fullName;
          const parts = [winnerName];
          if (fight.method) parts.push(fight.method);
          if (fight.endRound) parts.push(`R${fight.endRound}`);
          resultLine = parts.join(" · ");
        }
      }

      return (
        <section aria-label="Fight matchup" className="bg-surface flex flex-col gap-4 rounded p-6">
          {/* Event back-link */}
          <Link
            href={eventHref}
            className="text-text-muted hover:text-brand-gold text-body-sm transition-colors self-start"
          >
            ← {event.name}
          </Link>

          {/* H1 — visually describes the fight */}
          <h1 className="sr-only">
            {fighterA.fighter.fullName} vs. {fighterB.fighter.fullName}
          </h1>

          {/* Matchup row */}
          <div className="flex items-center gap-4">
            {/* Fighter A */}
            <div className="flex min-w-0 flex-1 flex-col items-center gap-2 text-center">
              <FighterAvatar name={fighterA.fighter.fullName} size={56} />
              <Link
                href={`/${league.slug}/fighter/${fighterA.fighter.slug}`}
                className="text-text hover:text-brand-gold font-display text-h3 transition-colors leading-tight"
              >
                {fighterA.fighter.fullName}
              </Link>
              <p className="text-text-muted text-stat tabular-nums">
                {recordStr(fighterA.record)}
              </p>
            </div>

            {/* VS separator */}
            <span className="text-text-muted font-mono text-[11px] shrink-0 uppercase tracking-[0.1em]">
              vs
            </span>

            {/* Fighter B */}
            <div className="flex min-w-0 flex-1 flex-col items-center gap-2 text-center">
              <FighterAvatar name={fighterB.fighter.fullName} size={56} />
              <Link
                href={`/${league.slug}/fighter/${fighterB.fighter.slug}`}
                className="text-text hover:text-brand-gold font-display text-h3 transition-colors leading-tight"
              >
                {fighterB.fighter.fullName}
              </Link>
              <p className="text-text-muted text-stat tabular-nums">
                {recordStr(fighterB.record)}
              </p>
            </div>
          </div>

          {/* Weight class + scheduled rounds */}
          <p className="text-text-muted font-mono text-[11px] tracking-[0.1em] text-center uppercase">
            {fight.weightClass} · {fight.scheduledRounds} rounds
          </p>

          {/* Prediction placeholder — Epic 4 fills this */}
          <PredictionBar variant="large" />

          {/* Result (if completed) */}
          {resultLine && (
            <p className="text-text-muted text-body-sm text-center">{resultLine}</p>
          )}
        </section>
      );
    }

    // ── Main template ─────────────────────────────────────────────────────────────

    export interface FightPageTemplateProps {
      data: FightPageData;
      className?: string;
    }

    export function FightPageTemplate({ data, className }: FightPageTemplateProps) {
      const { fighterA, fighterB } = data;

      const countA = fighterA.record.wins + fighterA.record.losses + fighterA.record.draws;
      const countB = fighterB.record.wins + fighterB.record.losses + fighterB.record.draws;

      const sigA = perFight(fighterA.careerStats, countA, "sigStrikesLanded");
      const sigB = perFight(fighterB.careerStats, countB, "sigStrikesLanded");
      const tdA = perFight(fighterA.careerStats, countA, "takedownsLanded");
      const tdB = perFight(fighterB.careerStats, countB, "takedownsLanded");
      const ctrlA = perFight(fighterA.careerStats, countA, "controlTimeSeconds");
      const ctrlB = perFight(fighterB.careerStats, countB, "controlTimeSeconds");
      const kdA = perFight(fighterA.careerStats, countA, "knockdowns");
      const kdB = perFight(fighterB.careerStats, countB, "knockdowns");

      return (
        <article className={cn("flex flex-col gap-8", className)}>
          <FightHero data={data} />

          <section aria-label="Career comparison">
            <h2 className="font-display text-h3 text-text mb-3">Career Comparison</h2>
            <StatGrid
              caption={`Career stat comparison: ${fighterA.fighter.fullName} vs. ${fighterB.fighter.fullName}`}
              leftLabel={fighterA.fighter.fullName}
              rightLabel={fighterB.fighter.fullName}
              rows={[
                {
                  label: "Record (W-L-D)",
                  left: recordStr(fighterA.record),
                  right: recordStr(fighterB.record),
                  favored: favoredSide(fighterA.record.wins, fighterB.record.wins),
                },
                {
                  label: "Sig. Strikes/Fight",
                  left: perFightStr(sigA),
                  right: perFightStr(sigB),
                  favored: favoredSide(sigA, sigB),
                },
                {
                  label: "Takedowns/Fight",
                  left: perFightStr(tdA),
                  right: perFightStr(tdB),
                  favored: favoredSide(tdA, tdB),
                },
                {
                  label: "Control (s)/Fight",
                  left: perFightStr(ctrlA),
                  right: perFightStr(ctrlB),
                  favored: favoredSide(ctrlA, ctrlB),
                },
                {
                  label: "Knockdowns/Fight",
                  left: perFightStr(kdA),
                  right: perFightStr(kdB),
                  favored: favoredSide(kdA, kdB),
                },
              ]}
            />
          </section>
        </article>
      );
    }

    // ── Loading skeleton ──────────────────────────────────────────────────────────

    export function FightPageTemplateSkeleton() {
      return (
        <article aria-hidden="true" className="flex flex-col gap-8">
          {/* Hero skeleton */}
          <section className="bg-surface flex flex-col gap-4 rounded p-6">
            <span className="bg-surface-2 h-3 w-24 animate-pulse rounded self-start" />
            <div className="flex items-center gap-4">
              <div className="flex flex-1 flex-col items-center gap-2">
                <FighterAvatarSkeleton size={56} />
                <span className="bg-surface-2 h-5 w-28 animate-pulse rounded" />
                <span className="bg-surface-2 h-3 w-16 animate-pulse rounded" />
              </div>
              <span className="bg-surface-2 h-3 w-4 animate-pulse rounded" />
              <div className="flex flex-1 flex-col items-center gap-2">
                <FighterAvatarSkeleton size={56} />
                <span className="bg-surface-2 h-5 w-28 animate-pulse rounded" />
                <span className="bg-surface-2 h-3 w-16 animate-pulse rounded" />
              </div>
            </div>
            <span className="bg-surface-2 h-3 w-40 animate-pulse rounded self-center" />
            <PredictionBarSkeleton variant="large" />
          </section>
          {/* Stats skeleton */}
          <section className="flex flex-col gap-3">
            <span className="bg-surface-2 h-6 w-44 animate-pulse rounded" />
            <StatGridSkeleton rows={5} />
          </section>
        </article>
      );
    }
    ```

- [ ] **Task 5: Write template tests** (ACs 1, 2, 6)
  - [ ] 5.1: Create `app/components/templates/FightPageTemplate.test.tsx`. No DB mock needed — `FightPageTemplate` is a pure Server Component receiving `data` as a prop.

    Fixtures (reuse from fight.test.ts):
    ```tsx
    import type { FightPageData } from "@/app/lib/db/queries/fight";

    const LEAGUE = { id: "l1", slug: "ufc", name: "UFC", createdAt: new Date(), updatedAt: new Date() };
    const EVENT = { id: "e1", leagueId: "l1", slug: "ufc-300", name: "UFC 300", eventDate: new Date("2025-04-12T23:00:00Z"), location: "Las Vegas, NV", dataSource: "ufcstats", createdAt: new Date(), updatedAt: new Date() };
    const FIGHTER_A = { id: "fa", leagueId: "l1", slug: "alex-pereira", fullName: "Alex Pereira", nickname: null, isActive: true, dataSource: "ufcstats", createdAt: new Date(), updatedAt: new Date() };
    const FIGHTER_B = { id: "fb", leagueId: "l1", slug: "jiri-prochazka", fullName: "Jiri Prochazka", nickname: null, isActive: true, dataSource: "ufcstats", createdAt: new Date(), updatedAt: new Date() };
    const FIGHT_SCHEDULED = { id: "fi1", leagueId: "l1", eventId: "e1", fighterAId: "fa", fighterBId: "fb", weightClass: "Light Heavyweight", scheduledRounds: 5, boutOrder: 10, status: "scheduled" as const, winnerId: null, method: null, endRound: null, dataSource: "ufcstats", createdAt: new Date(), updatedAt: new Date() };
    const FIGHT_COMPLETED = { ...FIGHT_SCHEDULED, status: "completed" as const, winnerId: "fa", method: "KO", endRound: 4 };
    const ZERO_STATS = { sigStrikesLanded: 0, sigStrikesAttempted: 0, takedownsLanded: 0, takedownsAttempted: 0, controlTimeSeconds: 0, knockdowns: 0 };
    const RECORD_A = { wins: 12, losses: 2, draws: 0 };
    const RECORD_B = { wins: 28, losses: 9, draws: 1 };

    const DATA_SCHEDULED: FightPageData = {
      fight: FIGHT_SCHEDULED,
      event: EVENT,
      league: LEAGUE,
      fighterA: { fighter: FIGHTER_A, record: RECORD_A, careerStats: { ...ZERO_STATS, sigStrikesLanded: 300, knockdowns: 8 } },
      fighterB: { fighter: FIGHTER_B, record: RECORD_B, careerStats: ZERO_STATS },
    };
    const DATA_COMPLETED: FightPageData = { ...DATA_SCHEDULED, fight: FIGHT_COMPLETED };
    ```

    Tests (12):
    1. Renders `h1` containing "Alex Pereira vs. Jiri Prochazka" (may be `sr-only`, use `getByRole("heading", { level: 1 })`)
    2. Renders back-link to event page: `getByRole("link", { name: /← UFC 300/ })` with `href="/ufc/event/ufc-300"`
    3. Renders link to fighter A profile: `getByRole("link", { name: "Alex Pereira" })` (inside FightHero) with `href="/ufc/fighter/alex-pereira"`
    4. Renders link to fighter B profile: `getByRole("link", { name: "Jiri Prochazka" })` with `href="/ufc/fighter/jiri-prochazka"`
    5. Renders records: `getByText("12-2-0")`, `getByText("28-9-1")`
    6. Renders weight class text: `getByText(/Light Heavyweight/i)`
    7. Renders prediction bar placeholder (aria-label: "Prediction coming with the ML rollout")
    8. Shows fight result when status is "completed": `getByText(/Alex Pereira · KO · R4/)` or similar
    9. Does NOT render result line when status is "scheduled" (no result text)
    10. Renders "Career Comparison" heading: `getByRole("heading", { name: "Career Comparison" })`
    11. axe a11y: `expect(await axe(container)).toHaveNoViolations()` — scheduled fight
    12. `FightPageTemplateSkeleton` renders with `aria-hidden="true"` on the article root

  - [ ] 5.2: Run `npm test` after creation and confirm all tests pass.

- [ ] **Task 6: Create page route** (ACs 3–7)
  - [ ] 6.1: Create `app/[league]/fight/[eventSlug]/[matchupSlug]/page.tsx`:

    ```tsx
    import { cache } from "react";
    import { notFound } from "next/navigation";
    import type { Metadata } from "next";

    import { getFightPageData } from "@/app/lib/db/queries/fight";
    import { FightPageTemplate } from "@/app/components/templates/FightPageTemplate";

    type Params = Promise<{ league: string; eventSlug: string; matchupSlug: string }>;

    // React cache() deduplicates the DB call within a single request —
    // generateMetadata and the page default export share one query hit.
    const getCachedFightPageData = cache(getFightPageData);

    // ── Metadata ──────────────────────────────────────────────────────────────────

    export async function generateMetadata({
      params,
    }: {
      params: Params;
    }): Promise<Metadata> {
      const { league, eventSlug, matchupSlug } = await params;
      const data = await getCachedFightPageData(league, eventSlug, matchupSlug);

      if (!data) {
        return { title: "Fight Not Found — BrawlIQ" };
      }

      const { fight, event, fighterA, fighterB } = data;
      const matchupLine = `${fighterA.fighter.fullName} vs. ${fighterB.fighter.fullName}`;
      const title = `${matchupLine} — BrawlIQ`;
      const description = `${matchupLine} at ${event.name} — ${fight.weightClass} on BrawlIQ.`;

      return {
        title,
        description,
        alternates: { canonical: `/${league}/fight/${eventSlug}/${matchupSlug}` },
        openGraph: { title, description, type: "website" },
        twitter: { card: "summary", title, description },
      };
    }

    // ── Page ──────────────────────────────────────────────────────────────────────

    export default async function FightPage({ params }: { params: Params }) {
      const { league, eventSlug, matchupSlug } = await params;
      const data = await getCachedFightPageData(league, eventSlug, matchupSlug);

      if (!data) {
        notFound();
      }

      const { fight, event, league: leagueRow, fighterA, fighterB } = data;

      const jsonLd = {
        "@context": "https://schema.org",
        "@type": "SportsEvent",
        name: `${fighterA.fighter.fullName} vs. ${fighterB.fighter.fullName}`,
        ...(event.eventDate ? { startDate: event.eventDate.toISOString() } : {}),
        location: {
          "@type": "Place",
          name: event.location ?? "TBD",
        },
        url: `${process.env.NEXT_PUBLIC_SITE_URL ?? ""}/${league}/fight/${eventSlug}/${matchupSlug}`,
        sport: "Mixed Martial Arts",
        competitor: [
          {
            "@type": "Person",
            name: fighterA.fighter.fullName,
            url: `${process.env.NEXT_PUBLIC_SITE_URL ?? ""}/${league}/fighter/${fighterA.fighter.slug}`,
          },
          {
            "@type": "Person",
            name: fighterB.fighter.fullName,
            url: `${process.env.NEXT_PUBLIC_SITE_URL ?? ""}/${league}/fighter/${fighterB.fighter.slug}`,
          },
        ],
      };

      return (
        <>
          <script
            type="application/ld+json"
            dangerouslySetInnerHTML={{
              __html: JSON.stringify(jsonLd)
                .replace(/</g, "\\u003c")
                .replace(/>/g, "\\u003e")
                .replace(/&/g, "\\u0026"),
            }}
          />
          <main className="bg-bg mx-auto max-w-2xl px-4 py-8">
            <FightPageTemplate data={data} />
          </main>
        </>
      );
    }
    ```

- [ ] **Task 7: Create loading skeleton** (AC 8)
  - [ ] 7.1: Create `app/[league]/fight/[eventSlug]/[matchupSlug]/loading.tsx`:

    ```tsx
    import { FightPageTemplateSkeleton } from "@/app/components/templates/FightPageTemplate";

    export default function FightPageLoading() {
      return (
        <main className="bg-bg mx-auto max-w-2xl px-4 py-8">
          <FightPageTemplateSkeleton />
        </main>
      );
    }
    ```

- [ ] **Task 8: Validate and gate** (all ACs)
  - [ ] 8.1: Run `npm test` — all 257 existing tests + new tests must pass. Report exact count.
  - [ ] 8.2: Run `npm run lint` — zero errors.
  - [ ] 8.3: Run `npm run typecheck` — zero errors.
  - [ ] 8.4: Run `npm run build` — verify no build errors; expect `◐ /[league]/fight/[eventSlug]/[matchupSlug]` (Partial Prerender, same as event page).

## Dev Notes

### Pattern: Mirror Fighter Page (Story 1.10)

Story 2.4's route and query mirror the fighter page exactly. Read before writing:
- `app/[league]/fighter/[slug]/page.tsx` — `cache()` dedup, `generateMetadata`, JSON-LD with Unicode escaping, `notFound()`
- `app/lib/db/queries/fighters.ts` — `"use cache"` inside function, `cacheTag`, `cacheLife("days")`, Drizzle query chain
- `app/components/templates/FighterPageTemplate.tsx` — `<article>` wrapper, `cn`, internal sub-components pattern

### Route Structure and URL Params

The fight URL from Story 2.3's EventPageTemplate is:
```
/[league]/fight/[event-slug]/[fighterA.slug]-vs-[fighterB.slug]
```

Next.js folder structure:
```
app/[league]/fight/[eventSlug]/[matchupSlug]/page.tsx
```

TypeScript params (folder names become camelCase param keys — NOT hyphenated):
```ts
type Params = Promise<{ league: string; eventSlug: string; matchupSlug: string }>;
```

Example URL: `/ufc/fight/ufc-300/alex-pereira-vs-jiri-prochazka`
- `league` = `"ufc"`
- `eventSlug` = `"ufc-300"`
- `matchupSlug` = `"alex-pereira-vs-jiri-prochazka"`

### Parsing matchupSlug

Use `indexOf("-vs-")` rather than `.split("-vs-")` to handle fighter slugs that contain "vs" as a word part (edge case, but safe):

```ts
const vsIdx = matchupSlug.indexOf("-vs-");
if (vsIdx === -1) return null;
const slugA = matchupSlug.slice(0, vsIdx);    // "alex-pereira"
const slugB = matchupSlug.slice(vsIdx + 4);   // "jiri-prochazka"
```

The "-vs-" separator is 4 characters (hyphen + "vs" + hyphen).

### Canonical Fighter Order (Critical)

The fight URL is always built from Story 2.3 as `${ef.fighterA.slug}-vs-${ef.fighterB.slug}`, where `ef.fighterA` is the DB `fighter_a_id` row. So:
- URL `slugA` = DB `fighter_a_id`'s slug → resolved to `fighterARow`
- URL `slugB` = DB `fighter_b_id`'s slug → resolved to `fighterBRow`

The fight row is queried with `fighterAId = fighterARow.id AND fighterBId = fighterBRow.id`. A reversed URL (fighters swapped) returns no fight row → `notFound()`. This is acceptable for MVP — all organic links from our event pages are canonical. Document as a deferred improvement in `deferred-work.md`.

### Query: 6 DB Calls Per Cache Miss

Queue order in fight.test.ts:
1. League → `[leagueRow]`
2. Event → `[eventRow]`
3. Fighters batch (inArray by slug) → `[fighterARow, fighterBRow]`
4. Fight (by eventId + A/B ids) → `[fightRow]`
5. Career stats (GROUP BY fighterId) → `[statsA, statsB]`
6. Completed fights (for both fighters) → `[...completedFights]`

Steps 5 and 6 together replace 4 separate queries (2 record queries + 2 stats queries). The `groupBy` call in step 5 requires adding `groupBy: vi.fn(() => chain)` to `makeChain` in the test file — see existing pattern from `events.test.ts` and extend it.

### `FightHero` as Internal Sub-Component

`FightHero` is defined inside `FightPageTemplate.tsx` as a non-exported internal function — same pattern as `Hero`, `CareerStatsSection`, and `RecentFightsSection` inside `FighterPageTemplate.tsx`. This avoids over-engineering for a component only used in one place. If Epic 4 needs it separately, extract then.

The `<h1>` in `FightHero` is `className="sr-only"` — the two fighter name `<Link>` elements are visually prominent, so duplicating them into an h1 would be redundant on screen but required for screen reader heading navigation. Check axe passes with this approach.

### StatGrid Column Labels

`StatGrid` renders `leftLabel` and `rightLabel` as column headers. Fighter full names can be long. The table has three columns (Metric | FighterA | FighterB); on narrow viewports, long names will wrap. This is acceptable for MVP — the table has `overflow-x: auto` on its container in the page's `max-w-2xl` layout.

### `FighterAvatar` Size Constraint

`FighterAvatar` accepts `size: 40 | 48 | 56` only. Do not pass `64` — it would be a TypeScript error. Use `size={56}` in `FightHero` (same as `FighterPageTemplate.Hero`).

### `PredictionBar` in the Fight Page

The fight page uses `PredictionBar variant="large"` (3px tall instead of 1.5px). The `PredictionBar` already renders with `aria-label="Prediction coming with the ML rollout"` — **do not add text content** ("Prediction launches with the ML rollout" text from the epic). The aria-label IS the accessibility label. The visual bar renders muted to signal it's a placeholder. This satisfies AC2 precisely.

### React `cache()` Deduplication

Same pattern as fighter page and event page — `cache(getFightPageData)` deduplicates within one request so both `generateMetadata` and the page body make only one DB call:

```ts
const getCachedFightPageData = cache(getFightPageData);
```

### JSON-LD Schema

`SportsEvent` with nested `Person` entries (per AC3):
```ts
{
  "@type": "SportsEvent",
  competitor: [
    { "@type": "Person", name: fighterA.fighter.fullName, url: "..." },
    { "@type": "Person", name: fighterB.fighter.fullName, url: "..." },
  ],
}
```

Use same Unicode escaping as fighter page and event page:
```ts
JSON.stringify(jsonLd)
  .replace(/</g, "\\u003c")
  .replace(/>/g, "\\u003e")
  .replace(/&/g, "\\u0026")
```

The `dangerouslySetInnerHTML` security hook will fire on this line — it's a known false positive for the JSON-LD pattern (same as event page story 2.3). Note it in the Debug Log and continue.

### `cacheTag` Strategy

```ts
cacheTag("events", `fight:${eventSlug}:${matchupSlug}`);
cacheLife("days");
```

- `"events"` — coarse tag; already wired in Story 1.9 ingest worker. When ingest updates fight results, it calls `revalidateTag("events")`, invalidating all fight pages.
- `"fight:${eventSlug}:${matchupSlug}"` — fine tag; reserved for admin purge in Story 6.3.
- `cacheLife("days")` — fight data is stable once posted; ingest revalidation fires on updates.

### `CareerStats` Type: Avoid Duplicate Declaration

`fighters.ts` already exports a `CareerStats` interface with the same shape. **Do NOT re-import from fighters.ts** — the fight query module is standalone. Declare `CareerStats` locally in `fight.ts` (same shape). This avoids coupling two query modules through a shared type that isn't in a shared types file.

### DB Schema Reference

```ts
// fights: { id, leagueId, eventId, fighterAId, fighterBId, weightClass (notNull),
//           scheduledRounds (notNull), boutOrder (nullable), status enum ('scheduled'|'completed'|'cancelled'),
//           winnerId (nullable FK → fighters.id), method (nullable), endRound (nullable),
//           dataSource, createdAt, updatedAt }
// fighters: { id, leagueId, slug, fullName, nickname (nullable), isActive, dataSource, createdAt, updatedAt }
// events: { id, leagueId, slug, name, eventDate (nullable), location (nullable), dataSource, createdAt, updatedAt }
// rounds: { id, leagueId, fightId, fighterId, roundNumber, knockdowns, sigStrikesLanded,
//           sigStrikesAttempted, takedownsLanded, takedownsAttempted, controlTimeSeconds, createdAt, updatedAt }
// NOTE: rounds.leagueId can diverge from fights.leagueId (known deferred issue in deferred-work.md) —
//       scope rounds queries by fighterId ONLY, not by leagueId, to avoid incorrect results.
```

### Testing Pattern

- Framework: `vitest` + `@testing-library/react` + `vitest-axe`
- Query tests: `vi.hoisted` + `makeChain` (with `groupBy` added) + `mockSelectQueue`
- Template tests: pure Server Components — pass `FightPageData` directly, no mocking needed
- axe: `import { axe } from "vitest-axe"` and `expect(await axe(container)).toHaveNoViolations()`

For `getByRole("link", { name: "Alex Pereira" })` — in `FightHero`, the fighter name is the link text. The `FighterAvatar` renders as a `<span role="img" aria-label="Alex Pereira">` which may affect the computed accessible name of the adjacent `<Link>`. Test using `getByRole("link", { name: "Alex Pereira" })` first; if that fails because FighterAvatar's aria-label bleeds into the link's accessible name, use `getByRole("link", { name: /Alex Pereira/ })` (regex) instead.

### File Structure

```
app/
  [league]/
    fight/
      [eventSlug]/
        [matchupSlug]/
          page.tsx               ← NEW (this story)
          loading.tsx            ← NEW (this story)
  components/
    templates/
      FightPageTemplate.tsx      ← NEW (includes FightHero as internal sub-component)
      FightPageTemplate.test.tsx ← NEW
  lib/
    db/
      queries/
        fight.ts                 ← NEW
        fight.test.ts            ← NEW
```

### Previous Story Learnings

From Story 2.3 (event page — immediate predecessor):
- `"use cache"` goes as the **first statement inside** the async function body, not at file top.
- `type Params = Promise<{ ... }>` — always `await params` inside the function body; do NOT destructure in the function signature.
- `boutOrder DESC` in Postgres is `NULLS FIRST` — always explicit `DESC NULLS LAST` when nullable column is involved. Fight query doesn't use boutOrder ordering, but note for awareness.
- `react.cache()` dedup is mandatory when both `generateMetadata` and the page call the same query.
- JSON-LD `dangerouslySetInnerHTML` triggers the security hook (false positive) — note in Debug Log and continue.
- `timeZone: "UTC"` in `Intl.DateTimeFormat` for any date displayed to users.

From Story 2.1 (FightCard):
- `FightCard` has no outer `href` prop — do NOT add one, do NOT wrap it in `<Link>`.
- `PredictionBar variant="large"` produces a 3px tall bar (vs 1.5px inline); use in `FightHero`.

From Story 1.10 (fighter page):
- `generateStaticParams` is intentionally omitted — same reasoning applies (cacheComponents model).
- `max-w-2xl` for focused single-entity pages; `max-w-7xl` for directory/list pages.
- JSON-LD Unicode escaping: `.replace(/</g, "\\u003c")` etc. is the correct pattern.

### Accessibility Requirements

- `<h1>` with `sr-only` class containing "FighterA vs. FighterB" — visual heading comes from the fighter name `<Link>` elements, but semantic `<h1>` is needed for screen reader heading navigation.
- `<section aria-label="Fight matchup">` and `<section aria-label="Career comparison">` — named sections for screen reader navigation.
- `<h2>` for "Career Comparison" heading — creates correct `h1 → h2` hierarchy.
- Fighter name `<Link>` elements are descriptive on their own — no additional `aria-label` needed (they contain the full name as text content).
- axe must pass with both scheduled and completed fight data (verify both in tests).

## Dev Agent Record

### Agent Model Used

claude-sonnet-4-6

### Debug Log

| # | Issue | Resolution |
|---|-------|------------|
| 1 | `getByText("12-2-0")` threw "multiple elements found" | Record string appears in both FightHero (p tag) and StatGrid row — switched test to `getAllByText("12-2-0").length > 0` |
| 2 | `fight` unused lint warning in page.tsx default export | `fight` was destructured but never referenced directly (JSON-LD uses `event`/`fighterA`/`fighterB`; template receives full `data`); removed from destructure |
| 3 | Security hook fired on `dangerouslySetInnerHTML` in page.tsx | False positive — JSON-LD `<script>` block; content is Unicode-escaped before insertion (same pattern as fighter page Story 1.10 and event page Story 2.3) |

### Completion Notes

- `inArray` and `or` confirmed available in `drizzle-orm` (reused from `events.ts` and `events-directory.ts` respectively).
- `groupBy` added to `makeChain` in fight.test.ts — required for the career stats GROUP BY query.
- `FightHero` sub-component uses `<h1 className="sr-only">` — the fighter name `<Link>` elements are visually prominent, avoiding a visually redundant h1, while satisfying screen reader heading navigation. axe confirmed no violations.
- `FighterAvatar` size capped at 56 (valid sizes: 40 | 48 | 56) — TypeScript would reject 64.
- `zeroStats` fallback applied when a fighter has no rounds rows — Map lookup returns `undefined`, coalesces to `zeroStats`. Test case added to cover this.
- Gate: 281/281 tests · lint clean · typecheck clean · build green (`◐ /[league]/fight/[eventSlug]/[matchupSlug]` — Partial Prerender, expected for "use cache" RSC).

### File List

- `app/[league]/fight/[eventSlug]/[matchupSlug]/page.tsx` — NEW
- `app/[league]/fight/[eventSlug]/[matchupSlug]/loading.tsx` — NEW
- `app/lib/db/queries/fight.ts` — NEW
- `app/lib/db/queries/fight.test.ts` — NEW
- `app/components/templates/FightPageTemplate.tsx` — NEW
- `app/components/templates/FightPageTemplate.test.tsx` — NEW

## Change Log

| Date | Change |
|------|--------|
| 2026-07-07 | Story created |
| 2026-07-07 | Implementation complete (ready-for-dev → review); 6 new files, 281/281 tests, lint/typecheck/build green |
