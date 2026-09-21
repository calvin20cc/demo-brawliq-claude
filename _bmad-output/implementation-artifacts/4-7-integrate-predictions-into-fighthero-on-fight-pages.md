# Story 4.7: Integrate Predictions into FightHero on Fight Pages

**Status:** done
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
Then `PredictionBar` renders as a placeholder (no `probability` prop -> aria-label `"Prediction coming with the ML rollout."`)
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

- [x] Task 1: Extend types in `app/lib/db/queries/fight.ts`
  - [x] 1a. Add `PredictionData` interface: `{ probFighterA: number; confident: boolean; oneLine: string | null; modelVersion: string; calibrationBucket: string; }`
  - [x] 1b. Add `CalibrationData` interface: `{ realizedRate: number; sampleSize: number; }`
  - [x] 1c. Add `prediction: PredictionData | null` and `calibration: CalibrationData | null` to `FightPageData`

- [x] Task 2: Extend `getFightPageData()` to query prediction and calibration rows
  - [x] 2a. Import `predictions`, `modelCalibration` from `@/app/lib/db/schema`; import `desc` from `drizzle-orm`
  - [x] 2b. After resolving `fightRow`, query `predictions` WHERE `fightId = fightRow.id` ORDER BY `generatedAt DESC` LIMIT 1 (latest prediction)
  - [x] 2c. If prediction found, query `modelCalibration` WHERE `modelVersion = prediction.modelVersion AND weightClass = fightRow.weightClass` LIMIT 1
  - [x] 2d. Add `"predictions"` to the existing `cacheTag(...)` call
  - [x] 2e. Return `prediction: predictionRow ?? null` and `calibration: calibrationRow ?? null` in the return object

- [x] Task 3: Update `FightHero` in `app/components/templates/FightPageTemplate.tsx`
  - [x] 3a. Import `PredictionWhy` and `CalibrationLine` from their atomic paths
  - [x] 3b. Destructure `prediction` and `calibration` from `data` inside `FightHero`
  - [x] 3c. Derive `probability` and `favoredFighterName` from `prediction.probFighterA` when prediction is present (probA >= 0.5 -> probability = probA, name = fighterA.fullName; else probability = 1 - probA, name = fighterB.fullName)
  - [x] 3d. Parse `prediction.calibrationBucket` string (format `"lo-hi"` e.g. `"0.50-0.55"`) into `confidenceLow`/`confidenceHigh` using a pure helper — if unparseable, pass neither prop
  - [x] 3e. Replace `<PredictionBar variant="large" />` (no props) with real props: `probability`, `favoredFighterName`, `confidenceLow`, `confidenceHigh`, `confident`
  - [x] 3f. Below PredictionBar, render `<PredictionWhy text={prediction?.oneLine} />` — guarded: only when `prediction?.confident !== false`
  - [x] 3g. Below PredictionWhy, render `<CalibrationLine subset={fight.weightClass ?? undefined} realizedRate={calibration?.realizedRate} sampleSize={calibration?.sampleSize} />` — guarded: only when `prediction?.confident !== false`

- [x] Task 4: Update `app/components/templates/FightPageTemplate.test.tsx`
  - [x] 4a. Add `PREDICTION` fixture: `{ probFighterA: 0.65, confident: true, oneLine: "Pereira's striking volume tips the scales.", modelVersion: "1.0.0", calibrationBucket: "0.60-0.70" }`
  - [x] 4b. Add `CALIBRATION` fixture: `{ realizedRate: 0.67, sampleSize: 88 }`
  - [x] 4c. Add `DATA_WITH_PREDICTION: FightPageData` = `{ ...DATA_SCHEDULED, prediction: PREDICTION, calibration: CALIBRATION }`
  - [x] 4d. Add `DATA_NO_CONFIDENT_PICK: FightPageData` = `{ ...DATA_SCHEDULED, prediction: { ...PREDICTION, confident: false }, calibration: CALIBRATION }`
  - [x] 4e. Test: with prediction, PredictionBar aria-label contains "Alex Pereira" and "65%"
  - [x] 4f. Test: with prediction, PredictionWhy text is in the document
  - [x] 4g. Test: with prediction, CalibrationLine text `"Calibration: 67% on Light Heavyweight · n=88"` is in the document
  - [x] 4h. Test: when `confident = false`, `NoConfidentPick` text renders (no PredictionBar img role with probability)
  - [x] 4i. Test: when `confident = false`, `PredictionWhy` does not render
  - [x] 4j. Test: when `confident = false`, `CalibrationLine` does not render
  - [x] 4k. Test: when `calibration` is null, CalibrationLine does not render (no error)
  - [x] 4l. Test: existing `DATA_SCHEDULED` (no prediction) still renders placeholder aria-label `"Prediction coming with the ML rollout."` — regression guard
  - [x] 4m. Axe test passes for `DATA_WITH_PREDICTION`
  - [x] 4n. Axe test passes for `DATA_NO_CONFIDENT_PICK`
  - [x] 4o. Run full test suite — all 549 pre-story tests pass plus new tests (560 total)

