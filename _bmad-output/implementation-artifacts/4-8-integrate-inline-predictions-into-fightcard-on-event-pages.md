# Story 4.8: Integrate Inline Predictions into FightCard on Event Pages

**Status:** done
**Epic:** 4 — ML Predictions & Trust Layer
**Story Key:** 4-8-integrate-inline-predictions-into-fightcard-on-event-pages

---

## User Story

As a **fan reviewing a card**,
I want **each fight on the event page showing its prediction inline**,
So that **I can scan the whole card at a glance without clicking into each fight** (Journey 4: Jake).

---

## Acceptance Criteria

**AC1 — Prediction rendered inline on FightCard (fight has a prediction row)**
Given a fight on an event page has a `predictions` row in the database
When I navigate to `/[league]/event/[date-slug]`
Then that fight's `FightCard` renders `<PredictionBar variant="inline">` with `probability`/`favoredFighterName` derived from `probFighterA` (favored = higher-probability side, matching the normalization already used in `FightHero`)

**AC2 — PredictionWhy renders beneath the inline bar**
Given the prediction has a non-null `oneLine` and `confident !== false`
Then `<PredictionWhy>` renders that `oneLine` text (≤12 words) beneath the bar on the card

**AC3 — Low-confidence prediction: bar still renders, PredictionWhy suppressed**
Given the prediction row has `confident = false`
Then the inline `PredictionBar` still renders with its fill (the `variant === "large"` → `NoConfidentPick` swap in `PredictionBar` does **not** apply to `inline` — this is existing, tested behavior, not new logic)
And `PredictionWhy` does **not** render

