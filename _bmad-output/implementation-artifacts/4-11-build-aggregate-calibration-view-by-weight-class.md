# Story 4.11: Build Aggregate Calibration View by Weight Class

**Status:** done
**Epic:** 4 — ML Predictions & Trust Layer
**Story Key:** 4-11-build-aggregate-calibration-view-by-weight-class

---

## User Story

As a **fan returning over weeks**,
I want **a page showing how accurate BrawlIQ's predictions have actually been, broken down by weight class**,
So that **I can build real calibration intuition in the model rather than trusting it blindly** (Journey 4 mechanics; carved out of Story 4.9's original scope).

---

## Scope Note — read before starting

This story's AC did not exist in `epics.md` until this story was created. Story 4.9 originally bundled this work ("the calibration view aggregates these across cards and surfaces the running accuracy by weight class"), but was carved out during 4.9 because **zero page, route, component, or UX spec existed for it anywhere in the repo** — confirmed again by fresh search before writing this story. **No formal UX design pass was run for this story** (Calvin's call, 2026-09-30) — the AC below and the design choices in Dev Notes were synthesized directly from existing, already-shipped conventions (the `CalibrationLine` component, the `/[league]/event` directory-page pattern, Story 4.9's grading semantics) rather than a fresh design. Flagged explicitly so this isn't mistaken for a UX-spec-backed story like 4.6-4.10 were.

**This is "running production accuracy," not the training-time backtest.** `model_calibration` (written by the offline `ml_service.training.calibrate` script, Story 4.3.c) is a **static, retrain-cadence** number — it only changes every ~2 weeks per `docs/runbook/model-retraining.md`. This story computes something different: a **live** count from `predictions` + `prediction_outcomes`, using the exact same grading predicate Story 4.9 already built (`isPredictionGraded`) — "of the predictions BrawlIQ has actually made and that have since been decided, how many were right." These are two legitimately different numbers; do not conflate them or swap one query for the other.

---

## Acceptance Criteria

**AC1 — New page at `/[league]/calibration`**
Given graded predictions exist across completed fights for a league (Story 4.9's grading predicate: `confident !== false`, decisive outcome, `predictions.generatedAt < prediction_outcomes.completedAt`)
When I navigate to `/[league]/calibration`
Then the page renders an overall tally in the header: `"BrawlIQ has gone {correct}/{graded} overall"` — computed live from `predictions`/`prediction_outcomes`, **not** read from `model_calibration`
And a `CalibrationLine` (UX-DR12) row renders for each distinct `fights.weightClass` value that has at least one graded prediction, using that weight class's live correct/graded counts as `realizedRate`/`sampleSize`
And a weight class with zero graded predictions renders no row (the component's existing "Absent" state, `sampleSize <= 0` → `null` — no new logic)
And a weight class with fewer than 20 graded predictions shows the component's existing "Low-data" treatment unchanged (opacity + "(low data)" suffix — `CalibrationLine.tsx`'s existing `LOW_DATA_THRESHOLD`)
And `"Strawweight"` and `"Women's Strawweight"` are always distinct rows — `fights.weightClass` already stores the gender-qualified label (confirmed: `deriveGenderFromWeightClass` checks `.includes("Women's")` against this same column), so grouping by the raw string is sufficient; no join to `model_calibration` or its separate `gender` column is needed
And rows are sorted alphabetically by weight class label for a stable, deterministic order
And the page is scoped per league via the `[league]` route param, consistent with every other canonical route

**AC2 — Graceful empty state**
Given a league has zero graded predictions anywhere (e.g. before enough fights have completed, or a brand-new league)
When I navigate to `/[league]/calibration`
Then the page renders a calm empty-state message (matching the existing "No fights have been announced yet." voice/style) instead of a blank page, an error, or a zero-value tally

**AC3 — Discovery link from the event page roll-up**
Given an event page renders the Story 4.9 "BrawlIQ went X/Y on this card" roll-up
When at least one fight on that card was graded (i.e. the roll-up is showing)
Then a small tertiary link "See full accuracy →" appears next to the roll-up, linking to `/${league.slug}/calibration`
And this is the **only** change permitted to `EventPageTemplate.tsx` — no other Story 4.9 behavior is touched

**AC4 — Query layer follows established conventions**
Given this codebase's existing query-layer patterns (`fight.ts`, `events.ts`)
When `getCalibrationPageData(leagueSlug)` is implemented in a new `app/lib/db/queries/calibration.ts`
Then it is a `"use cache"` function tagged `cacheTag("events", "predictions")` with `cacheLife("days")`, matching every other query in this codebase
And predictions and outcomes are batch-fetched (one query each across all of the league's completed fights), not queried per-fight
And the "latest prediction per fight" reduction reuses the exact `events.ts` pattern (`ORDER BY generatedAt DESC, id DESC`, first-seen-per-fightId wins)
And the graded/won computation reuses the shared `isPredictionGraded`/`deriveFavoredWon` helpers from `app/lib/utils/deriveFavoredFighter.ts` verbatim — this story does not re-derive that logic

**AC5 — Accessibility and no regression**
Given the full test suite before this story (last recorded: 670/670 TS tests, sprint-status.yaml 2026-09-30)
When all story changes are applied
Then 670 + N TS tests pass, with no regressions
And the new page (both the populated and empty-state renders) passes axe-core with no violations, matching every other Epic 4 story's accessibility gate

---

## Tasks / Subtasks

- [x] **Task 1 (AC1, AC4):** Create `app/lib/db/queries/calibration.ts`
  - [x] 1a. `export interface CalibrationBucket { weightClass: string; correct: number; graded: number; }` and `export interface CalibrationPageData { overallCorrect: number; overallGraded: number; buckets: CalibrationBucket[]; }`.
  - [x] 1b. `export async function getCalibrationPageData(leagueSlug: string): Promise<CalibrationPageData | null>` — `"use cache"`, `cacheTag("events", "predictions")`, `cacheLife("days")`.
  - [x] 1c. Resolve league by slug (mirror `fight.ts`/`events.ts` step 1 exactly); return `null` if not found (caller does `notFound()`).
  - [x] 1d. Query all `fights` where `leagueId = leagueRow.id AND status = 'completed'` (select `id`, `weightClass`, `fighterAId`, `fighterBId`). If zero rows, return `{ overallCorrect: 0, overallGraded: 0, buckets: [] }` immediately (skip the remaining queries).
  - [x] 1e. Batch-fetch `predictions` where `fightId IN (...)`, `ORDER BY generatedAt DESC, id DESC`; reduce to latest-per-fight via a `Map`, mirroring `events.ts`'s existing reduction.
  - [x] 1f. Batch-fetch `predictionOutcomes` where `fightId IN (...)` (no reduction needed — UNIQUE per fight).
  - [x] 1g. For each fight: `isPredictionGraded(prediction, outcome)` gates counting; `deriveFavoredWon(...)` determines correctness. Accumulated into `overallGraded`/`overallCorrect` regardless of `weightClass`; per-bucket only when `weightClass` is non-null.
  - [x] 1h. Grouped in a `Map<string, {correct, graded}>` keyed by the raw `weightClass` string — `deriveGenderFromWeightClass` not imported.
  - [x] 1i. Converted to sorted (`localeCompare`) `CalibrationBucket[]`. 9/9 new tests pass (`calibration.test.ts`), `npm run typecheck` clean.

- [x] **Task 2 (AC1, AC2, AC5):** Create `app/components/templates/CalibrationPageTemplate.tsx` + test
  - [x] 2a. `export interface CalibrationPageTemplateProps { data: CalibrationPageData; league: string; className?: string; }`. `league` is consumed via the header section's `aria-label` (`"{LEAGUE} prediction accuracy"`) rather than left as a dead prop.
  - [x] 2b. Header section: `<h1>` "How BrawlIQ Predictions Have Performed", and when `data.overallGraded > 0`, a mono paragraph `BrawlIQ has gone {overallCorrect}/{overallGraded} overall` (same Tailwind classes as `EventPageTemplate.tsx`'s roll-up paragraph).
  - [x] 2c. Empty-state paragraph `"BrawlIQ hasn't graded any predictions yet."` when `data.overallGraded === 0`.
  - [x] 2d. One `<CalibrationLine>` per bucket in a `role="list"` — reused verbatim.
  - [x] 2e. `CalibrationPageTemplateSkeleton` export, matching sibling skeleton pattern.
  - [x] 2f. 10 new tests: h1, tally, per-bucket rows (sorted), low-data suffix, list role, empty state (message + no tally/rows/list), axe for both populated and empty states. All pass; typecheck/lint clean.

- [x] **Task 3 (AC1, AC2):** Create the route — `app/[league]/calibration/page.tsx` + `loading.tsx`
  - [x] 3a. Followed the `/[league]/fight/[eventSlug]/[matchupSlug]/page.tsx` shape more closely than the directory-listing page (template-component based, `React cache()`-wrapped query call shared between `generateMetadata` and the page body) — `params: Promise<{ league: string }>`, `generateMetadata` (title, description, canonical, OG/twitter), `notFound()` when `getCalibrationPageData` returns `null`.
  - [x] 3b. No `generateStaticParams` — matches the `cacheComponents: true` constraint from Story 1.10.
  - [x] 3c. `loading.tsx` renders `<CalibrationPageTemplateSkeleton />` inside a `<main className="bg-bg mx-auto max-w-2xl px-4 py-8">` wrapper (matches the fight page's `max-w-2xl`, since this page is a single narrow column like the fight page, not a card grid like the event directory).
  - [x] 3d. No sitemap changes. typecheck/lint clean.

- [x] **Task 4 (AC3):** Add the discovery link to `app/components/templates/EventPageTemplate.tsx`
  - [x] 4a. Added the link inside the existing roll-up tally paragraph (same `<p>`, not a sibling — simpler markup, still one line visually): `<Link href={\`/${league.slug}/calibration\`}>See full accuracy →</Link>`.
  - [x] 4b. Extended the existing "renders the correct fraction for a mix of graded and ungraded fights" test with a link-presence assertion (no new fixture needed), and added one new test asserting the link is absent, reusing the already-existing `DATA_WITH_PREDICTION` fixture (zero graded fights) — no new fixtures added, per the task's constraint.
  - [x] 4c. No other changes to this file. 20/20 tests pass (18 pre-existing + 2 new/extended); typecheck/lint clean.

- [x] **Task 5 (AC5):** Full regression pass — `npm test`, `npm run lint`, `npm run typecheck`, `npm run format:check`. Confirmed final count in Dev Agent Record.

### Review Findings

- [x] [Review][Patch] `generateMetadata()` in `app/[league]/calibration/page.tsx` never called `getCachedCalibrationPageData` and unconditionally built full title/description/canonical/OG metadata from the raw league slug alone — an invalid league slug got fully indexable metadata for a page that then 404s on render. Fixed: `generateMetadata` now calls the cached query (no extra query cost, `cache()`-deduped with the page body) and returns `{ title: "Not Found — BrawlIQ" }` when `!data`, matching the fight page's established precedent. [app/[league]/calibration/page.tsx]
- [x] [Review][Patch] `CalibrationPageTemplate.tsx`'s `realizedRate={bucket.graded > 0 ? bucket.correct / bucket.graded : null}` guarded against an unreachable `bucket.graded === 0` case. Simplified to `bucket.correct / bucket.graded` directly. [app/components/templates/CalibrationPageTemplate.tsx]
- [x] [Review][Patch] No UI handling or test for the reachable state where `overallGraded > 0` but `buckets.length === 0` (a graded fight with `weightClass === null`). Added a note — `"No graded predictions have a recorded weight class yet."` — rendered when `overallGraded > 0 && buckets.length === 0`, plus a new test. [app/components/templates/CalibrationPageTemplate.tsx, app/components/templates/CalibrationPageTemplate.test.tsx]

- [x] [Review][Defer] The new `"See full accuracy →"` link bakes a decorative arrow glyph into its accessible name (a screen reader speaks "right-pointing arrow" aloud) — but this exact pattern (`"View fight →"`) already exists, unchanged, elsewhere in the same file. Fixing only the new link would be an inconsistent partial fix; a real fix should cover both in one pass (`aria-hidden` the glyph, keep it out of the accessible name). [app/components/templates/EventPageTemplate.tsx] — deferred, pre-existing convention, fix both together in a future a11y-hygiene pass
- [x] [Review][Defer] The page has no visible "last updated" / freshness indicator despite `cacheLife("days")`, so "how accurate have we actually been" numbers can silently lag up to a day behind newly graded results. Consistent with every other query's caching TTL in this codebase (not a regression), but Story 4.10 established a "Prediction last updated Xh ago" kicker precedent for exactly this kind of staleness concern — worth considering here too, just not specified in this story's AC. [app/components/templates/CalibrationPageTemplate.tsx] — deferred, enhancement not in scope
- [x] [Review][Defer] No `error.tsx` route-local error boundary for the new `/[league]/calibration` route — if `getCalibrationPageData`'s DB calls throw, there's nothing route-specific to degrade gracefully. No other route in this codebase has one either (systemic gap, not unique to this diff) — worth a cross-cutting follow-up rather than a one-off fix here. [app/[league]/calibration/] — deferred, pre-existing systemic gap

### Dismissed (refuted on verification)

- `React cache()` wrapping a `"use cache"` function is an unverified, risky assumption — refuted: this is the exact, verbatim pattern (including the same code comment) already shipped in `app/[league]/fight/[eventSlug]/[matchupSlug]/page.tsx`; not a new assumption introduced by this diff.
- `EventPageTemplate`'s roll-up tally and `calibration.ts`'s totals could use different grading logic and diverge — refuted: both call the exact same shared `isPredictionGraded`/`deriveFavoredWon` helpers verbatim, which was this story's explicit design goal (AC4).
- `league.toUpperCase()` is naive for a future non-acronym league slug — refuted as a defect introduced by this diff: identical pattern already exists in every other route's `generateMetadata` (e.g. `/[league]/event/page.tsx`); systemic and pre-existing, not this story's to fix alone.
- Skeleton row count (6) is an arbitrary magic number risking layout shift — refuted: every other skeleton in this codebase (e.g. `EventPageTemplateSkeleton`'s `length: 8`) makes the same kind of best-effort guess; an accepted, systemic tradeoff.
- Duplicated `<main>` wrapper markup between `loading.tsx` and `page.tsx` — refuted: identical duplication exists in every other route pair in this codebase (e.g. the event directory page); not unique to this diff.
- No test coverage for `generateMetadata`/`notFound()` in `page.tsx` — refuted as a novel gap: only one `page.test.tsx` exists anywhere in this entire repo; page.tsx files are established, by precedent, to not carry dedicated unit tests here.
- Unbounded full-league query with no pagination/limit — refuted: already explicitly documented and accepted as an MVP-scale tradeoff in this story's own Decision 5.
- Cache tags may be incomplete relative to how prediction-outcome writes actually invalidate — refuted: verified against Story 4.9's actual revalidation mechanism (`revalidate_predictions` posts tags including `"events"`, already included in this query's `cacheTag`) — sufficient per established precedent.
- `fight.weightClass` case/whitespace inconsistency could silently split a weight class into multiple buckets — refuted: this column is a controlled vocabulary written only by the Python ingest parser; no other query in the codebase normalizes it either (e.g. `getSitemapWeightClasses`'s identical unnormalized distinct query) — an already-accepted trust boundary, not introduced here.
- `overallGraded === 0` while `buckets` is non-empty (simultaneous empty-message + stale list) — refuted: mathematically unreachable given the query's own accumulation invariants (any bucket entry requires at least one graded fight, which always increments `overallGraded` too).
- `cacheTag` argument order (`"events", "predictions"`) doesn't literally match epics.md's wording (`"predictions", "events"`) — refuted: non-functional (`cacheTag` is an unordered set), and matches this story's own AC4 exactly, which is the authoritative spec.
- Empty-state paragraph styling partially (not exactly) matches `EventPageTemplate`'s empty-state classes — refuted: reasonable adaptation given a different structural position (inline header line vs. list-replacement); the calm, non-error messaging intent is satisfied.

---

## Dev Notes

### Current State of Files Being Modified/Created

**`app/lib/db/queries/events.ts`** (full content read, 164 lines) — the pattern to copy for Task 1's prediction/outcome batch-fetch + reduction. Specifically lines 105-121 (predictions batch-fetch + `Map`-based latest-per-fight reduction) and lines 129-137 (outcomes batch-fetch, no reduction needed — UNIQUE per fight). `getCalibrationPageData` reuses this shape at league-wide scope instead of one event's fights.

**`app/lib/utils/deriveFavoredFighter.ts`** (full content read, 43 lines) — exports `deriveFavoredFighter`, `deriveFavoredWon`, `isPredictionGraded`. `isPredictionGraded(prediction: {confident, generatedAt} | null | undefined, outcome: {actualWinnerId, completedAt} | null | undefined): boolean` and `deriveFavoredWon(probFighterA, fighterAId, fighterBId, actualWinnerId): boolean | null` both accept **raw DB row shapes directly** — no need to map into the `PredictionData`/`PredictionOutcomeData` interfaces first, just pass the query rows' relevant fields straight through.

**`app/lib/db/queries/fight.ts:135-139`** — `deriveGenderFromWeightClass(weightClass): "men" | "women"` exists here (checks `.includes("Women's")`) and is used elsewhere (Story 4.8) to join against `model_calibration`'s separate `gender` column. **This story does not need it** — `fights.weightClass` is already the fully gender-qualified label (that's exactly what makes `.includes("Women's")` a working check), so grouping by the raw string is already correct without deriving gender as a separate dimension. Do not import this function into `calibration.ts`.

**`app/components/atomic/CalibrationLine.tsx`** (full content read, 34 lines) — untouched by this story, reused as-is. `LOW_DATA_THRESHOLD = 20`. Returns `null` when `!subset || realizedRate == null || sampleSize == null || sampleSize <= 0` — this is the exact mechanism Task 1g/2d rely on for a weight class with zero graded predictions to simply not render (pass `sampleSize: 0` for those and let the component's own guard handle it, or simply don't include zero-graded weight classes in `buckets` at all — Task 1i already only includes weight classes that appear in at least one graded fight, so this is naturally satisfied without extra filtering).

**`app/components/templates/EventPageTemplate.tsx`** (full content read, 173 lines) — Task 4's only touch point is the existing `{gradedFights.length > 0 && (...)}` block at lines 67-71. `league.slug` is already destructured at the top of the component (line 31) — no new prop threading needed.

**`app/[league]/event/page.tsx`** (full content read, 145 lines) — the closest existing precedent for a directory-style route: `generateMetadata` shape, `notFound()` handling, `params: Promise<{league:string}>`. This story's page is simpler (no `searchParams`/cursor pagination, no `EventCard` grid) but should match its metadata/canonical/OG conventions exactly.

### Key Implementation Decisions

**Decision 1 — Live production accuracy, not `model_calibration`.** See Scope Note. This is the single most important thing to get right: this story's numbers come from `predictions` + `prediction_outcomes`, computed the same way Story 4.9's per-event roll-up already does, just aggregated site-wide instead of per-event. `model_calibration` is a completely different, retrain-cadence number and must not be substituted in.

**Decision 2 — Group by the raw `weightClass` string; skip `deriveGenderFromWeightClass`.** The epics-level AC (as originally drafted alongside this story) mentioned reusing that helper for gender-distinct rows. On inspection of the actual column semantics (`fights.weightClass` already stores `"Women's Strawweight"` as a distinct string from `"Strawweight"`), that helper is unnecessary for this story's grouping — it exists specifically to bridge to `model_calibration`'s separate `gender` column, which this story never queries. Grouping by the raw string alone already satisfies the AC's actual requirement (distinct rows per gender-specific class).

**Decision 3 — A fight with a graded prediction but `weightClass = null` still counts toward the overall tally, just not toward any per-bucket row.** There's no weight class to label a row with, but excluding it from the *overall* count would make the header tally quietly disagree with a naive sum of the visible per-bucket numbers for the wrong reason (a data gap, not a grading exclusion) — Decision 3 keeps "overall" meaning "every graded prediction," full stop, matching Story 4.9's `isPredictionGraded` semantics exactly with no additional filtering invented here.

**Decision 4 — No pagination/filtering on this page.** At current MVP scale (single league, one season+ of completed fights), the weight-class row count is small and bounded (roughly a dozen or so distinct classes across both genders) — a plain list is sufficient. Revisit only if this ever needs to span many leagues/eras at once (Growth-tier concern per `epic-g2` situational-splits work, not this story).

**Decision 5 — Query cost is an accepted, bounded MVP tradeoff.** `getCalibrationPageData` scans all of a league's completed fights on every cache-population (not every request — `cacheLife("days")`). This grows with the dataset over time but matches this codebase's established "no Redis/in-app cache until proven necessary" posture (`core-architectural-decisions.md`'s Deferred-to-Post-MVP list) and its `cacheLife("days")` cadence bounds how often it actually runs.

### Scope Guardrails — OUT OF SCOPE for 4.11

- No changes to `packages/ml-service` (Python) — this is purely a web-layer read of already-existing tables.
- No changes to `model_calibration`, the `/v1/calibration` ml-service endpoint, or `PredictionBar`/`NoConfidentPick`/`PredictionWhy` — this story only reuses the already-built `CalibrationLine`.
- No sitemap entry for `/[league]/calibration` — not requested in the AC, and this page's SEO value is marginal compared to fighter/event/fight pages already covered.
- No new nav item in `TopNav`/section sub-nav — the only entry point specified is the Task 4 event-page link.
- No filtering/sorting UI, no pagination — see Decision 4.
- Any Story 4.9 `EventPageTemplate.tsx` behavior other than the one new link in Task 4.

---

## References

- [Source: _bmad-output/planning-artifacts/epics.md#Story-4.11] Story AC (written as part of this story's creation — see Scope Note)
- [Source: _bmad-output/planning-artifacts/epics.md#Story-4.9] Original bundled AC this story was carved out of; grading semantics origin
- [Source: _bmad-output/planning-artifacts/ux-design-specification/ux-consistency-patterns.md#Prediction-Specific-Patterns] "Calibration line" pattern row — reused verbatim, no new pattern introduced
- [Source: app/lib/db/queries/events.ts:99-137] Batch-fetch + latest-per-fight reduction pattern to copy for Task 1
- [Source: app/lib/utils/deriveFavoredFighter.ts] `isPredictionGraded`/`deriveFavoredWon` — reused verbatim
- [Source: app/lib/db/queries/fight.ts:135-139] `deriveGenderFromWeightClass` — explicitly NOT reused here (Decision 2)
- [Source: app/components/atomic/CalibrationLine.tsx] Component reused as-is; `LOW_DATA_THRESHOLD = 20`
- [Source: app/components/templates/EventPageTemplate.tsx:37-71] Roll-up tally block — Task 4's only edit point
- [Source: app/[league]/event/page.tsx] Closest existing directory-route precedent (metadata/canonical shape)
- [Source: _bmad-output/implementation-artifacts/1-10-build-fighter-page-route-and-template.md] `generateStaticParams` omission rationale under `cacheComponents: true`
- [Source: _bmad-output/implementation-artifacts/4-9-implement-post-fight-result-revealed-view.md] Origin of the scope split; `isPredictionGraded`/grading-integrity provenance

---

## Dev Agent Record

### Agent Model Used

Claude Sonnet 5 (claude-sonnet-5)

### Debug Log References

- One test-fixture correction during Task 2: an early draft of `CalibrationPageTemplate.test.tsx`'s `POPULATED` fixture gave both weight-class buckets a `graded` count under `LOW_DATA_THRESHOLD` (20), so the "low-data suffix" test's `getByText(/\(low data\)/)` matched two elements instead of one. Fixed by raising the Light Heavyweight bucket's `graded` to 30 so only one bucket is genuinely low-data, which is what the test was meant to isolate.
- `npm run format:check` flagged line-wrap issues in all four newly-touched/created files after implementation — fixed with `npx prettier --write` on exactly those four files; nothing else was reformatted.

### Completion Notes List

- All 5 tasks complete, all 5 ACs satisfied. 690/690 tests pass (670 pre-story baseline + 20 new: 9 in new `calibration.test.ts`, 10 in new `CalibrationPageTemplate.test.tsx`, +1 in `EventPageTemplate.test.tsx`). Lint, typecheck, and format:check all clean.
- `calibration.ts`: new `getCalibrationPageData(leagueSlug)` — `"use cache"` + `cacheTag("events", "predictions")` + `cacheLife("days")`, matching every other query in this codebase. Computes **live** production accuracy from `predictions`/`prediction_outcomes` (reusing `isPredictionGraded`/`deriveFavoredWon` verbatim from Story 4.9), grouped by the raw `fights.weightClass` string — confirmed during story creation that `deriveGenderFromWeightClass` isn't needed here since the column is already gender-qualified.
- `CalibrationPageTemplate.tsx`: new template, reuses `CalibrationLine` verbatim with zero new visual treatment; overall tally + per-weight-class rows + a calm empty state when nothing has been graded yet.
- `app/[league]/calibration/page.tsx` + `loading.tsx`: new route, mirrors the fight-page route's shape (`React cache()`-wrapped query, `generateMetadata`, `notFound()`), no `generateStaticParams` (same `cacheComponents: true` constraint as Story 1.10).
- `EventPageTemplate.tsx`: added a single "See full accuracy →" link inside the existing Story 4.9 roll-up tally paragraph — the only change to that already-shipped file, exactly as scoped.
- No `packages/ml-service` (Python) changes; no sitemap changes; no new nav item — all explicitly out of scope per the story's Scope Guardrails.

### Post-Review Patch Notes

- Code review (3-layer: Blind Hunter, Edge Case Hunter, Acceptance Auditor) found 0 decision-needed, 3 patches, 3 deferred, 12 dismissed — the large dismiss count mostly reflects findings refuted by matching them against this codebase's own established precedent (the fight page's `generateMetadata` shape, the sitemap's unnormalized weight-class query, every other skeleton's arbitrary row count, the existing revalidation-tag mechanism from Story 4.9).
- All 3 patches applied: `generateMetadata()` now actually calls the cached query and returns a not-found title for an invalid league (previously built full indexable metadata regardless); removed a dead, always-true ternary in the template (the query's own accumulation logic guarantees `graded >= 1` for any bucket that exists); added a small explanatory note + test for the previously-unhandled `overallGraded > 0 && buckets.length === 0` state (a graded fight with no recorded weight class).
- Final regression: 691/691 tests pass (690 post-implementation + 1 more from the patch round), lint/typecheck/format all clean.

### File List

- `app/lib/db/queries/calibration.ts` (new)
- `app/lib/db/queries/calibration.test.ts` (new)
- `app/components/templates/CalibrationPageTemplate.tsx` (new; patched in review — removed dead ternary, added the no-weight-class-yet note)
- `app/components/templates/CalibrationPageTemplate.test.tsx` (new; patched in review — 1 new test)
- `app/[league]/calibration/page.tsx` (new; patched in review — `generateMetadata` now checks for `!data`)
- `app/[league]/calibration/loading.tsx` (new)
- `app/components/templates/EventPageTemplate.tsx` (modified — added "See full accuracy →" link to the roll-up tally)
- `app/components/templates/EventPageTemplate.test.tsx` (modified — extended 1 existing test, added 1 new test)

---

## Change Log

| Date | Change |
|------|--------|
| 2026-09-30 | Story created — AC written directly into epics.md by the story-creation step (no separate UX design pass; see Scope Note), per Calvin's decision |
| 2026-09-30 | Implementation complete — 690/690 tests pass (670 + 20 new); lint/typecheck/format clean; status → review |
| 2026-09-30 | Code review (3-layer) — 0 decision-needed, 3 patches applied, 3 deferred, 12 dismissed (mostly refuted against established codebase precedent). 691/691 tests pass (690 + 1 new); lint/typecheck/format clean; status → done |