### Review Findings

- [x] [Review][Patch] P1: Guard `prediction?.confident !== false` too broad — mounts PredictionWhy/CalibrationLine when `prediction` is null, relying on child null-guards instead of proper JSX gating; fix: `prediction !== null && prediction.confident !== false` [FightPageTemplate.tsx:137-144]
- [x] [Review][Patch] P2: No new tests for prediction/calibration query paths in fight.test.ts — existing happy-path mock queue has only 6 items (calls 7–8 return `[]` silently); `result.prediction` and `result.calibration` never asserted; PREDICTION_ROW / CALIBRATION_ROW fixtures missing [fight.test.ts]
- [x] [Review][Patch] P3: Calibration query uses `fightRow.weightClass ?? ""` fallback — issues spurious `WHERE weight_class = ''` when weightClass is null; gate on `predictionRow && fightRow.weightClass` instead [fight.ts:257]
- [x] [Review][Patch] P4: `parseCalibrationBucket` has no unit tests — 6 failure paths only covered by integration render tests [FightPageTemplate.tsx]
- [x] [Review][Patch] P5: "Favors Fighter B" test only asserts bar aria-label; no assertions on PredictionWhy or CalibrationLine for the Fighter B scenario [FightPageTemplate.test.tsx]
- [x] [Review][Patch] P6: No test for `status="completed"` fight with non-null prediction (real production state, uncovered) [FightPageTemplate.test.tsx]
- [x] [Review][Defer] D1: `calibrationBucket` DB nullability — if schema allows null, `null.split("-")` crashes before spread; verify schema definition — deferred, pre-existing schema concern [fight.ts]
- [x] [Review][Defer] D2: `fighter.fullName` nullability — if `Fighter.fullName` is typed as nullable, null propagates as name string into PredictionBar — deferred, pre-existing type contract [FightPageTemplate.tsx]
- [x] [Review][Defer] D3: Non-deterministic calibration LIMIT 1 when multiple rows share `modelVersion+weightClass` (gender column unused) — deferred, explicitly scoped to Story 4.8 [fight.ts]
- [x] [Review][Defer] D4: `PredictionData.calibrationBucket` leaks raw DB string into public interface; parse at query layer and return `confidenceLow/High` — deferred, design refactor [fight.ts/FightPageTemplate.tsx]
- [x] [Review][Defer] D5: Sequential prediction + calibration queries could be one LEFT JOIN (performance) — deferred, pre-existing sequential pattern [fight.ts]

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
- `PredictionBar` with `confident === false && variant === "large"` -> renders `<NoConfidentPick />` automatically. No extra FightHero logic needed for that branch.
- `PredictionWhy` with no `text` (null/undefined) -> renders `null`. Zero-prop call is safe.
- `CalibrationLine` with falsy `subset`, null `realizedRate`, or `sampleSize <= 0` -> renders `null`. Partial-data calls are safe.

### Current State of Files Being Modified

**`app/lib/db/queries/fight.ts`** — well understood, full content available.
- Exports: `FightPageData`, `FightPageFighter`, `FighterRecord`, `CareerStats`, `getFightPageData()`, sitemap queries.
- `getFightPageData()` runs 6 sequential queries inside one `"use cache"` scope: league, event, fighters (batch), fight, career stats (GROUP BY), records (all completed fights).
- Cache: `cacheTag("events", "predictions", `fight:${eventSlug}:${matchupSlug}`)` + `cacheLife("days")`.
- Now also imports and queries `predictions` and `modelCalibration` from schema.

**`app/components/templates/FightPageTemplate.tsx`** — updated.
- `FightHero` now imports `PredictionWhy` and `CalibrationLine`, has `parseCalibrationBucket` helper, and renders live prediction data.
- `FightPageTemplate` is a pure RSC — no Suspense or client boundaries.

**`app/components/templates/FightPageTemplate.test.tsx`** — updated.
- `DATA_SCHEDULED` now includes `prediction: null, calibration: null`.
- New fixtures: `PREDICTION`, `CALIBRATION`, `DATA_WITH_PREDICTION`, `DATA_NO_CONFIDENT_PICK`.
- 11 new tests added.

