# Story 4.7: Integrate Predictions into FightHero on Fight Pages

**Status:** ready-for-dev
**Epic:** 4 — ML Predictions & Trust Layer
**Story Key:** 4-7-integrate-predictions-into-fighthero-on-fight-pages

---

## User Story

As a **fan landing on a fight page**,
I want **the prediction visible above the fold with the "why" and calibration immediately readable**,
So that **I get the model's read on the matchup in the first second on the page** (Journey 1: Marcus).

---

## Acceptance Criteria

**AC1 — Prediction rendered in FightHero (scheduled fight with prediction)**
Given the fight has a `predictions` row in the database
When I navigate to `/[league]/fight/[eventSlug]/[matchupSlug]`
Then `FightHero` renders `<PredictionBar variant="large">` with real `probability` and `favoredFighterName` props derived from `probFighterA`
And `<PredictionWhy>` renders the prediction's `one_line` text beneath the bar
And `<CalibrationLine>` renders with `subset` = fight weight class, `realizedRate` and `sampleSize` from the matching `modelCalibration` row

**AC2 — NoConfidentPick replaces bar when `confident = false`**
Given the prediction row has `confident = false`
When I navigate to the fight page
Then `NoConfidentPick` renders in place of `PredictionBar` (handled automatically by the component's existing prop contract)
And neither `PredictionWhy` nor `CalibrationLine` renders

**AC3 — Graceful degradation when no prediction exists**
Given no `predictions` row exists for this fight (ML never ran or is down)
When I navigate to the fight page
Then `PredictionBar` renders as a placeholder (no `probability` prop → aria-label `"Prediction coming with the ML rollout."`)
And `PredictionWhy` does not render
And `CalibrationLine` does not render
And the page renders successfully — no synchronous ML service call is made

**AC4 — Calibration absent gracefully**
Given a prediction row exists but no matching `modelCalibration` row for the fight's weight class
When the page renders
Then `CalibrationLine` is omitted (renders null) — not an error

**AC5 — Cache tag added for predictions**
Given `getFightPageData()` is extended to query predictions
Then `cacheTag("predictions")` is added alongside the existing `"events"` and `"fight:..."` tags
So predictions can be invalidated independently when new ML output lands

**AC6 — Mobile — prediction visible above the fold**
Given any prediction state
When viewed on a 360px-wide mobile viewport
Then the prediction block is visible without horizontal scroll and within the hero region above the fold

**AC7 — No regression**
Given the full test suite before this story runs 549 tests
When all story changes are applied
Then 549 + N tests pass (N = new tests added by this story)

---

## Tasks / Subtasks

- [ ] Task 1: Extend types in `app/lib/db/queries/fight.ts`
  - [ ] 1a. Add `PredictionData` interface: `{ probFighterA: number; confident: boolean; oneLine: string | null; modelVersion: string; calibrationBucket: string; }`
  - [ ] 1b. Add `CalibrationData` interface: `{ realizedRate: number; sampleSize: number; }`
  - [ ] 1c. Add `prediction: PredictionData | null` and `calibration: CalibrationData | null` as optional fields to `FightPageData`

- [ ] Task 2: Extend `getFightPageData()` to query prediction and calibration rows
  - [ ] 2a. Import `predictions`, `modelCalibration` from `@/app/lib/db/schema`; import `desc` from `drizzle-orm`
  - [ ] 2b. After resolving `fightRow`, query `predictions` WHERE `fightId = fightRow.id` ORDER BY `generatedAt DESC` LIMIT 1 (latest prediction)
  - [ ] 2c. If prediction found, query `modelCalibration` WHERE `modelVersion = prediction.modelVersion AND weightClass = fightRow.weightClass` LIMIT 1
  - [ ] 2d. Add `"predictions"` to the existing `cacheTag(...)` call
  - [ ] 2e. Return `prediction: predictionRow ?? null` and `calibration: calibrationRow ?? null` in the return object

- [ ] Task 3: Update `FightHero` in `app/components/templates/FightPageTemplate.tsx`
  - [ ] 3a. Import `PredictionWhy` and `CalibrationLine` from their atomic paths
  - [ ] 3b. Destructure `prediction` and `calibration` from `data` inside `FightHero`
  - [ ] 3c. Derive `probability` and `favoredFighterName` from `prediction.probFighterA` when prediction is present (probA >= 0.5 → probability = probA, name = fighterA.fullName; else probability = 1 − probA, name = fighterB.fullName)
  - [ ] 3d. Parse `prediction.calibrationBucket` string (format `"lo-hi"` e.g. `"0.50-0.55"`) into `confidenceLow`/`confidenceHigh` using a pure helper — if unparseable, pass neither prop
  - [ ] 3e. Replace `<PredictionBar variant="large" />` (no props) with real props: `probability`, `favoredFighterName`, `confidenceLow`, `confidenceHigh`, `confident`
  - [ ] 3f. Below PredictionBar, render `<PredictionWhy text={prediction?.oneLine} />` — guarded: only when `prediction?.confident !== false`
  - [ ] 3g. Below PredictionWhy, render `<CalibrationLine subset={fight.weightClass ?? undefined} realizedRate={calibration?.realizedRate} sampleSize={calibration?.sampleSize} />` — guarded: only when `prediction?.confident !== false`

- [ ] Task 4: Update `app/components/templates/FightPageTemplate.test.tsx`
  - [ ] 4a. Add `PREDICTION` fixture: `{ probFighterA: 0.65, confident: true, oneLine: "Pereira's striking volume tips the scales.", modelVersion: "1.0.0", calibrationBucket: "0.60-0.70" }`
  - [ ] 4b. Add `CALIBRATION` fixture: `{ realizedRate: 0.67, sampleSize: 88 }`
  - [ ] 4c. Add `DATA_WITH_PREDICTION: FightPageData` = `{ ...DATA_SCHEDULED, prediction: PREDICTION, calibration: CALIBRATION }`
  - [ ] 4d. Add `DATA_NO_CONFIDENT_PICK: FightPageData` = `{ ...DATA_SCHEDULED, prediction: { ...PREDICTION, confident: false }, calibration: CALIBRATION }`
  - [ ] 4e. Test: with prediction, PredictionBar aria-label contains "Alex Pereira" and "65%"
  - [ ] 4f. Test: with prediction, PredictionWhy text is in the document
  - [ ] 4g. Test: with prediction, CalibrationLine text `"Calibration: 67% on Light Heavyweight · n=88"` is in the document
  - [ ] 4h. Test: when `confident = false`, `NoConfidentPick` text renders (no PredictionBar img role with probability)
  - [ ] 4i. Test: when `confident = false`, `PredictionWhy` does not render
  - [ ] 4j. Test: when `confident = false`, `CalibrationLine` does not render
  - [ ] 4k. Test: when `calibration` is null, CalibrationLine does not render (no error)
  - [ ] 4l. Test: existing `DATA_SCHEDULED` (no prediction) still renders placeholder aria-label `"Prediction coming with the ML rollout."` — regression guard
  - [ ] 4m. Axe test passes for `DATA_WITH_PREDICTION`
  - [ ] 4n. Axe test passes for `DATA_NO_CONFIDENT_PICK`
  - [ ] 4o. Run full test suite — all 549 pre-story tests pass plus new tests

---

## Dev Notes

### Context from Story 4.6 — Components Available

All five prediction components are complete and may be imported directly:

| Component | Path | Key props |
|-----------|------|-----------|
| `PredictionBar` | `@/app/components/atomic/PredictionBar` | `probability?`, `favoredFighterName?`, `confidenceLow?`, `confidenceHigh?`, `confident?`, `variant` |
| `PredictionWhy` | `@/app/components/atomic/PredictionWhy` | `text?`, `isLoading?` |
| `CalibrationLine` | `@/app/components/atomic/CalibrationLine` | `subset?`, `realizedRate?`, `sampleSize?` |
| `NoConfidentPick` | `@/app/components/atomic/NoConfidentPick` | `message?` |
| `ProbabilityBadge` | `@/app/components/atomic/ProbabilityBadge` | `probability`, `variant?` |

`ProbabilityBadge` is **not used in 4.7** — it is for the FightCard inline variant (Story 4.8).

**Critical behaviors (do not re-implement):**
- `PredictionBar` with `confident === false && variant === "large"` → renders `<NoConfidentPick />` automatically. No extra FightHero logic needed for that branch.
- `PredictionWhy` with no `text` (null/undefined) → renders `null`. Zero-prop call is safe.
- `CalibrationLine` with falsy `subset`, null `realizedRate`, or `sampleSize <= 0` → renders `null`. Partial-data calls are safe.

### Current State of Files Being Modified

**`app/lib/db/queries/fight.ts`** — well understood, full content available.
- Exports: `FightPageData`, `FightPageFighter`, `FighterRecord`, `CareerStats`, `getFightPageData()`, sitemap queries.
- `getFightPageData()` runs 6 sequential queries inside one `"use cache"` scope: league, event, fighters (batch), fight, career stats (GROUP BY), records (all completed fights).
- Cache: `cacheTag("events", `fight:${eventSlug}:${matchupSlug}`)` + `cacheLife("days")`.
- Does **NOT** currently import or query `predictions` or `modelCalibration`.
- Import additions needed: `predictions`, `modelCalibration` from schema; `desc` from `drizzle-orm`.

**`app/components/templates/FightPageTemplate.tsx`** — full content known.
- `FightHero` is an internal (non-exported) sub-component. It currently renders `<PredictionBar variant="large" />` with **no props** (placeholder only).
- Does **NOT** import `PredictionWhy` or `CalibrationLine`.
- `FightPageTemplate` is a pure RSC — no Suspense or client boundaries. Data flows in via `FightPageData` props.
- The `FightPageTemplateSkeleton` already has `<PredictionBarSkeleton variant="large" />` and does **not** need a PredictionWhy or CalibrationLine skeleton slot (those render null when absent, which is correct for the skeleton state).

**`app/components/templates/FightPageTemplate.test.tsx`** — full content known.
- `DATA_SCHEDULED` fixture has no `prediction` or `calibration` fields → TypeScript will require these to be typed `| null | undefined` or optional.
- Existing test "renders prediction bar placeholder" checks `role="img"` with name `"Prediction coming with the ML rollout."` — this must continue to pass (DATA_SCHEDULED has no prediction → placeholder behavior unchanged).

### Database Schema

**`predictions` table** (`app/lib/db/schema.ts`):
```
fightId:           uuid — FK to fights.id
probFighterA:      doublePrecision — 0.0–1.0 (DB CHECK constraint)
confidenceBand:    text — categorical: "low" | "medium" | "high"
modelVersion:      text — semver e.g. "1.0.0"
generatedAt:       timestamp with timezone
calibrationBucket: text — probability bin e.g. "0.50-0.55"
confident:         boolean — default true
oneLine:           text | null — ≤12-word model reason string

UNIQUE INDEX: (fight_id, model_version)
```

**`modelCalibration` table**:
```
modelVersion:   text
weightClass:    text — e.g. "Light Heavyweight"
gender:         text — e.g. "men" / "women"
binMin:         doublePrecision
binMax:         doublePrecision
realizedRate:   doublePrecision — fraction 0–1
sampleSize:     integer
```

### Key Implementation Decisions

**Decision 1 — `probFighterA` normalization for PredictionBar**

`probFighterA` = probability that Fighter A (the "slot A" fighter) wins. PredictionBar's `probability` prop must represent the **favored fighter**. Normalize in `FightHero`:

```ts
const probA = data.prediction.probFighterA;
const probability = probA >= 0.5 ? probA : 1 - probA;
const favoredFighterName = probA >= 0.5
  ? data.fighterA.fighter.fullName
  : data.fighterB.fighter.fullName;
```

This produces the correct aria-label: `"BrawlIQ favors [favored fighter] with [pct]% probability."`.

**Decision 2 — `calibrationBucket` → `confidenceLow`/`confidenceHigh` parsing**

`calibrationBucket` is stored as a range string like `"0.50-0.55"`. Parse it for the PredictionBar's visual confidence band:

```ts
function parseCalibrationBucket(
  bucket: string
): { confidenceLow: number; confidenceHigh: number } | null {
  const parts = bucket.split("-");
  // Handle negative numbers: "0.50-0.55" → ["0.50", "0.55"]
  // Simple case: split on "-" gives exactly 2 non-empty parts for "lo-hi" format
  if (parts.length !== 2) return null;
  const lo = Number(parts[0]);
  const hi = Number(parts[1]);
  if (!isFinite(lo) || !isFinite(hi) || lo < 0 || hi > 1 || lo >= hi) return null;
  return { confidenceLow: lo, confidenceHigh: hi };
}
```

Spread the result into PredictionBar props (or spread nothing on null):
```tsx
const band = prediction ? parseCalibrationBucket(prediction.calibrationBucket) : null;
<PredictionBar
  variant="large"
  probability={...}
  favoredFighterName={...}
  confident={prediction?.confident}
  {...(band ?? {})}
/>
```

Note: `calibrationBucket` format `"lo-hi"` uses a hyphen separator. Splitting on `"-"` works for values in 0-1 range because neither side is negative. If the format ever changes, this parser will return null (safe-fail).

**Decision 3 — `modelCalibration` gender handling**

The `modelCalibration` table requires `weightClass` AND `gender` to uniquely identify a row. `fights` does not have a gender column. For Story 4.7: query by `modelVersion + weightClass` only, `LIMIT 1`. If multiple rows exist (e.g., both "men" and "women" rows for "Featherweight"), the realized rate will still be directionally useful — gender-specific calibration is a Story 4.8+ refinement.

**Decision 4 — Query structure inside `getFightPageData()`**

Maintain the existing pattern: sequential `await db.select()...` calls, **not** SQL JOINs. This matches the established style throughout `fight.ts`. Add two queries after step 4 (fight resolved):

```ts
// Step 7: Latest prediction for this fight (optional)
const [predictionRow] = await db
  .select()
  .from(predictions)
  .where(eq(predictions.fightId, fightRow.id))
  .orderBy(desc(predictions.generatedAt))
  .limit(1);

// Step 8: Calibration row for this prediction (optional)
let calibrationRow: typeof modelCalibration.$inferSelect | undefined;
if (predictionRow) {
  [calibrationRow] = await db
    .select()
    .from(modelCalibration)
    .where(
      and(
        eq(modelCalibration.modelVersion, predictionRow.modelVersion),
        eq(modelCalibration.weightClass, fightRow.weightClass ?? "")
      )
    )
    .limit(1);
}
```

**Decision 5 — Guard PredictionWhy and CalibrationLine when `confident = false`**

When `confident = false`, `PredictionBar` renders `NoConfidentPick` automatically. But PredictionWhy and CalibrationLine must also be suppressed — they would be contextually misleading alongside "no confident pick":

```tsx
{prediction?.confident !== false && <PredictionWhy text={prediction?.oneLine} />}
{prediction?.confident !== false && <CalibrationLine
  subset={fight.weightClass ?? undefined}
  realizedRate={calibration?.realizedRate}
  sampleSize={calibration?.sampleSize}
/>}
```

This is correct because `prediction?.confident !== false` is `true` when prediction is `null`/`undefined` (no-prediction case) — the components render null safely via their own internal guards.

**Decision 6 — `fight.weightClass` nullability**

`fights.weightClass` is `text | null` in the schema. Pass `fight.weightClass ?? undefined` to `CalibrationLine.subset` — it already returns null when `subset` is falsy.

### Caching Architecture

All query files follow the same pattern:
```ts
import "server-only";
// ...
export async function getFightPageData(...) {
  "use cache";
  cacheTag("events", `fight:${eventSlug}:${matchupSlug}`);
  cacheLife("days");
  // queries...
}
```

For 4.7, update to:
```ts
cacheTag("events", "predictions", `fight:${eventSlug}:${matchupSlug}`);
```

The `"predictions"` tag allows the ingest/ML pipeline to call `revalidateTag("predictions")` via `/api/revalidate` when new predictions land, without purging the full events cache.

### Architecture Compliance Checklist

- `FightHero` remains a Server Component — no `"use client"` directive
- `FightPageTemplate` receives data as props — no async ops inside the template
- `fight.ts` stays `import "server-only"` — already present, do not remove
- New components imported from `@/app/components/atomic/` — correct boundary per architecture
- `parseCalibrationBucket` helper is a pure function — no side effects, inlinable or extractable to `app/lib/utils/`
- New queries added inside existing `"use cache"` scope — correct; do not wrap in a separate `cache()` call

### Testing Approach

- Vitest + @testing-library/react + vitest-axe — same as all atomic and template tests
- No DB interaction in template tests — fixture data covers all states
- Minimum fixture coverage required: no-prediction, prediction+confident, prediction+not-confident, prediction+no-calibration
- Axe tests must pass for all states (a11y gate is non-negotiable per project standards)
- Run `npm test` to confirm full suite after implementation — pre-story baseline is 549 tests

### Next.js Version Note

Per `AGENTS.md`: this project may use a non-standard Next.js version with breaking changes. Before writing any code touching `"use cache"`, `cacheTag`, `cacheLife`, or `cache()`, read `node_modules/next/dist/docs/` to confirm the current API contract. The caching patterns observed in `fight.ts` and `fighters.ts` are the authoritative reference for this repo.

### Scope Guardrails — Explicitly OUT OF SCOPE for 4.7

- Story 4.8: FightCard inline predictions on event pages — do not touch `EventPageTemplate`, `FightCard`, or event page routes
- Story 4.9: Post-fight result-revealed view / PredictionBar `result` variant outcome marker
- Story 4.10: `NoConfidentPick` with `message="Prediction temporarily unavailable"` override — do not add that message variant here
- `ProbabilityBadge` in FightHero — not part of the UX-DR23 FightHero anatomy
- Gender-aware calibration filtering in `modelCalibration` query — deferred to 4.8+
- Suspense / streaming for the prediction block — full page skeleton is already handled by `FightPageTemplateSkeleton` + `loading.tsx` at the route level

---

## Dev Agent Record

### Completion Notes
_Empty — populated during implementation_

### Debug Log
_Empty — populated during implementation_

---

## File List

_Empty — populated during implementation_

---

## Change Log

| Date | Change |
|------|--------|
| 2026-09-21 | Story created |
