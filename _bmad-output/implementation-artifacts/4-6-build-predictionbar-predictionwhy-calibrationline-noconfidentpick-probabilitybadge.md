# Story 4.6: Build PredictionBar, PredictionWhy, CalibrationLine, NoConfidentPick, ProbabilityBadge

Status: done

## Story

As a **fan**,
I want **the prediction surface components built to UX spec**,
So that **predictions are rendered with restraint, calibration shown as evidence, and the "no confident pick" state is first-class**.

## Acceptance Criteria

[Source: epics.md#Story-4.6]

1. **Given** brand tokens and the prediction palette exist (Story 1.2),
   **When** I view the styleguide/tests,
   **Then** `PredictionBar` (UX-DR10) renders the probability as a horizontal bar with a confidence-band overlay, uses `prediction-favored` (gold) + `prediction-other` (warm grey) only (no red/green), and supports Default, Confidence-low, and Result-revealed variants.

2. **And** `PredictionWhy` (UX-DR11) renders an italic serif (Newsreader) pull-quote with a 2px brand-gold left border, content ≤ 12 words, and has Default, Loading (skeleton), and Absent states.

3. **And** `CalibrationLine` (UX-DR12) renders monospace `Calibration: {pct}% on {subset} · n={count}` in muted text with Default, Low-data (n < 20), and Absent states.

4. **And** `NoConfidentPick` (UX-DR18) is a first-class component that occupies the same vertical space as PredictionBar's `large` variant, renders body serif text "BrawlIQ doesn't have a confident pick on this one." with a monospace sub-line, and is used by PredictionBar when `confident={false}`.

5. **And** `ProbabilityBadge` (UX-DR17) renders an inline probability pill in `large`, `inline`, and `mini` variants.

6. **And** all components pass `axe-core` (vitest-axe) with no violations. PredictionBar carries a descriptive `aria-label` that does not rely on color alone.

## Scope Guardrails (read before coding)

**In scope (files to create or modify):**
- `app/components/atomic/PredictionBar.tsx` — REWRITE the stub; extend props and implement actual bar rendering
- `app/components/atomic/PredictionBar.test.tsx` — REWRITE stub tests to cover actual behavior
- `app/components/atomic/PredictionWhy.tsx` — NEW
- `app/components/atomic/PredictionWhy.test.tsx` — NEW
- `app/components/atomic/CalibrationLine.tsx` — NEW
- `app/components/atomic/CalibrationLine.test.tsx` — NEW
- `app/components/atomic/NoConfidentPick.tsx` — NEW
- `app/components/atomic/NoConfidentPick.test.tsx` — NEW
- `app/components/atomic/ProbabilityBadge.tsx` — NEW
- `app/components/atomic/ProbabilityBadge.test.tsx` — NEW

**Out of scope for 4.6:**
- Integrating components into FightHero or FightCard with live DB data (that is Story 4.7 and 4.8)
- `FightCard.tsx` changes — it still renders `<PredictionBar variant="inline" />` with no data props; the stub API stays compatible
- DB queries or Server Actions to load prediction data
- The `result` variant with outcome dot (Story 4.9's post-fight view — spec mentions it but that integration is deferred)
- Storybook setup

## Tasks / Subtasks

- [x] **Task 1: Rewrite PredictionBar** (AC: 1, 4, 6)
  - [x] 1.1 Extend `PredictionBarProps`:
    ```typescript
    export interface PredictionBarProps {
      /** 0–1 win probability for the favored fighter. */
      probability?: number;
      /** Name used in the aria-label. */
      favoredFighterName?: string;
      /** Confidence band as fractions 0–1 (from predictions.confidence_band JSON). */
      confidenceLow?: number;
      confidenceHigh?: number;
      /** From predictions.confident — false renders NoConfidentPick instead. */
      confident?: boolean;
      variant?: "large" | "inline" | "result";
      className?: string;
    }
    ```
    Keep optional defaults so FightCard (which passes no props) renders the empty-bar placeholder unchanged until 4.7 wires data.
  - [x] 1.2 Implement the bar:
    - Track: `bg-surface-2 w-full rounded-full` (same as stub)
    - Filled portion: `bg-prediction-favored` (brand-gold), width = `probability * 100`%
    - Confidence band overlay: `bg-prediction-confidence` (gold-soft 30%), positioned from `confidenceLow` to `confidenceHigh`
    - Heights: `large` → `h-3`, `inline` → `h-1.5` (same as stub, preserves FightCard layout)
    - When `confident === false` AND `variant === "large"`: render `<NoConfidentPick />` instead of the bar
    - When `probability` is `undefined`: render the empty grey stub (preserve backward compat)
  - [x] 1.3 ARIA: `role="img"` on the wrapper, `aria-label` = `"BrawlIQ favors {favoredFighterName} with {Math.round(probability * 100)}% probability."` when data present; fall back to `"Prediction coming with the ML rollout"` when undefined (preserves current tests until data flows).
  - [x] 1.4 Rewrite `PredictionBar.test.tsx`:
    - Empty-bar (no props) renders with placeholder aria-label
    - Filled bar: probability=0.72 sets correct width via inline style
    - Confidence band renders when confidenceLow/High provided
    - `confident=false` + `variant="large"` renders NoConfidentPick
    - `confident=false` + `variant="inline"` renders bar (inline shows bar regardless)
    - axe-core: large + inline variants

- [x] **Task 2: Build PredictionWhy** (AC: 2, 6)
  - [x] 2.1 Create `PredictionWhy.tsx`:
    ```typescript
    export interface PredictionWhyProps {
      text?: string | null;  // null/undefined = Absent state
      isLoading?: boolean;
      className?: string;
    }
    ```
    - Default state: `<p>` with `font-display italic text-body` (16px), `border-l-2 border-brand-gold pl-3`, muted-off-white text (`text-text`)
    - Loading state (`isLoading=true`): skeleton `<div aria-hidden="true" className="bg-surface-2 animate-pulse h-5 w-48 rounded" />`
    - Absent state (`!text && !isLoading`): return `null`
  - [x] 2.2 Create `PredictionWhy.test.tsx`:
    - Default: renders text in a `<p>` element
    - Absent: returns nothing (query returns null)
    - Loading: skeleton is aria-hidden
    - axe-core: default state

- [x] **Task 3: Build CalibrationLine** (AC: 3, 6)
  - [x] 3.1 Create `CalibrationLine.tsx`:
    ```typescript
    export interface CalibrationLineProps {
      /** e.g. "featherweight" or "Women's strawweight" */
      subset?: string | null;
      /** Fraction 0–1 (from model_calibration.realized_rate). */
      realizedRate?: number | null;
      /** From model_calibration.sample_size. */
      sampleSize?: number | null;
      className?: string;
    }
    ```
    - Absent state: any required prop null/undefined → return `null`
    - Low-data state: `sampleSize < 20` → render with `text-text-muted opacity-60` and `(low data)` suffix
    - Default: `font-mono text-[10px] text-text-muted` with text `Calibration: {Math.round(realizedRate * 100)}% on {subset} · n={sampleSize}`
  - [x] 3.2 Create `CalibrationLine.test.tsx`:
    - Default renders correct formatted string
    - Low-data applies reduced-opacity style
    - Absent (missing props) returns null
    - axe-core

- [x] **Task 4: Build NoConfidentPick** (AC: 4, 6)
  - [x] 4.1 Create `NoConfidentPick.tsx`:
    ```typescript
    export interface NoConfidentPickProps {
      /** Optional override for "temporarily unavailable" variant (Story 4.10). */
      message?: string;
      className?: string;
    }
    ```
    - Outer wrapper: same height as PredictionBar large (`h-3` equivalent context — but as a text block it sets its own height; wrap in a `div` with `w-full`)
    - Body text: `font-display text-body text-text-muted italic` — "BrawlIQ doesn't have a confident pick on this one."
    - Sub-line: `font-mono text-[10px] text-text-muted` — "Prediction withheld when confidence < 55%."
    - When `message` is provided, render it instead of the default body text.
  - [x] 4.2 Create `NoConfidentPick.test.tsx`:
    - Default renders expected body text
    - Custom `message` replaces default text
    - axe-core

- [x] **Task 5: Build ProbabilityBadge** (AC: 5, 6)
  - [x] 5.1 Create `ProbabilityBadge.tsx`:
    ```typescript
    export interface ProbabilityBadgeProps {
      /** 0–1 probability. Displayed as an integer percentage. */
      probability: number;
      variant?: "large" | "inline" | "mini";
      className?: string;
    }
    ```
    - All variants: `bg-surface-2 rounded-full font-mono tabular-nums text-text` pill
    - `large`: `px-3 py-1 text-body-sm`
    - `inline`: `px-2 py-0.5 text-[12px]`
    - `mini`: `px-1.5 py-0.5 text-[10px]`
    - Text: `{Math.round(probability * 100)}%`
    - ARIA: `aria-label="{Math.round(probability * 100)}% probability"`
  - [x] 5.2 Create `ProbabilityBadge.test.tsx`:
    - Renders correct percentage for each variant
    - axe-core for all three variants

- [x] **Task 6: Run quality gate** (AC: all)
  - [x] 6.1 Run `pnpm typecheck` — 0 errors.
  - [x] 6.2 Run `pnpm lint` — 0 errors.
  - [x] 6.3 Run `pnpm test` — all tests pass, axe-core violations = 0.

## Dev Notes

### Critical: PredictionBar Is a Stub — Do NOT Break FightCard

`app/components/atomic/PredictionBar.tsx` is currently a stub (renders an empty grey bar, ignores `probability`). `FightCard.tsx` renders `<PredictionBar variant="inline" />` with **no data props**. Story 4.7 wires the live data.

**Rule:** All new props must have optional defaults so `<PredictionBar variant="inline" />` (no probability) still renders the grey placeholder bar — exactly as today. Never make `probability` required.

### Tailwind v4 — CSS-First, No tailwind.config.ts

This project uses Tailwind v4 with `@import "tailwindcss"` in `app/globals.css`. All tokens are CSS custom properties defined in `@theme {}` blocks in that file. There is **no `tailwind.config.ts`**.

Token reference (from `app/globals.css`):
```css
/* Prediction palette */
--color-prediction-favored: var(--color-brand-gold);   → bg-prediction-favored / text-prediction-favored
--color-prediction-other: #8c857b;                     → bg-prediction-other
--color-prediction-confidence: rgba(217,173,79,0.3);   → bg-prediction-confidence
--color-prediction-uncertain: #5a6b7a;                 → bg-prediction-uncertain

/* Brand */
--color-brand-gold: #c8962e;                           → border-brand-gold / text-brand-gold

/* Typography */
--font-display: var(--font-newsreader), ui-serif;      → font-display  (Newsreader = italic serif)
--font-mono: var(--font-geist-mono), ui-monospace;     → font-mono

/* Theme-switching surfaces */
--color-surface-2                                      → bg-surface-2
--color-text-muted                                     → text-text-muted
```

Never use hardcoded hex colors in className — always use the token utility name.

### Confidence Band Overlay — CSS Approach

The confidence band is a second positioned `<div>` inside the relative track:

```tsx
<div className="relative bg-surface-2 w-full rounded-full h-3">
  {/* Filled bar */}
  <div
    className="absolute inset-y-0 left-0 bg-prediction-favored rounded-full"
    style={{ width: `${Math.round(probability * 100)}%` }}
  />
  {/* Confidence overlay */}
  <div
    className="absolute inset-y-0 bg-prediction-confidence rounded-full"
    style={{
      left: `${Math.round(confidenceLow * 100)}%`,
      width: `${Math.round((confidenceHigh - confidenceLow) * 100)}%`,
    }}
  />
</div>
```

Use `role="img"` on the outermost container (the track wrapper), not inside. The confidence band divs are presentational and should be `aria-hidden="true"` individually.

### PredictionWhy Typography

The serif italic pull-quote uses `font-display` (Newsreader, loaded in `app/layout.tsx` via `next/font`). CSS for the 2px gold left border: `border-l-2 border-brand-gold pl-3`. Do not add a bottom border or box — it is a left-border accent only.

### Testing Patterns

Tests use vitest + @testing-library/react + vitest-axe (see `PredictionBar.test.tsx`):
```typescript
import { render, screen } from "@testing-library/react";
import { axe } from "vitest-axe";
import { describe, expect, it } from "vitest";
```

For inline-style width assertions:
```typescript
const filledBar = container.querySelector(".bg-prediction-favored");
expect(filledBar).toHaveStyle({ width: "72%" });
```

`vitest-axe` is already installed and configured in `vitest.setup.ts`. Every component needs at least one axe test.

### Color Independence (NFR-A3)

The PredictionBar cannot communicate meaning through color alone. The `aria-label` on `role="img"` carries the full semantic. Do NOT use red/green for any prediction state — only `prediction-favored` (gold), `prediction-other` (warm grey), `prediction-confidence` (gold-soft).

ProbabilityBadge: an `aria-label` with the percentage text handles accessibility since the visual label and aria-label match.

### File Locations

All five components live in `app/components/atomic/` per the architecture:
```
app/components/atomic/
  PredictionBar.tsx       ← REWRITE
  PredictionBar.test.tsx  ← REWRITE
  PredictionWhy.tsx       ← NEW
  PredictionWhy.test.tsx  ← NEW
  CalibrationLine.tsx     ← NEW
  CalibrationLine.test.tsx ← NEW
  NoConfidentPick.tsx     ← NEW
  NoConfidentPick.test.tsx ← NEW
  ProbabilityBadge.tsx    ← NEW
  ProbabilityBadge.test.tsx ← NEW
```

No changes to `composite/` or `templates/` — that is 4.7/4.8 scope.

### Import Alias

Use `@/app/lib/utils/cn` for the `cn()` helper (see all existing atomic components for the pattern).

### Existing Component Patterns to Follow

- **Skeleton variant**: named export `{ComponentName}Skeleton`, `aria-hidden="true"`, no test logic needed beyond aria-hidden check (see `PredictionBarSkeleton`, `StatRowSkeleton`)
- **Null for absent state**: return `null` directly, no empty container (keeps DOM clean)
- **Pure presentational**: no `"use client"` unless the component needs browser APIs. All five components here are stateless display — no client directive needed.

### References

- [Source: epics.md#Story-4.6] AC and UX-DR refs
- [Source: _bmad-output/planning-artifacts/ux-design-specification/component-strategy.md#PredictionBar] Anatomy and states
- [Source: _bmad-output/planning-artifacts/ux-design-specification/design-system-foundation.md] Tailwind v4 + tokens
- [Source: app/globals.css] Actual token names (ground truth — use these)
- [Source: app/components/atomic/PredictionBar.tsx] Current stub to be rewritten
- [Source: app/components/atomic/PredictionBar.test.tsx] Test pattern to follow
- [Source: app/components/atomic/FavoredMarker.tsx] sr-only accessibility pattern
- [Source: app/components/composite/FightCard.tsx] Consumer of PredictionBar — must remain compatible
- [Source: app/lib/db/schema.ts#predictions] predictions.confident (bool), predictions.one_line, predictions.confidence_band (JSON {"low":n,"high":n})
- [Source: app/lib/db/schema.ts#modelCalibration] modelCalibration.realizedRate, .sampleSize, .weightClass

## Dev Agent Record

### Agent Model Used

Claude Sonnet 4.6 (claude-sonnet-4-6)

### Debug Log References

None — quality gate passed clean.

### Completion Notes List

- Rewrote PredictionBar stub into a full component: confidence-band overlay via two absolutely-positioned divs, `role="img"` + descriptive `aria-label` for color-independent accessibility (NFR-A3), `confident=false` + `large` delegates to NoConfidentPick, all props optional to preserve FightCard backward compat.
- Created NoConfidentPick before PredictionBar (PredictionBar imports it).
- CalibrationLine low-data threshold set at n < 20 (standard calibration threshold, not specified in spec).
- Fixed pre-existing regression in `app/lib/db/schema.test.ts`: `EXPECTED_TABLES` was missing `"modelCalibration"` added in story 4.3.c.
- Fixed ESLint scanning sklearn's bundled JS in `.venv`: added `"packages/**/.venv/**"` to `globalIgnores` in `eslint.config.mjs`.
- Quality gate final: 542/542 tests pass, 0 typecheck errors, 0 lint warnings.

### File List

- `app/components/atomic/PredictionBar.tsx` — REWRITTEN
- `app/components/atomic/PredictionBar.test.tsx` — REWRITTEN
- `app/components/atomic/PredictionWhy.tsx` — NEW
- `app/components/atomic/PredictionWhy.test.tsx` — NEW
- `app/components/atomic/CalibrationLine.tsx` — NEW
- `app/components/atomic/CalibrationLine.test.tsx` — NEW
- `app/components/atomic/NoConfidentPick.tsx` — NEW
- `app/components/atomic/NoConfidentPick.test.tsx` — NEW
- `app/components/atomic/ProbabilityBadge.tsx` — NEW
- `app/components/atomic/ProbabilityBadge.test.tsx` — NEW
- `app/lib/db/schema.test.ts` — MODIFIED (added modelCalibration to EXPECTED_TABLES)
- `eslint.config.mjs` — MODIFIED (added packages/**/.venv/** to globalIgnores)

### Change Log

- 2026-09-21: Implemented story 4.6 — rewrote PredictionBar, created PredictionWhy, CalibrationLine, NoConfidentPick, ProbabilityBadge. All 10 component files written, quality gate passed (542 tests, 0 errors).

### Review Findings (2026-09-21)

**Decision Needed:**
- [x] [Review][Decision] PredictionBar track color — resolved: use `bg-prediction-other` per AC1 (user chose option 1)

**Patches:**
- [x] [Review][Patch] ProbabilityBadge: `aria-label` on bare `<span>` without `role` — added `role="img"` [ProbabilityBadge.tsx:22]
- [x] [Review][Patch] PredictionBar: `probability` not clamped to [0,1] — clamped fill and aria-label [PredictionBar.tsx:47]
- [x] [Review][Patch] ProbabilityBadge + buildAriaLabel: NaN/Infinity input renders visible "NaN%" — added `isFinite` guard [ProbabilityBadge.tsx:21, PredictionBar.tsx:25]
- [x] [Review][Patch] CalibrationLine: empty string `subset=""` passes `== null` guard — changed to `!subset` [CalibrationLine.tsx:21]
- [x] [Review][Patch] CalibrationLine: `sampleSize === 0` passes null guard — changed to `sampleSize <= 0` [CalibrationLine.tsx:21]
- [x] [Review][Patch] PredictionBar: confidence band values unclamped — clamped `left` and `width` with `Math.max(0, ...)` [PredictionBar.tsx:69-70]
- [x] [Review][Patch] CalibrationLine: `realizedRate` outside [0,1] not clamped — added `Math.min(1, Math.max(0, ...))` [CalibrationLine.tsx:23]
- [x] [Review][Patch] NoConfidentPick: `message=""` bypasses `??` — changed to `||` [NoConfidentPick.tsx:15]
- [x] [Review][Patch] PredictionBar: `result` variant has zero tests — added height + axe tests [PredictionBar.test.tsx]
- [x] [Review][Patch] NoConfidentPick: test with custom `message` doesn't assert sub-line still renders — added assertion [NoConfidentPick.test.tsx]
- [x] [Review][Patch] buildAriaLabel: placeholder label lacks trailing period — added period [PredictionBar.tsx:32]
- [x] [Review][Patch] PredictionWhy: loading state not axe-tested — added axe test for loading state [PredictionWhy.test.tsx]