### Database Schema

**`predictions` table** (`app/lib/db/schema.ts`):
```
fightId:           uuid — FK to fights.id
probFighterA:      doublePrecision — 0.0-1.0 (DB CHECK constraint)
confidenceBand:    text — categorical: "low" | "medium" | "high"
modelVersion:      text — semver e.g. "1.0.0"
generatedAt:       timestamp with timezone
calibrationBucket: text — probability bin e.g. "0.50-0.55"
confident:         boolean — default true
oneLine:           text | null — <=12-word human readable reason

UNIQUE INDEX: (fight_id, model_version)
```

**`modelCalibration` table**:
```
modelVersion:   text
weightClass:    text — e.g. "Light Heavyweight"
gender:         text — e.g. "men" / "women"
binMin:         doublePrecision
binMax:         doublePrecision
realizedRate:   doublePrecision — fraction 0-1
sampleSize:     integer
```

### Key Implementation Decisions

**Decision 1 — `probFighterA` normalization for PredictionBar**

`probFighterA` = probability that Fighter A (the "slot A" fighter) wins. PredictionBar's `probability` prop must represent the **favored fighter**. Normalization in `FightHero`:

```ts
const probA = prediction?.probFighterA;
const probability = probA !== undefined
  ? (probA >= 0.5 ? probA : 1 - probA)
  : undefined;
const favoredFighterName = probA !== undefined
  ? (probA >= 0.5 ? fighterA.fighter.fullName : fighterB.fighter.fullName)
  : undefined;
```

**Decision 2 — `calibrationBucket` -> `confidenceLow`/`confidenceHigh` parsing**

`calibrationBucket` format is `"lo-hi"` e.g. `"0.50-0.55"`. A `parseCalibrationBucket` helper splits on `"-"` and validates bounds. Returns null if unparseable — PredictionBar simply skips the band overlay.

**Decision 3 — `modelCalibration` gender handling**

Query by `modelVersion + weightClass` only, `LIMIT 1`. Gender-specific calibration deferred to Story 4.8+.

**Decision 4 — Query structure inside `getFightPageData()`**

Two sequential `await db.select()` calls added after the existing 6 queries — consistent with established style in `fight.ts`. Prediction is step 7; calibration (conditional on prediction existing) is step 8.

**Decision 5 — Guard PredictionWhy and CalibrationLine when `confident = false`**

`prediction?.confident !== false` evaluates to `true` when prediction is null (no-prediction case) — components render null safely via their own internal guards. The guard exists specifically to suppress Why/CalibrationLine when `confident=false` alongside NoConfidentPick.

### Scope Guardrails — OUT OF SCOPE for 4.7

- Story 4.8: FightCard inline predictions on event pages
- Story 4.9: Post-fight result-revealed view / outcome marker
- Story 4.10: `NoConfidentPick` with `message="Prediction temporarily unavailable"` variant
- `ProbabilityBadge` in FightHero
- Gender-aware calibration filtering

---

## Dev Agent Record

### Completion Notes

- Implemented in a single session. 560/560 tests pass (549 pre-story + 11 new).
- `fight.ts`: added `PredictionData` + `CalibrationData` interfaces; extended `FightPageData`; added `desc` + `modelCalibration` + `predictions` imports; added steps 7-8 queries; added `"predictions"` cache tag.
- `FightPageTemplate.tsx`: added `parseCalibrationBucket` helper; updated imports; replaced placeholder `<PredictionBar variant="large" />` with real props; added `PredictionWhy` + `CalibrationLine` below bar, guarded by `confident !== false`.
- `FightPageTemplate.test.tsx`: added `prediction: null, calibration: null` to `DATA_SCHEDULED`; added 4 fixtures; added 11 tests covering favored-fighter normalization, PredictionWhy, CalibrationLine, NoConfidentPick, null calibration, axe.
- `fight.test.ts`: updated cacheTag assertion to include `"predictions"`.

### Debug Log

- One test regression on first run: `fight.test.ts` cacheTag assertion expected `["events", "fight:..."]` — updated to `["events", "predictions", "fight:..."]`. All tests green after fix.

---

## File List

- `app/lib/db/queries/fight.ts` (modified)
- `app/lib/db/queries/fight.test.ts` (modified)
- `app/components/templates/FightPageTemplate.tsx` (modified)
- `app/components/templates/FightPageTemplate.test.tsx` (modified)

---

## Change Log

| Date | Change |
|------|--------|
| 2026-09-21 | Story created |
| 2026-09-21 | Implementation complete — 560/560 tests pass; status -> review |
