# Story 3.2: Build PerRoundTimeline and SituationalSplits Components

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a **fan exploring a fighter or matchup**,
I want **per-round stat visualizations and a situational-filter toggle group**,
so that **I can see how performance varies by context** (UX-DR25, UX-DR26).

## Acceptance Criteria

[Source: epics.md#Story-3.2]

1. **Given** situational queries are available (Story 3.1), **when** I view the styleguide, **then** `PerRoundTimeline` renders horizontal stacked bars per round; colors use gold + neutral tones (never red/green).
2. **And** `SituationalSplits` renders a ToggleGroup of filter chips (opponentStance + roundNumber) above a StatGrid/StatRow result panel — visible in the styleguide.
3. **And** chips are keyboard-accessible with `role="radiogroup"` + `role="radio"` + `aria-checked` semantics (one active selection per filter group).
4. **And** active filters render with gold accents (`bg-brand-gold text-bg`); inactive are muted (`bg-surface border-border text-text-muted`).
5. **And** filter changes update the result panel optimistically: the component accepts an `isLoading` prop and renders a 150ms-duration skeleton in place of the result panel when `isLoading` is `true`; the styleguide simulates this with a `setTimeout`.
6. **And** both components respect `prefers-reduced-motion` (NFR-A5): all skeleton animations use `motion-safe:animate-pulse` (not bare `animate-pulse`); all transition utilities use `motion-safe:transition-*`.

## Scope Guardrails (read before coding)

**In scope:**
- `app/components/composite/PerRoundTimeline.tsx` — NEW: `PerRoundTimeline`, `PerRoundTimelineSkeleton`
- `app/components/composite/PerRoundTimeline.test.tsx` — NEW: tests
- `app/components/composite/SituationalSplits.tsx` — NEW: `SituationalSplits`, `SituationalSplitsSkeleton`
- `app/components/composite/SituationalSplits.test.tsx` — NEW: tests
- `app/styleguide/page.tsx` — UPDATE: add both components in their own section

**Out of scope:**
- Wiring `SituationalSplits` to real `getSituationalStats()` data — that is Story 3.7
- URL state encoding for filter selections — Story 3.4/3.7
- Weight class and era filter chips — Story 3.7 adds those; for 3.2 only stance + round
- Mobile Sheet/Drawer pattern for overflow filters — Story 3.4
- `ComparisonView` component — Story 3.3
- Any changes to `app/[league]/fighter/[slug]/page.tsx` or `FighterPageTemplate.tsx`

## Tasks / Subtasks

- [x] **Task 1: Read required code before writing any code** (all ACs)
  - [x] 1.1: Read `app/components/composite/FilterChips.tsx` in full — understand the chip styling constants (`CHIP_ACTIVE`, `CHIP_INACTIVE`), the `navigate` toggle pattern, and the `role="group"` + `aria-label` structure used for each chip category.
  - [x] 1.2: Read `app/components/composite/FightCard.tsx` and `FightCard.test.tsx` in full — understand the composite component structure, skeleton pattern (`aria-hidden="true"`, `motion-safe:animate-pulse` if present, `bg-surface-2` placeholder shapes), and the test pattern (`render`, `screen`, `axe`).
  - [x] 1.3: Read `app/components/atomic/PredictionBar.tsx` — understand the `role="img"` + `aria-label` pattern used for non-interactive visual components.
  - [x] 1.4: Read `app/styleguide/page.tsx` in full — understand where to inject the new section and the heading style convention (`h3` in mono/uppercase with story tag comment).
  - [x] 1.5: Read `app/lib/db/queries/situational.ts` in full — understand `SituationalStats`, `SituationalFilters`, `OpponentStance` types (you will mirror these locally in `SituationalSplits.tsx` rather than importing from the `"server-only"` module).

- [x] **Task 2: Build `PerRoundTimeline` component** (AC 1, AC 6)
  - [x] 2.1: Create `app/components/composite/PerRoundTimeline.tsx`. Define and export:
    ```typescript
    export interface RoundStat {
      roundNumber: number;
      sigStrikesLanded: number | null;
      sigStrikesAttempted: number | null;
      takedownsLanded: number | null;
      knockdowns: number | null;
    }

    export interface PerRoundTimelineProps {
      rounds: RoundStat[];
      fighterName?: string; // used in aria-label
      className?: string;
    }
    ```
  - [x] 2.2: Implement `PerRoundTimeline`. Visual design:
    - Top-level element: `<div role="img" aria-label={...}>` where aria-label reads `"Per-round breakdown for {fighterName ?? 'fighter'}: {rounds.length} round{s}"`.
    - For each round, render a labeled row:
      ```
      [R1]  [=====gold=====|===gold-soft===|====surface-2====]
      [R2]  [===gold===|==gold-soft==|==========surface-2========]
      ```
    - Row structure: `<div className="flex items-center gap-2">` containing:
      - Label `<span>` in `font-mono text-[11px] text-text-muted uppercase w-6 shrink-0`: `R{roundNumber}`
      - Bar track `<div className="flex-1 flex h-3 rounded overflow-hidden bg-surface-2">` containing two segments:
        1. **Gold segment** (sig strikes landed): `width: {sigAccuracy}%` with `bg-brand-gold` — `sigAccuracy = sigStrikesLanded / max(sigStrikesAttempted across all rounds, 1) * 100`. Cap at 100.
        2. **Gold-soft segment** (sig strikes missed = attempted − landed): `width: {missedPct}%` with `bg-brand-gold-soft` — `missedPct = (sigStrikesAttempted - sigStrikesLanded) / max(sigStrikesAttempted) * 100`. Never negative.
        3. Remainder is `bg-surface-2` (the track background — automatically fills via flex-1).
      - Knockdowns badge (if `knockdowns > 0`): `<span className="font-mono text-[10px] text-brand-gold shrink-0">↓{knockdowns}</span>`
    - The gold segment color meaning: "strikes that connected" (positive). Gold-soft: "strikes attempted but missed". The track background: "did not throw here".
    - **Never use red or green** — only `brand-gold`, `brand-gold-soft`, `surface-2`, `text-text-muted`.
    - All width values are set as `style={{ width: `${pct}%` }}` inline CSS (not Tailwind arbitrary `w-[N%]`).
    - Use `motion-safe:transition-[width]` on the bar segments for a smooth transition if data changes.
    - **Empty state**: if `rounds.length === 0`, render `<p className="text-text-muted text-body-sm">No round data available.</p>`.
  - [x] 2.3: Implement `PerRoundTimelineSkeleton`. Render `aria-hidden="true"` wrapper with 3 skeleton rows (one per "round"), each showing:
    - A `bg-surface-2 h-3 w-5 motion-safe:animate-pulse rounded` label placeholder.
    - A `bg-surface-2 h-3 flex-1 motion-safe:animate-pulse rounded` bar placeholder.

- [x] **Task 3: Build `PerRoundTimeline` tests** (AC 1, AC 6)
  - [x] 3.1: Create `app/components/composite/PerRoundTimeline.test.tsx`. Test:
    - Renders round labels for each round in the `rounds` prop.
    - Renders the knockdown badge (↓1) only when `knockdowns > 0`.
    - Does NOT render a knockdown badge when `knockdowns` is null or 0.
    - Renders the empty state paragraph when `rounds` is `[]`.
    - `role="img"` is present on the root element.
    - `aria-label` contains the fighter name when `fighterName` is provided.
    - `aria-label` falls back to "fighter" when `fighterName` is omitted.
    - `PerRoundTimelineSkeleton` renders with `aria-hidden="true"`.
    - `PerRoundTimeline` has no axe violations (standard rounds data).
    - `PerRoundTimeline` has no axe violations (empty state).
    - `PerRoundTimelineSkeleton` has no axe violations.
  - [x] 3.2: Run tests — confirm all pass.

- [x] **Task 4: Build `SituationalSplits` component** (ACs 2–6)
  - [x] 4.1: Create `app/components/composite/SituationalSplits.tsx` with `"use client"` at the top. Define local types (DO NOT import from `"server-only"` `situational.ts`):
    ```typescript
    "use client";

    export type OpponentStance = "orthodox" | "southpaw" | "switch";

    export interface SituationalStatsDisplay {
      sigStrikesLanded: number;
      sigStrikesAttempted: number;
      takedownsLanded: number;
      takedownsAttempted: number;
      controlTimeSeconds: number;
      knockdowns: number;
      sampleSize: number;
    }

    export interface SituationalSplitsProps {
      /** Stats to display in the result panel — passed from parent, not fetched here. */
      stats: SituationalStatsDisplay;
      /** Parent sets this to true while re-fetching after a filter change. */
      isLoading?: boolean;
      /** Called with the new active filters when the user changes a chip selection. */
      onFilterChange?: (stance: OpponentStance | null, roundNumber: number | null) => void;
      className?: string;
    }
    ```
  - [x] 4.2: Implement `SituationalSplits`. Visual design:
    - **Stance filter group** (`role="radiogroup"` + `aria-label="Filter by opponent stance"`):
      - Contains 3 `<button role="radio" aria-checked={isActive}>` elements: "Orthodox", "Southpaw", "Switch".
      - Active chip: `bg-brand-gold text-bg rounded-full px-3 py-1 text-body-sm font-medium cursor-pointer`
      - Inactive chip: `bg-surface border border-border text-text-muted rounded-full px-3 py-1 text-body-sm hover:border-brand-gold motion-safe:transition-colors cursor-pointer`
      - Clicking an active chip deselects it (toggle off → stance becomes `null`).
      - Clicking an inactive chip sets it as active.
    - **Round filter group** (`role="radiogroup"` + `aria-label="Filter by round"`):
      - Contains 5 `<button role="radio" aria-checked={isActive}>` elements: "R1" through "R5".
      - Same chip styling as stance.
      - Toggle behavior: clicking active round clears it.
    - Both groups rendered in a `<div className="flex flex-wrap gap-4">`, each group a `<div className="flex flex-wrap gap-2">` with its `role="radiogroup"`.
    - **Result panel**: rendered below the filter groups, separated by a `<div className="mt-4">`. When `isLoading` is `true`, render `<SituationalSplitsSkeleton />` in place of the result. Otherwise:
      - Show `<p className="text-text-muted text-body-sm">` with sample size warning when `stats.sampleSize < 10`: "Limited data (n={sampleSize}) — results may not reflect full career patterns."
      - Render a `StatGrid` (import from `app/components/atomic/StatGrid`) showing:
        ```
        caption: "Situational stats"
        leftLabel: "Total"
        rightLabel: "Per fight"
        rows: [
          { label: "Sig. Strikes", left: sigStrikesLanded, right: sigStrikesAttempted, favored: "none" },
          { label: "Takedowns", left: takedownsLanded, right: takedownsAttempted, favored: "none" },
          { label: "Control (s)", left: controlTimeSeconds, right: "—", favored: "none" },
          { label: "Knockdowns", left: knockdowns, right: "—", favored: "none" },
        ]
        ```
    - **Internal state**: `const [activeStance, setActiveStance] = useState<OpponentStance | null>(null)` and `const [activeRound, setActiveRound] = useState<number | null>(null)`.
    - On filter change: update local state and call `onFilterChange?.(newStance, newRound)`.
  - [x] 4.3: Implement `SituationalSplitsSkeleton`. Render `aria-hidden="true"` wrapper with:
    - Two rows of placeholder chips (5 × `bg-surface-2 h-8 w-20 motion-safe:animate-pulse rounded-full`).
    - Below: `StatGridSkeleton` (import from `app/components/atomic/StatGrid`).

- [x] **Task 5: Build `SituationalSplits` tests** (ACs 2–6)
  - [x] 5.1: Create `app/components/composite/SituationalSplits.test.tsx`. Use `@testing-library/react` + `vitest`. Test:
    - Renders the "Orthodox", "Southpaw", "Switch" stance chips.
    - Renders "R1" through "R5" round chips.
    - All chips start with `aria-checked="false"` when no filter is active.
    - Clicking "Orthodox" sets its `aria-checked` to `"true"` and others to `"false"`.
    - Clicking the already-active chip deselects it (aria-checked → "false").
    - Clicking "R3" sets its `aria-checked` to `"true"`, R1/R2/R4/R5 remain `"false"`.
    - `onFilterChange` is called with `("orthodox", null)` after clicking Orthodox.
    - `onFilterChange` is called with `(null, 3)` after clicking R3.
    - `onFilterChange` is called with `(null, null)` after clicking the already-active stance chip.
    - When `isLoading={true}`, the stat grid is NOT rendered (skeleton shown instead).
    - When `isLoading={false}` and `stats.sampleSize < 10`, the limited-data warning is shown.
    - When `isLoading={false}` and `stats.sampleSize >= 10`, the limited-data warning is NOT shown.
    - The stance filter group has `role="radiogroup"` with an appropriate `aria-label`.
    - The round filter group has `role="radiogroup"` with an appropriate `aria-label`.
    - `SituationalSplitsSkeleton` renders `aria-hidden="true"`.
    - `SituationalSplits` passes axe (unfiltered state).
    - `SituationalSplits` passes axe (with active stance filter).
    - `SituationalSplits` passes axe when `isLoading={true}`.
  - [x] 5.2: Run tests — confirm all pass.

- [x] **Task 6: Update styleguide page** (ACs 1–6)
  - [x] 6.1: In `app/styleguide/page.tsx`, import `PerRoundTimeline`, `PerRoundTimelineSkeleton`, `SituationalSplits`, `SituationalSplitsSkeleton`.
  - [x] 6.2: Created `app/styleguide/SituationalSplitsDemo.tsx` — `"use client"` wrapper with `useState` + `setTimeout(150ms)` for the loading simulation. Follows the `ThemeToggle` pattern.
  - [x] 6.3: Added new styleguide sections immediately before FighterCard inside the existing `<section className="flex flex-col gap-8">` block. PerRoundTimeline section shows default (3 rounds), empty state, and skeleton. SituationalSplits section shows the interactive demo and skeleton.

- [x] **Task 7: Validate** (all ACs)
  - [x] 7.1: Run `npm test` — all 384 tests pass (32 test files, including 12 new PerRoundTimeline tests + 18 new SituationalSplits tests).
  - [x] 7.2: Run `npm run lint` — zero warnings/errors (fixed unused parameter lint warning in SituationalSplitsDemo.tsx).
  - [x] 7.3: Run `npm run typecheck` — zero errors.
  - [x] 7.4: Run `npm run build` — green. `/styleguide` listed as `○` (Static). `SituationalSplits.tsx` has `"use client"`, `PerRoundTimeline.tsx` is a Server Component.
  - [ ] 7.5: Manually verify `http://localhost:3000/styleguide` in the browser — pending (requires dev server).

### Review Follow-ups (AI)

**Decision needed** (halt — Calvin's call):
- [x] [AI-Review][Decision] **C: Toggle-deselect vs WAI-ARIA `role="radio"` contract** — Decision: (a) keep deselect, switch to `role="group"` + `role="button"` + `aria-pressed`. Applied. `SituationalSplits.tsx`
- [x] [AI-Review][Decision] **D: `rightLabel="Per fight"` misrepresents data** — Decision: option 3 — `leftLabel="Landed"` / `rightLabel="Attempted"`. Applied. `SituationalSplits.tsx:123`

**Patch** (apply or defer — Calvin's call):
- [x] [AI-Review][Patch] **A: `isLoading=true` renders `SituationalSplitsSkeleton` (chip rows + stat skeleton) below real interactive chips** — Fixed: replaced `<SituationalSplitsSkeleton />` with `<StatGridSkeleton rows={4} />` in the `isLoading` branch. `SituationalSplits.tsx:111`
- [x] [AI-Review][Patch] **E: `sampleSize === 0` renders zero-filled table** — Fixed: added `sampleSize === 0` branch rendering "No data for this filter." message. `SituationalSplits.tsx:114`

**Deferred** (to Story 3.7 or ingest layer):
- [x] [AI-Review][Defer] **B: `tabIndex={0}` on all radio chips** — roving tabindex pattern explicitly deferred to Story 3.7 per spec. *(deferred)*
- [x] [AI-Review][Defer] **F: `role="img"` hides per-round stats from screen readers** — intentional, matches `PredictionBar` pattern. *(deferred)*
- [x] [AI-Review][Defer] **G: Hardcoded R1–R5 shows invalid chips for 3-round fights** — Story 3.7 will have fight-context to filter. *(deferred)*
- [x] [AI-Review][Defer] **H: `sigStrikesLanded > sigStrikesAttempted` dirty data** — data integrity is an ingest-layer concern, not the component's. *(deferred)*
- [x] [AI-Review][Defer] **I: Duplicate `roundNumber` React keys for multi-fighter data** — caller contract; component is typed for single-fighter rounds. *(deferred)*

## Dev Notes

### Why `SituationalSplits` Defines Its Own Types (No Import from `situational.ts`)

`situational.ts` starts with `import "server-only"`. Importing from a `"server-only"` module in a `"use client"` component causes a Next.js build error (the module is excluded from the client bundle at compile time). `SituationalSplits.tsx` therefore defines `SituationalStatsDisplay` and `OpponentStance` locally, mirroring the shapes from `situational.ts`.

When Story 3.7 wires real data, the parent Server Component (fighter page or compare route) imports `getSituationalStats()` (server-only) and passes the result down as a prop. TypeScript's structural typing ensures the shapes are compatible without a shared import.

If the project later needs a shared type location: create `app/lib/db/queries/situational.types.ts` (no `"server-only"`) and re-export from there. Do NOT do this in 3.2 — the type duplication is intentional and keeps the component boundary clean.

### `role="radiogroup"` vs `role="group"` + `aria-pressed`

`FilterChips.tsx` (Story 1.11) uses `role="group"` + `aria-pressed` on each button. This is a valid ARIA pattern for multi-select toggles. However, `SituationalSplits` uses mutually-exclusive single-select filters (only one stance, only one round at a time), so the correct ARIA pattern is:

```tsx
<div role="radiogroup" aria-label="Filter by opponent stance">
  <button role="radio" aria-checked={activeStance === "orthodox"} onClick={...}>
    Orthodox
  </button>
  ...
</div>
```

`aria-checked="true"/"false"` (string, not boolean) is required for `role="radio"`.

Note: `role="radio"` buttons are NOT automatically keyboard-navigated via arrow keys unless you also implement the `roving tabindex` pattern. For simplicity in 3.2, use `tabIndex={0}` on all chips (Tab moves between them normally). Story 3.7 can add arrow-key navigation if UX testing reveals an issue.

### `prefers-reduced-motion` Pattern

Use Tailwind's `motion-safe:` variant on ALL animations in the new components:
```tsx
// ✅ Correct — animation only fires when user allows it
<div className="motion-safe:animate-pulse" />
<div className="motion-safe:transition-colors" />

// ❌ Wrong — existing pattern from pre-3.2 components, NOT a model to follow
<div className="animate-pulse" />
```

Note: existing components (`FightCard`, `FilterChips`, `PredictionBar`) use bare `animate-pulse` — that's a pre-existing gap, documented in deferred-work.md from this story's review. Do NOT "fix" those in this story.

### Bar Width Calculation for `PerRoundTimeline`

```typescript
// Pre-compute max across ALL rounds (not per-round) so bars are comparable:
const maxAttempted = Math.max(
  1, // avoid division by zero
  ...rounds.map(r => r.sigStrikesAttempted ?? 0)
);

// Per-round:
const landedPct = Math.min(100, ((r.sigStrikesLanded ?? 0) / maxAttempted) * 100);
const missedPct = Math.min(
  100 - landedPct,
  (Math.max(0, (r.sigStrikesAttempted ?? 0) - (r.sigStrikesLanded ?? 0)) / maxAttempted) * 100
);
```

This ensures all rounds are scaled on the same axis (relative to the highest-activity round), making the timeline comparable across rounds.

### Styleguide `"use client"` Constraint

`page.tsx` is currently a Server Component (no `"use client"` directive). `SituationalSplits` is `"use client"`. You cannot embed a `"use client"` component in a server page without a boundary — but that boundary is automatic: Next.js handles client islands inside server pages correctly. Just importing `SituationalSplits` into the server page works.

However, the loading simulation (using `useState` + `setTimeout`) needs to live in a client component. Options:
1. Create `app/styleguide/SituationalSplitsDemo.tsx` (new client component file) with the simulation logic. Import it in `page.tsx`. This is the cleanest approach.
2. Add `"use client"` to the entire `page.tsx` — this is wrong, as it would prevent the page from being a Server Component and would move all static swatch/type-scale content to client-side.

**Use option 1**: create `SituationalSplitsDemo.tsx` as a sibling client component. The file lives in `app/styleguide/` (NOT in `app/components/`), consistent with the existing `ThemeToggle` pattern at `app/styleguide/ThemeToggle.tsx` (which is also a local client component for the styleguide).

### Component Boundaries

Per the architecture:
- `PerRoundTimeline` → `app/components/composite/` (no `"use client"` — pure display from server-rendered data)
- `SituationalSplits` → `app/components/composite/` (requires `"use client"` — holds filter state)
- `SituationalSplitsDemo` → `app/styleguide/` (local to styleguide only, like `ThemeToggle`)

### Hardcoded Showcase Data for Styleguide

Use this data for the `PerRoundTimeline` showcase:
```typescript
const SHOWCASE_ROUNDS = [
  { roundNumber: 1, sigStrikesLanded: 42, sigStrikesAttempted: 68, takedownsLanded: 1, knockdowns: 1 },
  { roundNumber: 2, sigStrikesLanded: 35, sigStrikesAttempted: 55, takedownsLanded: 0, knockdowns: 0 },
  { roundNumber: 3, sigStrikesLanded: 28, sigStrikesAttempted: 40, takedownsLanded: 2, knockdowns: 0 },
];
```

Use this for `SituationalSplits` showcase:
```typescript
const SHOWCASE_STATS = {
  sigStrikesLanded: 120, sigStrikesAttempted: 200,
  takedownsLanded: 15, takedownsAttempted: 25,
  controlTimeSeconds: 300, knockdowns: 4, sampleSize: 18,
};
```

### Test Mock Pattern

`SituationalSplits` imports `StatGrid` and `StatGridSkeleton` from `app/components/atomic/StatGrid`. Since tests run in `jsdom` (not a real browser), StatGrid renders fine as-is — no mocking needed. Use `render`, `screen`, `fireEvent` from `@testing-library/react` directly.

For the `onFilterChange` callback test:
```typescript
const onFilterChange = vi.fn();
render(<SituationalSplits stats={STATS} onFilterChange={onFilterChange} />);
fireEvent.click(screen.getByRole("radio", { name: "Orthodox" }));
expect(onFilterChange).toHaveBeenCalledWith("orthodox", null);
```

### Previous Story Learnings

From Story 3.1 review:
- The `roundNumber=0` guard issue (truthy check vs `!== undefined`) — not directly relevant here since SituationalSplits manages `number | null` state via React `useState`, but be careful: `useState<number | null>(null)` and checking `activeRound !== null` (not truthy check) for the filter chips.

From Story 2.1 (FightCard):
- Skeleton components must have `aria-hidden="true"` on the root element.
- All new skeleton elements should use `motion-safe:animate-pulse` (this story introduces the pattern).

From Story 1.11 (FilterChips):
- The chip styling constants (`CHIP_ACTIVE`, `CHIP_INACTIVE`) are defined as module-level string constants (not a className function). Follow the same pattern in `SituationalSplits.tsx` for consistency:
  ```typescript
  const CHIP_INACTIVE = "bg-surface border border-border text-text-muted rounded-full px-3 py-1 text-body-sm hover:border-brand-gold motion-safe:transition-colors cursor-pointer";
  const CHIP_ACTIVE   = "bg-brand-gold text-bg rounded-full px-3 py-1 text-body-sm font-medium cursor-pointer";
  ```

### `StatGrid` Import Path

```typescript
import { StatGrid, StatGridSkeleton } from "@/app/components/atomic/StatGrid";
```

`StatGrid` is a server component (no `"use client"`). It can be imported inside a `"use client"` component without issues — the `"use client"` boundary propagates down, making the StatGrid render client-side when used inside SituationalSplits.

### NEXT.JS API Reminder (AGENTS.md)

Before writing any Next.js-specific code, read the relevant guide in `node_modules/next/dist/docs/`. In particular: `"use client"` boundary semantics, server-component import rules, and client-component restrictions.

## Dev Agent Record

### Agent Model

claude-sonnet-4-6 (2026-07-13)

### Debug Log

| # | Issue | Resolution |
|---|-------|------------|
| 1 | ESLint `no-unused-vars` warning for `_stance`/`_roundNumber` params in `SituationalSplitsDemo.tsx` | Dropped named parameters entirely — TypeScript allows callback functions with fewer params than the type requires |

### Completion Notes

- `PerRoundTimeline` is a Server Component (no `"use client"`). Stacked bar uses `style={{ width: "N%" }}` inline CSS + `motion-safe:transition-[width]` for reduced-motion compliance. `maxAttempted` is computed across ALL rounds so bars are comparable cross-round.
- `SituationalSplits` is `"use client"`. Local types mirror `situational.ts` shapes without importing from the `server-only` module. Both filter groups use `role="radiogroup"` + `role="radio"` + string `aria-checked` for single-select ARIA semantics (distinct from `FilterChips.tsx` which uses multi-select `aria-pressed`).
- `SituationalSplitsSkeleton` uses `StatGridSkeleton` internally — both wrapped under `aria-hidden="true"` so assistive tech sees nothing while loading.
- `SituationalSplitsDemo.tsx` lives in `app/styleguide/` (not `app/components/`) — local client component for the styleguide only, following the `ThemeToggle` pattern.

## File List

- `app/components/composite/PerRoundTimeline.tsx` — NEW
- `app/components/composite/PerRoundTimeline.test.tsx` — NEW
- `app/components/composite/SituationalSplits.tsx` — NEW
- `app/components/composite/SituationalSplits.test.tsx` — NEW
- `app/styleguide/SituationalSplitsDemo.tsx` — NEW (local client component for styleguide simulation)
- `app/styleguide/page.tsx` — UPDATE: add Story 3.2 components section

## Senior Developer Review (AI)

**Date:** 2026-07-13
**Outcome:** Approved (after patches applied)
**Reviewer:** claude-sonnet-4-6 (bmad-code-review workflow)

### Summary

| Category | Count |
|----------|-------|
| Decision needed | 2 |
| Patch | 2 |
| Defer | 5 |
| Dismissed | 1 |

### Action Items

- [x] **[Decision] C: Toggle-deselect vs WAI-ARIA `role="radio"` contract** (HIGH) — Decision: (a) keep deselect, switch to `role="group"` + `aria-pressed`. Applied and tests updated. `SituationalSplits.tsx`
- [x] **[Decision] D: `rightLabel="Per fight"` misrepresents columns** (MED) — Decision: `leftLabel="Landed"` / `rightLabel="Attempted"`. Applied. `SituationalSplits.tsx:123`
- [x] **[Patch] A: `isLoading=true` renders full `SituationalSplitsSkeleton` below real chips** (MED) — Fixed: `<StatGridSkeleton rows={4} />` in the `isLoading` branch. `SituationalSplits.tsx:111`
- [x] **[Patch] E: `sampleSize === 0` shows zero-filled table** (MED) — Fixed: "No data for this filter." message when `sampleSize === 0`. `SituationalSplits.tsx:114`
- [x] **[Defer] B: `tabIndex={0}` on all radio chips** — Spec explicitly deferred roving tabindex to Story 3.7. *(deferred)*
- [x] **[Defer] F: `role="img"` hides per-round stats from screen readers** — Intentional; matches `PredictionBar` ARIA pattern. *(deferred)*
- [x] **[Defer] G: Hardcoded R1–R5 invalid for 3-round fights** — Story 3.7 will have fight context. *(deferred)*
- [x] **[Defer] H: `sigStrikesLanded > sigStrikesAttempted` dirty-data case** — Ingest-layer concern. *(deferred)*
- [x] **[Defer] I: Duplicate React keys for multi-fighter rounds** — Caller contract issue. *(deferred)*

**Dismissed:** J (Math.max spread stack overflow) — cannot occur with UFC data (max 5 rounds).

## Change Log

| Date | Change |
|------|--------|
| 2026-07-13 | Story created (backlog → ready-for-dev) |
| 2026-07-13 | Implementation complete (in-progress → review) — all 7 tasks done, 384 tests pass, lint/typecheck/build green |
| 2026-07-13 | Code review complete — 2 decision-needed, 2 patch, 5 defer, 1 dismissed |
| 2026-07-13 | All review findings resolved: ARIA switched to role=group/aria-pressed, labels updated to Landed/Attempted, isLoading skeleton fixed, sampleSize===0 no-data state added (review → done) |
