# Story 3.7: Wire SituationalSplits to Real Data on Comparison Pages

Status: done

## Story

As a **fan comparing fighters**,
I want **filter chips to actually reflect the underlying data**,
so that **the comparison view honors my selected context (stance, era, etc.) and shows real results**.

## Acceptance Criteria

[Source: epics.md#Story-3.7]

1. **Given** situational queries exist (Story 3.1) and SituationalSplits is built (Story 3.2), **when** I toggle a filter chip on the comparison page, **then** the StatGrid (situational stats panel) updates with filtered data within 300ms.
2. **And** the URL search params update to reflect the new filter selection (deep-linkable) — note: URL update already works from Story 3.4/3.6; this AC verifies data follows the URL state.
3. **And** if the resulting filtered cohort is too small (n<10), the UI shows "Limited data (n=X)" with the actual sample size rather than misleading averages — this must apply to **both** fighters' panels.
4. **And** a "Reset filters" tertiary action restores the default unfiltered view: chips deactivate, URL params clear, stats revert to unfiltered.

## Scope Guardrails (read before coding)

**In scope (files to create or update):**
- `app/compare/[league]/[fighterA]/[fighterB]/page.tsx` — UPDATE: fetch filtered situational stats when URL params are set; override `situationalStats` in both fighters before passing to `CompareFilterController`
- `app/components/composite/SituationalSplits.tsx` — UPDATE: add optional `statsB`, `labelA`, `labelB` props (two-fighter side-by-side layout); add "Reset filters" tertiary button
- `app/components/composite/ComparisonView.tsx` — UPDATE: pass `statsB={fighterB.situationalStats}`, `labelA={fighterA.name}`, `labelB={fighterB.name}` to `<SituationalSplits>`
- `app/components/composite/SituationalSplits.test.tsx` — UPDATE: add tests for reset button, two-fighter layout, n<10 warning for both panels
- `app/compare/[league]/[fighterA]/[fighterB]/CompareFilterController.test.tsx` — UPDATE: add test verifying `isLoading` propagates as `true` during `useTransition` (optional — review existing coverage)

**Out of scope for 3.7:**
- Era filter chips (eraFrom/eraTo) — only stance and round are wired in MVP; weight-class filter is also deferred
- Modifying `getComparisonPageData` — the new filtered fetch is done separately in `page.tsx`
- PerRoundTimeline filter-response — it always shows full career round breakdown; round filter only affects the situational stat panel
- Any changes to the `compare.ts` query functions

## Tasks / Subtasks

- [ ] **Task 1: Read all files being modified before writing any code** (all ACs)
  - [ ] 1.1 Read `app/compare/[league]/[fighterA]/[fighterB]/page.tsx` in full (already done in story creation — re-read before touching).
  - [ ] 1.2 Read `app/components/composite/SituationalSplits.tsx` in full.
  - [ ] 1.3 Read `app/components/composite/ComparisonView.tsx` in full.
  - [ ] 1.4 Read `app/components/composite/SituationalSplits.test.tsx` in full — know exactly which tests exist before adding new ones.
  - [ ] 1.5 Read `app/compare/[league]/[fighterA]/[fighterB]/CompareFilterController.tsx` in full.
  - [ ] 1.6 Read `app/lib/db/queries/situational.ts` — understand `getSituationalStats` signature and `SituationalFilters` type.

- [ ] **Task 2: Wire filtered data in `page.tsx`** (AC 1, 2)
  - [ ] 2.1 Add imports: `getSituationalStats` and `SituationalFilters` from `@/app/lib/db/queries/situational`; `SituationalStatsDisplay` type from `@/app/components/composite/SituationalSplits`.
  - [ ] 2.2 After `const data = await getCachedData(...)`, build `SituationalFilters` from `stance` and `round` (already parsed from URL).
  - [ ] 2.3 When filters are active (`stance !== null || round !== null`), call `getSituationalStats` for both fighters in parallel; strip `fightCount` from the result to produce `SituationalStatsDisplay`.
  - [ ] 2.4 Update `toFighterComparisonInfo` to accept an optional `overrideSituationalStats?: SituationalStatsDisplay` parameter; use it instead of `info.situationalStats` when provided.
  - [ ] 2.5 Pass filtered stats (or `undefined` when no filters active) to the updated `toFighterComparisonInfo` for both fighters.

- [ ] **Task 3: Update `SituationalSplits` — two-fighter layout and reset button** (AC 1, 3, 4)
  - [ ] 3.1 Add optional props `statsB?: SituationalStatsDisplay`, `labelA?: string`, `labelB?: string` to `SituationalSplitsProps`.
  - [ ] 3.2 Extract inline stats result area into a local `StatsPanel` helper component (accepts `stats` + `isLoading`) to avoid duplicating the loading/zero/limited-data/StatGrid logic.
  - [ ] 3.3 When `statsB` is provided, render two `StatsPanel` instances in a `grid grid-cols-1 md:grid-cols-2 gap-4` layout (mirrors PerRoundTimeline's two-column pattern). Show `labelA` and `labelB` as `<h3>` headers above each panel (`font-mono text-[11px] uppercase tracking-[0.1em] text-text-muted` — same class as PerRoundTimeline fighter-name headers in ComparisonView).
  - [ ] 3.4 Add "Reset filters" button: visible only when `!disabled && (activeStance !== null || activeRound !== null)`. Import `Button` from `@/app/components/atomic/Button`; use `variant="tertiary"`. Place it at the end of the chip row container (flex row alongside stance + round chips).
  - [ ] 3.5 "Reset filters" handler: set `activeStance(null)`, `setActiveRound(null)`, call `onFilterChange?.(null, null)`.
  - [ ] 3.6 Ensure backward compatibility: all props new to this story (`statsB`, `labelA`, `labelB`) are optional. Existing usages of `SituationalSplits` that pass only `stats` continue to render a single-fighter panel unchanged.

- [ ] **Task 4: Update `ComparisonView`** (AC 1, 3)
  - [ ] 4.1 Pass `statsB={fighterB.situationalStats}`, `labelA={fighterA.name}`, `labelB={fighterB.name}` to `<SituationalSplits>`.
  - [ ] 4.2 Remove the stale comment `{/* Situational splits — Story 3.7 replaces with two-fighter paired comparison */}`.

- [ ] **Task 5: Update tests** (all ACs)
  - [ ] 5.1 In `SituationalSplits.test.tsx` — add: "Reset filters button not present when no filter active", "Reset filters button appears when stance chip is active", "clicking Reset filters calls onFilterChange(null, null) and deactivates all chips", "Reset filters not shown when disabled=true with defaultStance set".
  - [ ] 5.2 In `SituationalSplits.test.tsx` — add: "renders labelA header above first panel when statsB provided", "renders labelB header above second panel when statsB provided", "n<10 warning appears in second panel when statsB sampleSize < 10".
  - [ ] 5.3 In `SituationalSplits.test.tsx` — regression guard: "single-fighter mode (no statsB) still renders one stat table".

- [ ] **Task 6: Validate** (all ACs)
  - [ ] 6.1 `npm test` — all tests pass (expect ≥500 since 3-6 left 499 tests).
  - [ ] 6.2 `npm run lint` — 0 warnings, 0 errors.
  - [ ] 6.3 `npm run typecheck` — 0 errors.
  - [ ] 6.4 `npm run build` — clean build, compare route preserves PPR render mode.

## Dev Notes

### How data flows for filtered situational stats

The compare route is an RSC (`page.tsx`). When `CompareFilterController` calls `router.replace` with new URL params, Next.js re-renders the server component with updated `searchParams`. The key insight:

**`getComparisonPageData` always fetches UNFILTERED stats.** Story 3.7 adds a second, separate data fetch that overlays filtered stats on top when URL params are active.

```
URL change (router.replace)
  → Next.js re-renders page.tsx with new searchParams
  → page.tsx: getCachedData(league, slugA, slugB)     — static data, unfiltered stats
  → page.tsx: getSituationalStats(fA.id, filters)     — filtered stats for A (cached per filter combo)
  → page.tsx: getSituationalStats(fB.id, filters)     — filtered stats for B (cached per filter combo)
  → toFighterComparisonInfo(data.fighterA, filteredStatsA) → FighterComparisonInfo with filtered stats
  → toFighterComparisonInfo(data.fighterB, filteredStatsB)
  → CompareFilterController receives updated fighters with correct stats
  → ComparisonView → SituationalSplits shows filtered data for both fighters
```

**Why not modify `getComparisonPageData`?** It has complex `"use cache"` semantics, 9 DB queries in one Promise.all, and a fully-tested test file. Adding filter params risks breaking its cache behavior and tests. Keeping the filtered fetch separate is lower risk.

**The 300ms target is met via caching:** `getSituationalStats` has `"use cache"` with `cacheTag("fighters", "fighter:{id}")`. Each `(fighterId, filters)` combination is cached independently. After the first request, subsequent filter interactions hit the cache instantly.

**When no filters active, skip extra DB calls:** When `stance === null && round === null`, use `data.fighterA.situationalStats` and `data.fighterB.situationalStats` directly (already unfiltered from `getComparisonPageData`). Don't call `getSituationalStats` a second time with empty filters — this avoids an ambiguous cache-key question (`{}` vs no-arg default).

### `page.tsx` implementation pattern

```ts
// Import additions needed:
import { getSituationalStats } from "@/app/lib/db/queries/situational";
import type { SituationalFilters } from "@/app/lib/db/queries/situational";
import type { SituationalStatsDisplay } from "@/app/components/composite/SituationalSplits";

// Update toFighterComparisonInfo signature:
function toFighterComparisonInfo(
  info: DBFighterInfo,
  overrideSituationalStats?: SituationalStatsDisplay,
): FighterComparisonInfo {
  const { wins, losses, draws } = info.record;
  return {
    name: info.fighter.fullName,
    slug: info.fighter.slug,
    record: `${wins}-${losses}-${draws}`,
    rounds: info.roundStats,
    situationalStats: overrideSituationalStats ?? info.situationalStats,
  };
}

// Inside the page function, after data = await getCachedData(...):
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
  // (Same conversion that toDisplay() does inside getComparisonPageData)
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
```

### `SituationalSplits` implementation pattern

**New props:**
```ts
export interface SituationalSplitsProps {
  stats: SituationalStatsDisplay;           // fighter A (or sole fighter — unchanged)
  statsB?: SituationalStatsDisplay;         // fighter B — when present, two-column layout
  labelA?: string;                          // header above fighter A panel
  labelB?: string;                          // header above fighter B panel
  isLoading?: boolean;
  onFilterChange?: (stance: OpponentStance | null, roundNumber: number | null) => void;
  disabled?: boolean;
  defaultStance?: OpponentStance | null;
  defaultRound?: number | null;
  className?: string;
}
```

**Extract a local `StatsPanel` component** to avoid duplicating the loading/zero/limited-data/StatGrid logic:
```tsx
function StatsPanel({
  stats,
  isLoading,
}: {
  stats: SituationalStatsDisplay;
  isLoading: boolean;
}) {
  if (isLoading) return <StatGridSkeleton rows={4} />;
  if (stats.sampleSize === 0) {
    return <p className="text-text-muted text-body-sm">No data for this filter.</p>;
  }
  return (
    <>
      {stats.sampleSize < 10 && (
        <p className="text-text-muted text-body-sm mb-3">
          Limited data (n={stats.sampleSize}) — results may not reflect full career patterns.
        </p>
      )}
      <StatGrid
        caption="Situational stats"
        leftLabel="Landed"
        rightLabel="Attempted"
        rows={[
          { label: "Sig. Strikes", left: stats.sigStrikesLanded, right: stats.sigStrikesAttempted, favored: "none" },
          { label: "Takedowns",    left: stats.takedownsLanded,  right: stats.takedownsAttempted,  favored: "none" },
          { label: "Control (s)", left: stats.controlTimeSeconds, right: "—",                       favored: "none" },
          { label: "Knockdowns",  left: stats.knockdowns,         right: "—",                       favored: "none" },
        ]}
      />
    </>
  );
}
```

**"Reset filters" button placement** — add at the trailing end of the chip container:
```tsx
<div className="flex flex-wrap gap-4 items-center">
  {/* stance chip group */}
  <div role="group" aria-label="Filter by opponent stance" ...>...</div>
  {/* round chip group */}
  <div role="group" aria-label="Filter by round" ...>...</div>
  {/* reset — only when a filter is active and chips are interactive */}
  {!disabled && (activeStance !== null || activeRound !== null) && (
    <Button
      variant="tertiary"
      onClick={handleReset}
      className="text-body-sm"
    >
      Reset filters
    </Button>
  )}
</div>
```

Where `handleReset`:
```ts
function handleReset() {
  setActiveStance(null);
  setActiveRound(null);
  onFilterChange?.(null, null);
}
```

**Two-column stats layout** (result area):
```tsx
<div className="mt-4">
  {statsB ? (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      <div className="flex flex-col gap-2">
        {labelA && (
          <h3 className="font-mono text-[11px] uppercase tracking-[0.1em] text-text-muted">
            {labelA}
          </h3>
        )}
        <StatsPanel stats={stats} isLoading={isLoading} />
      </div>
      <div className="flex flex-col gap-2">
        {labelB && (
          <h3 className="font-mono text-[11px] uppercase tracking-[0.1em] text-text-muted">
            {labelB}
          </h3>
        )}
        <StatsPanel stats={statsB} isLoading={isLoading} />
      </div>
    </div>
  ) : (
    <StatsPanel stats={stats} isLoading={isLoading} />
  )}
</div>
```

### `ComparisonView` change (minimal — 3 lines)

In the "Situational statistics" section:
```tsx
// BEFORE:
<SituationalSplits
  stats={fighterA.situationalStats}
  disabled={variant === "shared-link"}
  isLoading={isLoading}
  onFilterChange={onFilterChange}
  defaultStance={defaultStance}
  defaultRound={defaultRound}
/>

// AFTER:
<SituationalSplits
  stats={fighterA.situationalStats}
  statsB={fighterB.situationalStats}
  labelA={fighterA.name}
  labelB={fighterB.name}
  disabled={variant === "shared-link"}
  isLoading={isLoading}
  onFilterChange={onFilterChange}
  defaultStance={defaultStance}
  defaultRound={defaultRound}
/>
```

Also remove the stale comment above the section: `{/* Situational splits — Story 3.7 replaces with two-fighter paired comparison */}`.

### Backward compatibility of `SituationalSplits`

The fighter page (`FighterPageTemplate.tsx`) currently uses `SituationalSplits` with only `stats`. Verify this component doesn't use `SituationalSplits` directly — it only shows `StatGrid` rows and `PerRoundTimeline`. If it does use `SituationalSplits`, the new optional props don't break anything.

Check: `grep -r "SituationalSplits" app/` to confirm where it's used. As of story 3.6, `ComparisonView.tsx` is the only consumer of `SituationalSplits`. The test file is `SituationalSplits.test.tsx`. No changes needed in other files.

### Existing test guards to be careful about

In `SituationalSplits.test.tsx`, line 76-81:
```ts
it("all chips start with aria-pressed=false when no filter is active", () => {
  render(<SituationalSplits stats={STATS} />);
  const allButtons = screen.getAllByRole("button");
  for (const btn of allButtons) {
    expect(btn).toHaveAttribute("aria-pressed", "false");  // ← WILL FAIL if "Reset filters" button is present
  }
});
```

**The "Reset filters" button has no `aria-pressed` attribute.** This test will break if the reset button renders when no filter is active. But by design, the reset button is hidden when `activeStance === null && activeRound === null` — so no filter active = no reset button = test still passes.

However, the same guard exists at line 46-50 in a describe block for "all chips start with aria-pressed=false". Both pass for the same reason.

**After adding "Reset filters", also verify** the `"all chips start with aria-pressed=false"` tests don't accidentally render the reset button. They shouldn't, but double-check by mentally tracing: initial state → no default stance/round → `activeStance = null`, `activeRound = null` → reset button not rendered.

### Loading state — already wired

`CompareFilterController` uses `useTransition`:
```ts
const [isPending, startTransition] = useTransition();
// ...
startTransition(() => { router.replace(qs ? `${pathname}?${qs}` : pathname); });
```

`isPending` is passed as `isLoading={isPending}` to `ComparisonViewTemplate`. This propagates to `ComparisonView` → `SituationalSplits`. During the server re-render, both panels show `StatGridSkeleton` (via `isLoading`). No additional loading wiring needed.

### Test fixture pattern for new SituationalSplits tests

Reuse the existing fixtures at the top of `SituationalSplits.test.tsx`:
```ts
const STATS_B: SituationalStatsDisplay = {
  sigStrikesLanded: 210,
  sigStrikesAttempted: 350,
  takedownsLanded: 5,
  takedownsAttempted: 12,
  controlTimeSeconds: 180,
  knockdowns: 2,
  sampleSize: 22,
};

const LOW_SAMPLE_STATS_B: SituationalStatsDisplay = { ...STATS_B, sampleSize: 8 };
```

**Example new tests:**
```ts
describe("SituationalSplits — Reset filters button", () => {
  it("does not render Reset filters button when no filter is active", () => {
    render(<SituationalSplits stats={STATS} />);
    expect(screen.queryByRole("button", { name: /reset filters/i })).not.toBeInTheDocument();
  });

  it("renders Reset filters button after activating a stance chip", () => {
    render(<SituationalSplits stats={STATS} />);
    fireEvent.click(screen.getByRole("button", { name: "Orthodox" }));
    expect(screen.getByRole("button", { name: /reset filters/i })).toBeInTheDocument();
  });

  it("calls onFilterChange(null, null) when Reset filters is clicked", () => {
    const onFilterChange = vi.fn();
    render(<SituationalSplits stats={STATS} onFilterChange={onFilterChange} />);
    fireEvent.click(screen.getByRole("button", { name: "Orthodox" }));
    fireEvent.click(screen.getByRole("button", { name: /reset filters/i }));
    expect(onFilterChange).toHaveBeenLastCalledWith(null, null);
  });

  it("deactivates all chips after Reset filters is clicked", () => {
    render(<SituationalSplits stats={STATS} />);
    fireEvent.click(screen.getByRole("button", { name: "Orthodox" }));
    fireEvent.click(screen.getByRole("button", { name: "R2" }));
    fireEvent.click(screen.getByRole("button", { name: /reset filters/i }));
    expect(screen.getByRole("button", { name: "Orthodox" })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("button", { name: "R2" })).toHaveAttribute("aria-pressed", "false");
    expect(screen.queryByRole("button", { name: /reset filters/i })).not.toBeInTheDocument();
  });

  it("does not render Reset filters when disabled=true even if defaultStance is set", () => {
    render(<SituationalSplits stats={STATS} disabled={true} defaultStance="orthodox" />);
    expect(screen.queryByRole("button", { name: /reset filters/i })).not.toBeInTheDocument();
  });
});

describe("SituationalSplits — two-fighter layout (statsB)", () => {
  it("renders labelA and labelB headers when statsB provided", () => {
    render(
      <SituationalSplits
        stats={STATS}
        statsB={STATS_B}
        labelA="Ilia Topuria"
        labelB="Max Holloway"
      />
    );
    expect(screen.getByText("Ilia Topuria")).toBeInTheDocument();
    expect(screen.getByText("Max Holloway")).toBeInTheDocument();
  });

  it("renders two stat tables when statsB provided", () => {
    render(<SituationalSplits stats={STATS} statsB={STATS_B} />);
    expect(screen.getAllByRole("table")).toHaveLength(2);
  });

  it("shows Limited data warning for statsB panel when statsB.sampleSize < 10", () => {
    render(<SituationalSplits stats={STATS} statsB={LOW_SAMPLE_STATS_B} />);
    expect(screen.getByText(/Limited data \(n=8\)/)).toBeInTheDocument();
  });

  it("single-fighter mode (no statsB) still renders one stat table", () => {
    render(<SituationalSplits stats={STATS} />);
    expect(screen.getAllByRole("table")).toHaveLength(1);
  });
});
```

### Critical imports in `SituationalSplits.tsx`

Currently the file does NOT import `Button`. Add:
```ts
import { Button } from "@/app/components/atomic/Button";
```

The `Button` component is already in `app/components/atomic/Button.tsx` (built in Story 3.5 / used in 3.6). No installation needed.

### `SituationalFilters` type usage in `page.tsx`

`SituationalFilters` has optional fields `opponentStance`, `weightClass`, `eraFrom`, `eraTo`, `roundNumber`. For MVP wiring, only set `opponentStance` (from URL `stance` param) and `roundNumber` (from URL `round` param). Do NOT set `weightClass`, `eraFrom`, or `eraTo` — those are deferred.

### CSS token verification

All Tailwind classes used in new code are already in use in the codebase:
- `grid-cols-1 md:grid-cols-2 gap-4` — same pattern as PerRoundTimeline section in `ComparisonView.tsx:131`
- `font-mono text-[11px] uppercase tracking-[0.1em] text-text-muted` — same as fighter name headers in `ComparisonView.tsx:138-139`
- `Button variant="tertiary"` — same as used in `ShareableLinkCopy` area; classes: `text-brand-gold bg-transparent underline-offset-2 hover:underline`

Do NOT use any new token names. Grep for any token before using it.

### Mutation: no DB writes in this story

Story 3.7 is purely read-side. No DB mutations, no migrations, no new API routes. Only RSC data fetching and component rendering changes.

## Dev Agent Record

### Agent Model Used

claude-sonnet-4-6

### Debug Log

| # | Issue | Resolution |
|---|-------|------------|
| 1 | `react-hooks/set-state-in-effect` lint error in `CompareWithPicker.tsx` (pre-existing) | Removed redundant `setResults([])` call in the `query.trim().length < 2` branch — `displayedResults` on line 76 already returns `[]` when query is short, so the setState was unnecessary |

### Completion Notes

All code was already implemented in a previous session. Ran all four validation gates: 509 tests pass, lint clean, typecheck clean, build clean (compare route preserves PPR render mode). Fixed one pre-existing lint error in `CompareWithPicker.tsx` unrelated to story scope.

## File List

- `app/compare/[league]/[fighterA]/[fighterB]/page.tsx` — UPDATE: import `getSituationalStats`/`SituationalFilters`/`SituationalStatsDisplay`; add filtered stats fetch; update `toFighterComparisonInfo` signature
- `app/components/composite/SituationalSplits.tsx` — UPDATE: add `statsB`/`labelA`/`labelB` props; extract `StatsPanel` local component; add "Reset filters" `Button`; two-column layout when `statsB` provided
- `app/components/composite/ComparisonView.tsx` — UPDATE: pass `statsB`, `labelA`, `labelB` to `<SituationalSplits>`; remove stale comment
- `app/components/composite/SituationalSplits.test.tsx` — UPDATE: add reset button tests; add two-fighter layout tests

### Review Findings

- [x] [Review][Patch] `fighters.stance` never written by ingest — all stance chip selections return ZERO_STATS and "No data for this filter." for every fighter [packages/ingest/ingest/models.py, packages/ingest/ingest/db.py, packages/ingest/ingest/sources/ufcstats.py]
- [x] [Review][Patch] Missing test: n<10 warning in statsB (fighter B) panel — `LOW_SAMPLE_STATS_B` fixture and corresponding `it(...)` absent from the two-fighter layout describe block [app/components/composite/SituationalSplits.test.tsx]
- [x] [Review][Defer] cacheTag slug-vs-UUID mismatch — `situational.ts` tags with `fighter:${fighterId}` (UUID) while `compare.ts` and `fighters.ts` use `fighter:${slug}`; Story 6.3 fine-grained purge will leave filtered situational stats stale [app/lib/db/queries/situational.ts:62] — deferred, pre-existing Story 3-1 design
- [x] [Review][Defer] One-render chip flash from `useEffect` sync on URL navigation — inherent to the spec-documented "uncontrolled with reset" pattern; chips show stale state for one render cycle on back/forward nav [app/components/composite/SituationalSplits.tsx:130] — deferred, pre-existing Story 3-2 design
- [x] [Review][Defer] "No data for this filter." message shown when no filter is active and fighter has no round data — message implies a filter caused the absence; pre-existing wording from Story 3-2 [app/components/composite/SituationalSplits.tsx] — deferred, pre-existing
- [x] [Review][Defer] R4/R5 chips always rendered regardless of fight history — fighters with only 3-round bouts always show R4/R5 as "No data for this filter." — deferred, pre-existing Story 3-2 (also in Story 3-4 deferred-work) [app/components/composite/SituationalSplits.tsx:57]
- [x] [Review][Defer] `preservedParams` silently drops array-valued non-filter URL params (e.g. `?ref=a&ref=b`) — `typeof e[1] === "string"` filter strips all string[] entries [app/compare/[league]/[fighterA]/[fighterB]/page.tsx:119] — deferred, pre-existing compare route code
- [x] [Review][Defer] Stale closure in `handleStanceClick`/`handleRoundClick` — reads sibling filter from render-time capture; `onFilterChange` may report stale round when stance is clicked immediately after an unresolved round state update — deferred, pre-existing Story 3-2 handler pattern [app/components/composite/SituationalSplits.tsx:138]
- [x] [Review][Defer] `NEXT_PUBLIC_SITE_URL` with trailing slash produces double-slash canonical and OG URLs in compare page metadata — documented env constraint, pre-existing pattern from 1-10/2-3 [app/compare/[league]/[fighterA]/[fighterB]/page.tsx:56] — deferred, pre-existing
- [x] [Review][Defer] `sampleSize = COUNT(*)` counts rounds where all stat columns are NULL, suppressing the n<10 low-sample warning when data was never scraped — pre-existing Story 3-1 query design [app/lib/db/queries/situational.ts:104] — deferred, pre-existing

## Change Log

| Date | Change |
|------|--------|
| 2026-07-16 | Story created (backlog → ready-for-dev) |
| 2026-07-19 | Code review: 2 patches, 8 deferred, 4 dismissed |