**AC4 — No prediction exists yet → graceful placeholder (regression, no new code)**
Given no `predictions` row exists for a fight (e.g. a distant future event, or ML hasn't run)
Then `FightCard` renders exactly as it does today: `<PredictionBar variant="inline" />` with no props → placeholder aria-label `"Prediction coming with the ML rollout."`
And no synchronous ML service call is made

**AC5 — Clicking through surfaces the full prediction (no regression)**
Given a `FightCard` with a rendered prediction
When I click "View fight →"
Then the fight page (Story 4.7) shows the full `PredictionBar` + `PredictionWhy` + `CalibrationLine` — already implemented; this AC is a regression guard, not new work

**AC6 — Cache tag added for predictions**
Given `getEventPageData()` is extended to query predictions
Then `cacheTag("predictions")` is added alongside the existing `"events"` and `"event:..."` tags (parity with `fight.ts`'s Story 4.7 pattern) so predictions can be invalidated independently of event data

**AC7 — Carry-forward fix: gender-aware calibration lookup (deferred from 4.7, explicitly scoped here)**
Given `modelCalibration` rows are now written per `(model_version, weight_class, gender)` and a weight class can have both a men's and women's bucket at the same `(model_version, weight_class)` pair
When `getFightPageData()` (`app/lib/db/queries/fight.ts`) queries `modelCalibration` for the `CalibrationLine` on the fight page
Then the query also filters on `gender`, derived from the fight's `weightClass` the same way `ml_service` already does it (`"women"` if `weightClass` contains `"Women's"`, else `"men"`) — removing the non-deterministic `LIMIT 1` behavior flagged in 4.7's code review (deferred-work.md, item scoped to "Story 4.8")
Note: this AC touches `fight.ts` (FightHero's calibration lookup), **not** the new FightCard code — `FightCard` does not use `CalibrationLine` at all (see Dev Notes → UX anatomy)

**AC8 — No regression**
Given the full test suite before this story runs 575 tests (per Story 4.7's final commit)
When all story changes are applied
Then 575 + N tests pass (N = new tests added by this story)

---

## Tasks / Subtasks

- [x] **Task 1 (AC7):** Fix non-deterministic calibration lookup in `app/lib/db/queries/fight.ts`
  - [x] 1a. Add a small pure helper (co-located in `fight.ts`, exported for testing): `deriveGenderFromWeightClass(weightClass: string | null | undefined): "men" | "women"` → `weightClass?.includes("Women's") ? "women" : "men"`. Mirrors the exact convention already used in `packages/ml-service/ml_service/{models/predictor.py, routers/predict.py, routers/webhooks.py, training/{calibrate,train}.py}` (`"women" if "Women's" in weight_class else "men"`) — do not invent a different rule.
  - [x] 1b. In the calibration query (fight.ts:250-261), add `eq(modelCalibration.gender, deriveGenderFromWeightClass(fightRow.weightClass))` to the existing `and(...)` conditions.
  - [x] 1c. Update the code comment at fight.ts:248 (currently "Gender column not used in 4.7 — take first match for weight class (Story 4.8 refines).") to reflect the fix.
  - [x] 1d. Add unit tests for `deriveGenderFromWeightClass` directly in `fight.test.ts`: `"Women's Strawweight"` → `"women"`, `"Lightweight"` → `"men"`, `null`/`undefined` → `"men"` (existing `FIGHT.weightClass` fixture is `"Light Heavyweight"`, already covered by the existing "men" path — no fixture change needed for existing tests).
  - [x] 1e. Note: the `CALIBRATION_ROW` test fixture already has `gender: "men"` (schema requires it, `fight.test.ts:133`) — no fixture change needed. The mocked query chain (`where: vi.fn(() => chain)`) does not filter by predicate, so existing tests will keep passing mechanically; the real correctness guard is the `deriveGenderFromWeightClass` unit test in 1d, not a query-assertion test.

- [x] **Task 2 (AC1, AC6):** Extend `app/lib/db/queries/events.ts` to batch-fetch predictions for all fights on an event
  - [x] 2a. Import `predictions` from `@/app/lib/db/schema` and `type { PredictionData }` from `@/app/lib/db/queries/fight` (reuse — do not redefine the interface).
  - [x] 2b. Add `prediction: PredictionData | null` to the `EventFight` interface.
  - [x] 2c. After step 3 (`fightRows` resolved, non-empty), batch-query **all** predictions for the event in one round trip: `db.select().from(predictions).where(inArray(predictions.fightId, fightRows.map(f => f.id)))`. Do **not** issue one query per fight (N+1) — this mirrors the existing batch-fetch pattern already used for fighters in this same function (`inArray(fighters.id, fighterIds)`, events.ts:85).
  - [x] 2d. Reduce to the latest prediction per `fightId` in JS: build a `Map<string, typeof predictions.$inferSelect>` keeping the row with the greatest `generatedAt` per `fightId` (a fight can have rows for more than one `model_version`, per the `(fight_id, model_version)` UNIQUE index). This mirrors the JS-side reduction style already used in this codebase (`fight.ts`'s `computeRecord` over `completedFightRows`).
  - [x] 2e. When building `enrichedFights`, map each fight's prediction row (if any) to `PredictionData` shape (same field mapping as `fight.ts`'s `getFightPageData` return: `probFighterA`, `confident`, `oneLine`, `modelVersion`, `calibrationBucket`) or `null`.
  - [x] 2f. Add `"predictions"` to the existing `cacheTag("events", `event:${slug}`)` call → `cacheTag("events", "predictions", `event:${slug}`)`.
  - [x] 2g. Skip the predictions query entirely when `fightRows.length === 0` (consistent with the existing early return for the no-fights case).

- [x] **Task 3:** Extract shared `deriveFavoredFighter` helper, refactor `FightHero` to use it
  - [x] 3a. New file `app/lib/utils/deriveFavoredFighter.ts`.
  - [x] 3b. Refactor `FightHero` in `app/components/templates/FightPageTemplate.tsx` to call `deriveFavoredFighter(...)`. Behavior-preserving — all pre-existing FightPageTemplate tests pass unchanged.
  - [x] 3c. Add `app/lib/utils/deriveFavoredFighter.test.ts`.

- [x] **Task 4 (AC1, AC2, AC3, AC4):** Add prediction props to `FightCard` (`app/components/composite/FightCard.tsx`)
  - [x] 4a. Added `FightCardPrediction` interface + `prediction?: FightCardPrediction | null` prop.
  - [x] 4b. Imported `PredictionWhy`.
  - [x] 4c. Replaced placeholder with real props (undefined when no prediction → identical placeholder behavior, AC4).
  - [x] 4d. `PredictionWhy` guarded with `prediction && prediction.confident !== false`.
  - [x] 4e. No `ProbabilityBadge`/`CalibrationLine` added.
  - [x] 4f. `FightCardSkeleton` unchanged.

- [x] **Task 5 (AC1, AC2, AC3):** Wire prediction data through `EventPageTemplate.tsx`
  - [x] 5a. Imported `deriveFavoredFighter`.
  - [x] 5b. Computed `predictionProp` per fight in the `fights.map(...)` block.
  - [x] 5c. Passed `prediction={predictionProp}` to `<FightCard ... />`.

- [x] **Task 6:** Tests
  - [x] 6a. `fight.test.ts`: `deriveGenderFromWeightClass` unit tests added.
  - [x] 6b. `events.test.ts`: `PREDICTION_ROW`/`PREDICTION_ROW_OLDER` fixtures + 5 new tests (maps prediction, latest-wins, null when none, batch-not-N+1 with 2 fights, cacheTag).
  - [x] 6c. `FightCard.test.tsx`: 5 new tests (favors A, favors B, PredictionWhy renders, PredictionWhy suppressed on low confidence + bar still fills, axe with prediction).
  - [x] 6d. `EventPageTemplate.test.tsx`: `DATA_WITH_PREDICTION` fixture + 2 new tests (placeholder regression, normalized prediction flow-through).
  - [x] 6e. `app/lib/utils/deriveFavoredFighter.test.ts` added (3 tests).
  - [x] 6f. Full suite run — see Dev Agent Record for final count.

### Review Findings

- [x] [Review][Decision] `deriveGenderFromWeightClass` brittle exact-case/punctuation substring match silently misclassifies gender on any casing or apostrophe-glyph drift (e.g. `"WOMEN'S STRAWWEIGHT"`, a curly `’` apostrophe, or a differently-worded source feed), which then makes the new gender-filtered calibration `eq` fail to match and `calibrationRow` silently becomes `undefined` with no error/warning/fallback — a real women's-fight calibration band goes missing on the fight page. **Decision:** normalize weight-class strings once at the ingest layer (not a TS-only or duplicated-per-language patch) — deferred as its own follow-up story; reason: needs its own ingest-normalization story (spans the ingest worker plus both TS and Python consumers, too large for a review-cycle patch). [app/lib/db/queries/fight.ts:126-130]
- [x] [Review][Patch] Non-deterministic tiebreak when two `predictions` rows share an identical `generatedAt` (realistic for a batch backfill/re-run stamping one wall-clock time) — the `events.ts` JS-side latest-prediction reduction has no secondary sort key and the underlying query has no `.orderBy()`, so the "latest" pick is whichever row Postgres happens to return first; also diverges from `fight.ts`'s SQL-based `.orderBy(desc(generatedAt)).limit(1)` approach for the same "latest prediction" concept. **Fixed:** added `.orderBy(desc(predictions.generatedAt), desc(predictions.id))` to the batch query; reduction now takes the first row seen per `fightId` (correct given DB ordering) instead of comparing `>`. [app/lib/db/queries/events.ts:94-110]
- [x] [Review][Patch] Calibration lookup still returns an arbitrary bucket's `realizedRate`/`sampleSize` when a weight class has more than one probability bucket for the same `(modelVersion, weightClass, gender)` — the normal case per the schema ("one row per ... × probability bin") — because the query filters on `modelVersion`/`weightClass`/`gender` only, with no predicate on `binMin`/`binMax` against the fight's actual predicted probability. AC7's claim of "removing the non-deterministic LIMIT 1 behavior" only removed the gender axis of non-determinism, not the bucket axis. **Fixed:** query now fetches the (small) candidate set for `modelVersion`+`weightClass`+`gender` and picks the containing bucket in JS via a new `isInCalibrationBucket` helper, mirroring `ml_service`'s `calibrate.py` boundary rule exactly (`[binMin, binMax)`, inclusive top bucket). [app/lib/db/queries/fight.ts:250-273]
- [x] [Review][Patch] No axe/accessibility test for the new `confident: false` render path on `FightCard` — bar-with-fill-but-no-`PredictionWhy` is a structurally different DOM state introduced by this diff and has no a11y coverage of its own (only the confident + `oneLine` combination is axe-tested). **Fixed:** added an axe test for the `confident: false` state. [app/components/composite/FightCard.test.tsx]
- [x] [Review][Defer] Test-quality gap: the "batch-fetches predictions for multiple fights in exactly one query" test proves call count/shape only — the mock chain ignores `.where()`/`inArray` predicates entirely, so it doesn't prove the query actually filters by fight ID rather than returning all rows regardless of which fight they belong to. Pre-existing limitation of the mock-chain testing strategy used throughout the query-layer test suite, not unique to this diff. [app/lib/db/queries/events.test.ts] — deferred, pre-existing
- [x] [Review][Defer] `deriveFavoredFighter`'s `probFighterA >= 0.5` tie-break always "favors" fighter A on an exact 50% coin-flip prediction, rendering confident-sounding copy ("BrawlIQ favors X with 50% probability.") for a pick that is, by definition, not a pick. Inherited unchanged from Story 4.6/4.7's already-shipped `>=0.5` semantics — this story's Dev Notes explicitly preserved it ("matches existing `>=` semantics in FightHero"), not introduced here. [app/lib/utils/deriveFavoredFighter.ts] — deferred, pre-existing

---

## Dev Notes

### Context from Stories 4.6/4.7 — Components Available (do not re-implement)

| Component | Path | Key props |
|-----------|------|-----------|
| `PredictionBar` | `@/app/components/atomic/PredictionBar` | `probability?`, `favoredFighterName?`, `confidenceLow?`, `confidenceHigh?`, `confident?`, `variant` |
| `PredictionWhy` | `@/app/components/atomic/PredictionWhy` | `text?`, `isLoading?` |

**Critical behavior — do not re-implement or "fix":** `PredictionBar`'s `confident === false` → `NoConfidentPick` swap is gated on `variant === "large"` only (`PredictionBar.tsx:43`). For `variant === "inline"` (used by `FightCard`), the bar **always** renders its fill, even when `confident === false`. This is intentional, already-shipped behavior (4.7's dev notes explicitly call this out) — the only thing this story suppresses on low confidence is `PredictionWhy`.

`CalibrationLine` and `ProbabilityBadge` are **not used in 4.8** — `ProbabilityBadge` remains reserved for a future story (4.7's dev notes flagged it as "for the FightCard inline variant," but the actual UX spec anatomy for `FightCard` does not include it — go with the UX spec, not the stale note).

### Current State of Files Being Modified

**`app/lib/db/queries/events.ts`** — well understood, full content available (98 lines).
- `getEventPageData()` runs 4 sequential/batch queries: league → event → fights (ordered by `boutOrder`) → fighters (batch via `inArray`).
- Cache: `cacheTag("events", `event:${slug}`)` + `cacheLife("days")`.
- Returns early with `{ event, fights: [], league }` when there are no fights — **the new predictions query must respect this early return** (don't add a 5th query that never runs when `fightRows.length === 0`).

**`app/lib/db/queries/fight.ts`** — well understood (Story 4.7 built this; full content available).
- Step 8 (calibration query, lines 247-261) is the exact target of AC7/Task 1. The code comment at line 248 already says "(Story 4.8 refines)" — this is not new scope, it's the planned continuation.
- `PredictionData` interface (lines 42-48) is reused by Task 2 — **import it, do not redefine** an equivalent shape in `events.ts`.

**`app/components/composite/FightCard.tsx`** — well understood, full content available (137 lines).
- Line 104-105 currently has a literal comment `{/* Prediction placeholder — Epic 4 fills this in */}` immediately above the placeholder `<PredictionBar variant="inline" />` — this is the exact line this story replaces.
- `FightCardSkeleton` (lines 118-136) already renders `<PredictionBarSkeleton variant="inline" />` — untouched by this story.

**`app/components/templates/EventPageTemplate.tsx`** — well understood, full content available (123 lines).
- `fights.map((ef) => ...)` (lines 55-93) is where the existing `resultProp` derivation already happens (same pattern to follow for `predictionProp`) and where `<FightCard>` is invoked (line 73).

**`app/components/templates/FightPageTemplate.tsx`** — touched only for the Task 3 refactor (extracting `deriveFavoredFighter`). Read the current `FightHero` function (lines 35-140) before touching it — the probability/favored-name derivation is at lines 106-121, interleaved with the `parseCalibrationBucket` spread (line 123). Only replace the two derivation blocks; leave the calibration-bucket spread and the `PredictionWhy`/`CalibrationLine` guards (lines 125-134) untouched.

### Database Schema (no migrations needed — both tables already exist)

**`predictions` table** (`app/lib/db/schema.ts:182-209`): `fightId`, `probFighterA` (0-1, CHECK constraint), `confidenceBand`, `modelVersion`, `generatedAt`, `calibrationBucket`, `confident` (default `true`), `oneLine` (nullable). `UNIQUE(fight_id, model_version)`.

**`modelCalibration` table** (`app/lib/db/schema.ts:250-269`): `modelVersion`, `weightClass`, `gender` (`"men"` | `"women"`, **not** `"m"`/`"f"` — do not confuse with `fighters-directory.ts`'s `gender?: "m" | "f"` filter param, which is a different, unrelated convention for a different query), `binMin`, `binMax`, `predictedMean`, `realizedRate`, `sampleSize`.

### Key Implementation Decisions

**Decision 1 — Reuse `probFighterA` normalization via extracted helper, not a second inline copy.** Story 4.7 hardcoded the favored-fighter ternary directly in `FightHero`. This story needs the identical derivation for `FightCard`. Rather than copy-pasting it a second time (which is exactly the kind of duplication 4.7's own code review flagged for `parseCalibrationBucket`), extract it once (Task 3) and use it in both places.

**Decision 2 — No calibration data on `FightCard`.** The UX spec's `FightCard` anatomy (`component-strategy.md`) does not include a calibration line — only the inline bar + one-line why. Do not query or thread `modelCalibration` data through `events.ts`; that would be unused work.

**Decision 3 — Batch, don't N+1, the predictions query in `events.ts`.** An event can have 10-15 fights. Follow the same batching discipline already established for fighters in this exact function (`inArray(fighters.id, fighterIds)`, events.ts:84-85) — one predictions query for the whole event, reduced to latest-per-fight in JS.

**Decision 4 — AC7's gender fix lives in `fight.ts`, not `events.ts`.** This surprised the story author on first pass: Story 4.7's code review explicitly deferred the gender-disambiguation fix "to Story 4.8," but the fix target is `fight.ts`'s *existing* calibration query (used by `FightHero`) — `FightCard` (this story's main deliverable) never queries `modelCalibration` at all. Both belong in this story because the carry-forward note named "Story 4.8" as the fix point, not because they share code.

### Scope Guardrails — OUT OF SCOPE for 4.8

- Story 4.9: post-fight result-revealed view / outcome marker on `FightCard` or the event roll-up ("BrawlIQ went 7/12...")
- Story 4.10: `NoConfidentPick`-style "temporarily unavailable" messaging for ML-service-down states on event pages
- `ProbabilityBadge` anywhere (reserved, unused by any shipped UX spec anatomy yet)
- `calibrationBucket` leaking into a public interface (`PredictionData.calibrationBucket: string` — pre-existing design concern from 4.7, still deferred, not a 4.8 fix)
- Changing `PredictionBar`'s `confident`/`variant` contract — the inline-variant "always show fill" behavior is intentional and must not change

---

## References

- [Source: _bmad-output/planning-artifacts/epics.md#Story-4.8] Story AC
- [Source: _bmad-output/planning-artifacts/ux-design-specification/component-strategy.md] FightCard anatomy (UX-DR21)
- [Source: _bmad-output/implementation-artifacts/4-7-integrate-predictions-into-fighthero-on-fight-pages.md] Direct predecessor — normalization pattern, guard pattern, deferred D3/D4 items
- [Source: _bmad-output/implementation-artifacts/deferred-work.md] D3 (gender-aware calibration, scoped to 4.8), D4 (calibrationBucket leak, deferred further)
- [Source: app/lib/db/queries/fight.ts] `PredictionData`/`CalibrationData` interfaces, calibration query to fix
- [Source: app/lib/db/queries/events.ts] `getEventPageData`, batch-fetch pattern to mirror
- [Source: app/components/composite/FightCard.tsx] Placeholder to replace
- [Source: app/components/templates/EventPageTemplate.tsx] `FightCard` call site
- [Source: app/components/templates/FightPageTemplate.tsx] `FightHero` — refactor target for `deriveFavoredFighter`
- [Source: app/lib/db/queries/fighters-directory.ts:64-69] Existing (unrelated) `"m"/"f"` gender-filter convention — do not confuse with `modelCalibration.gender`'s `"men"/"women"` values
- [Source: packages/ml-service/ml_service/training/calibrate.py:166, training/train.py:284, routers/predict.py:117, routers/webhooks.py:58, models/predictor.py:343] Canonical `gender = "women" if "Women's" in weight_class else "men"` derivation to mirror in TS

---

## Dev Agent Record

### Agent Model Used

Claude Sonnet 5 (claude-sonnet-5)

### Debug Log References

- `events.test.ts`'s pre-existing "event with fights" tests needed an extra `[]` push (5th queue pop) once the predictions batch-query was added; updated fixtures accordingly — no production-code issue, just queue-length parity.
- Existing "calls cacheTag with 'events' and the event-specific tag" test in `events.test.ts` needed its expected args updated to include `"predictions"` (Task 2f changed the tag list) — this is the same kind of update 4.7 made to `fight.test.ts`'s cacheTag assertion.

### Completion Notes List

- All 6 tasks complete. 594/594 tests pass (575 pre-story baseline + 19 new).
- `fight.ts`: added exported `deriveGenderFromWeightClass` helper; calibration query (Step 8) now filters on `gender` in addition to `modelVersion`/`weightClass`, resolving the 4.7-deferred non-determinism (AC7).
- `events.ts`: `EventFight` gained `prediction: PredictionData | null` (reusing `fight.ts`'s interface); added a batch `inArray(predictions.fightId, ...)` query (one round trip regardless of card size) reduced to latest-per-fight in JS; `cacheTag` now includes `"predictions"`.
- New `app/lib/utils/deriveFavoredFighter.ts` — extracted from `FightHero`'s inline ternary (no behavior change) and reused in `EventPageTemplate`.
- `FightCard.tsx`: added `FightCardPrediction` prop type; wired `PredictionBar`'s `probability`/`favoredFighterName`/`confident` and a `PredictionWhy` beneath it, guarded by `prediction && prediction.confident !== false` (mirrors the 4.7 P1 fix pattern). No prediction prop → byte-identical placeholder behavior to before this story.
- `EventPageTemplate.tsx`: derives `predictionProp` per fight via `deriveFavoredFighter` and passes it through to `FightCard`.
- Ran `npm run test`, `npm run typecheck`, `npm run lint`, `npm run format:check` — all clean (formatted 3 touched files that had pre-existing-style prettier drift unrelated to logic).
- `npm run build` fails at the sitemap page-data-collection step with `ENOTFOUND db.*.supabase.co` — this sandbox has no network egress to the live Supabase DB. The compile and TypeScript phases of the build both completed successfully before that point; this is an environment limitation (no DB reachable), not a defect introduced by this story. Recommend verifying `next build` in an environment with DB connectivity before deploy.

### File List

- `app/lib/db/queries/fight.ts` (modified — `deriveGenderFromWeightClass` + `isInCalibrationBucket` helpers, gender+bucket-filtered calibration lookup)
- `app/lib/db/queries/fight.test.ts` (modified — `deriveGenderFromWeightClass`/`isInCalibrationBucket` unit tests, multi-bucket disambiguation regression test)
- `app/lib/db/queries/events.ts` (modified — batch predictions query with deterministic `orderBy` tiebreak, `EventFight.prediction`, `"predictions"` cache tag)
- `app/lib/db/queries/events.test.ts` (modified — prediction fixtures + tiebreak regression tests, updated cacheTag assertion)
- `app/lib/utils/deriveFavoredFighter.ts` (new)
- `app/lib/utils/deriveFavoredFighter.test.ts` (new)
- `app/components/templates/FightPageTemplate.tsx` (modified — `FightHero` refactored to use `deriveFavoredFighter`)
- `app/components/composite/FightCard.tsx` (modified — `prediction` prop, `PredictionBar`/`PredictionWhy` wiring)
- `app/components/composite/FightCard.test.tsx` (modified — new tests including low-confidence axe coverage)
- `app/components/templates/EventPageTemplate.tsx` (modified — `predictionProp` derivation, passed to `FightCard`)
- `app/components/templates/EventPageTemplate.test.tsx` (modified — prediction fixture + 2 new tests)

---

## Change Log

| Date | Change |
|------|--------|
| 2026-09-24 | Story created |
| 2026-09-24 | Implementation complete — 594/594 tests pass (575 + 19 new); status → review |
| 2026-09-29 | Code review (3-layer: Blind Hunter, Edge Case Hunter, Acceptance Auditor) — 1 decision-needed (deferred: gender-derivation brittleness needs its own ingest-normalization story), 3 patches applied (prediction tiebreak determinism, calibration bucket matching, missing axe test), 2 deferred (pre-existing, not caused by this diff), 5 dismissed (blind-spot artifacts refuted by fuller context). 602/602 tests pass (594 + 8 new); status → done |
