# Story 4.10: Graceful Degradation When ML Service Is Unavailable

**Status:** done
**Epic:** 4 — ML Predictions & Trust Layer
**Story Key:** 4-10-graceful-degradation-when-ml-service-is-unavailable

---

## User Story

As a **fan**,
I want **the site to remain usable even when the prediction service is down**,
So that **fighter info, comparisons, and event pages continue to work** (NFR-R3).

---

## Scope Note — read before starting

The architecture has **no synchronous web → ml-service call, anywhere, today** (confirmed by exhaustive search of `app/` — zero `fetch()`, zero `ML_SERVICE_URL` reference; `getFightPageData()` and `getEventPageData()` read `predictions`/`modelCalibration`/`predictionOutcomes` exclusively via Drizzle). This is a **deliberate** architectural decision (`core-architectural-decisions.md`: "Web ↔ ML service" pattern is webhook/poll-only; Story 4.7's AC3 explicitly required "no synchronous ML service call is made"). Consequently, the Next.js layer has **no live signal** of "the ml-service returned 5xx just now" — the only observable proxy is *the shape of what's in the DB*: a `scheduled` fight with no `predictions` row is what "ML is down (or fell behind)" looks like from here. This story implements graceful degradation entirely in terms of that DB-observable proxy — it does **not** add a health-check call, a circuit breaker, or any new web→ml-service HTTP path.

This story is **web-layer only** — no `packages/ml-service` (Python) changes. Story 4.5's webhook + poll-loop fallback already covers the ml-service's own resilience; this story is purely about how the *already-existing* cached-DB-read pattern gets presented to the user, per epics.md's Story 4.10 AC and the explicit scope guardrail called out at the top of Story 4.7 ("Story 4.10: `NoConfidentPick` with `message="Prediction temporarily unavailable"` variant").

**Scoped to `fight.status !== "completed"` (the `variant="large"` branch of `FightHero`) only.** A **completed** fight with no prediction row is a *different, pre-existing, already-tested* state (historical fights ingested before the ML rollout, or a fight whose result landed before its prediction ever generated) — `FightPageTemplate.test.tsx:370-376` (`"renders no marker sentence for a completed fight with no recorded outcome yet"`) already locks in today's placeholder copy (`"Prediction coming with the ML rollout."`) for exactly that case and must keep passing, unmodified. Do not touch the `variant="result"` branch (Story 4.9) at all.

---

## Acceptance Criteria

**AC1 — Missing prediction on a non-completed fight renders `NoConfidentPick`, not the generic placeholder**
Given `fight.status !== "completed"` (i.e. `"scheduled"` or `"cancelled"` — the `variant="large"` branch) and `prediction === null` (no `predictions` row exists for this fight)
When the fight page renders
Then `FightHero` renders `<NoConfidentPick message="Prediction temporarily unavailable" />` in place of `<PredictionBar>` (no `PredictionBar`, `PredictionWhy`, or `CalibrationLine` render in this state)
And the `NoConfidentPick` sub-line does **not** read "Prediction withheld when confidence < 55%." (that copy is specific to the model's own confidence threshold and is actively misleading for a missing-data state — see AC2)
And the rest of the page (fighter names, records, weight class, Career Comparison stats) renders exactly as it does today — this is additive-only, not a page-level error state

**AC2 — `NoConfidentPick`'s sub-line is overridable / suppressible**
Given `NoConfidentPick` is rendered with a custom `message` and no explicit sub-line override
Then it must **not** fall back to the hardcoded confidence-specific sub-line ("Prediction withheld when confidence < 55%.")
And the default (no-props) call — used by `PredictionBar`'s existing `confident === false` branch — is completely unaffected: default message + default sub-line, exactly as today
And a caller may still supply an explicit override sub-line if it wants one shown alongside a custom message

**AC3 — Cached prediction shows a "last updated" freshness kicker**
Given `fight.status !== "completed"` and `prediction !== null` (a prediction row exists, regardless of `confident`)
When the fight page renders
Then a small mono-styled kicker renders below the existing prediction block reading `Prediction last updated {relative time}` (e.g. "Prediction last updated 3h ago"), computed from `prediction.generatedAt`
And this is the same "cached data, shown with its age" that already renders today — no new query, no new column; `generatedAt` already exists on `PredictionData` (added Story 4.9)
And the kicker does **not** render for `fight.status === "completed"` (Story 4.9's result-revealed view already answers "what happened"; a freshness caveat on a decided fight is noise) or when `prediction === null` (AC1 covers that state instead)

**AC4 — Non-fatal Sentry signal when a non-completed fight lacks a prediction**
Given `getFightPageData()` resolves a fight with `status !== "completed"` and no `predictions` row
Then a single non-fatal Sentry event (`captureMessage`, warning level — not `captureException`) is captured, tagged with the fight's id and a generated correlation id, describing that no prediction is available for a fight that should have one
And the capture is wrapped so that any failure in the Sentry call itself (network, misconfigured DSN, etc.) is swallowed and never throws — the page must render successfully regardless
And this does **not** fire for `fight.status === "completed"` fights lacking a prediction (that's the normal, permanent, pre-ML-rollout historical state from AC1's scope note, not a degradation signal)
And because `getFightPageData()` is a Next.js `"use cache"` function, this capture only fires on a cache miss (roughly once per `cacheLife("days")` window per fight, or on `revalidateTag("predictions")`) — not once per page view. This under-reports relative to a true per-request health check but avoids a capture storm during a real outage, consistent with NFR-R4 ("cache misses do not cascade"). Document this as an accepted tradeoff, not a bug.

**AC5 — No regression**
Given the full test suite before this story (last recorded: 646/646 TS tests, sprint-status.yaml 2026-09-29)
When all story changes are applied
Then 646 + N TS tests pass, with no regressions to any pre-existing test — in particular `FightPageTemplate.test.tsx:370-376` (completed + no prediction) and the `confident === false` / default `NoConfidentPick` tests must pass **unmodified**

---

## Tasks / Subtasks

- [x] **Task 1 (AC3):** Add `app/lib/utils/formatTimeAgo.ts`
  - [x] 1a. `export function formatTimeAgo(date: Date, now: Date = new Date()): string`. Buckets (all lower-bound inclusive, using the difference in whole units): `< 60s` → `"just now"`; `< 60min` → `"{n}m ago"`; `< 24h` → `"{n}h ago"`; `< 7d` → `"{n}d ago"`; otherwise → `"{n}w ago"` (weeks, since a stale prediction older than a week is already an anomaly worth a blunt unit — don't build out months/years for a case this codebase's cache lifetimes (`cacheLife("days")`) don't expect to reach).
  - [x] 1b. Follow this directory's actual, established naming convention: **camelCase**, not the kebab-case rule written in `implementation-patterns-consistency-rules.md` — every existing file in `app/lib/utils/` (`cn.ts`, `deriveFavoredFighter.ts`, `parseCalibrationBucket.ts`) is camelCase. Match the sibling files, not the stale doc.
  - [x] 1c. `formatTimeAgo.test.ts` co-located, covering: <60s, exactly 1m, 45m, 1h, 23h, 1d, 6d, 1w, and a multi-week value. Pass an explicit `now` in every test — never rely on wall-clock `Date.now()` in a test.

- [x] **Task 2 (AC1, AC2):** Make `NoConfidentPick`'s sub-line overridable (`app/components/atomic/NoConfidentPick.tsx`)
  - [x] 2a. Add `subMessage?: string` to `NoConfidentPickProps`.
  - [x] 2b. Rendering rule: if `subMessage` is explicitly passed (including `""`), render it (empty string renders nothing, same visual result as omitting the paragraph — simplest correct behavior, no extra "hide the sub-line" flag needed). If `subMessage` is **not** passed: render the default `SUB_LINE` **only when `message` is also not passed** (the existing default-everything call site — `PredictionBar`'s `confident === false` branch — is unaffected). If a custom `message` is passed with no `subMessage`, render **no sub-line paragraph at all** (don't guess at replacement copy that hasn't been specified anywhere).
  - [x] 2c. Update `NoConfidentPick.test.tsx`: the existing test **"sub-line is always shown even with custom message"** (lines 28-31) encodes exactly the bug this story fixes — rewrite it to assert the sub-line is **absent** when a custom `message` is passed with no `subMessage`. Add a new test asserting an explicit `subMessage` still renders alongside a custom `message`. Leave the two default-call-site tests (lines 8-13, 15-18) unmodified — they must still pass as-is.

- [x] **Task 3 (AC4):** Add the non-fatal Sentry capture in `app/lib/db/queries/fight.ts`
  - [x] 3a. Import `{ captureMessage } from "@sentry/nextjs"` (already installed and initialized repo-wide via `instrumentation.node.ts` / `sentry.client.config.ts` / `next.config.ts`'s `withSentryConfig` — this is the **first** call site inside `app/` that actually invokes it; there is no existing "service degraded" capture pattern to copy in the TS codebase, only ml-service's Python `sentry_sdk.capture_exception` convention in `training/train.py` / `build_dataset.py`, which is a different shape (exception, not message) — establish the message-capture convention here).
  - [x] 3b. Immediately after step 7 (`predictionRow` resolution, `fight.ts:267-273`), added: if `!predictionRow && fightRow.status !== "completed"`, a `captureMessage("ml_prediction_unavailable", { level: "warning", tags: { fightId: fightRow.id }, extra: { requestId: crypto.randomUUID(), fightStatus: fightRow.status } })` call wrapped in `try { ... } catch { /* never let telemetry break the page */ }`.
  - [x] 3c. Uses the global `crypto.randomUUID()` — no new dependency.
  - [x] 3d. Gated on `fightRow.status` (server-resolved), not any client input.

- [x] **Task 4 (AC1, AC3):** Update `FightHero` in `app/components/templates/FightPageTemplate.tsx`
  - [x] 4a. Import `formatTimeAgo` and `NoConfidentPick`.
  - [x] 4b. The existing prediction block (`FightPageTemplate.tsx:120-143` — the `<PredictionBar>` + guarded `<PredictionWhy>` + `<CalibrationLine>`) is **only reached when `fight.status === "completed"` OR `prediction !== null`**. Restructure as:
    ```
    {fight.status !== "completed" && prediction === null ? (
      <NoConfidentPick message="Prediction temporarily unavailable" />
    ) : (
      <>
        {/* existing PredictionBar + guarded PredictionWhy + CalibrationLine, unchanged */}
        {fight.status !== "completed" && prediction !== null && (
          <p className="text-text-muted font-mono text-[11px] tracking-[0.1em] text-center uppercase">
            Prediction last updated {formatTimeAgo(prediction.generatedAt)}
          </p>
        )}
      </>
    )}
    ```
    (Match the existing weight-class kicker's exact Tailwind classes at `FightPageTemplate.tsx:116-118` for visual consistency — same mono/muted/tracked treatment, just a second line.)
  - [x] 4c. Do not touch anything under the `fight.status === "completed"` branch's existing behavior — `favoredWon`, the marker dot, `resultLine` are all Story 4.9 territory and out of scope here.

- [x] **Task 5 (AC1, AC3, AC5):** Update `FightPageTemplate.test.tsx`
  - [x] 5a. Fix `"renders prediction bar placeholder"` (currently lines 177-182, asserts the old `"Prediction coming with the ML rollout."` aria-label against `DATA_SCHEDULED`) — `DATA_SCHEDULED` has `prediction: null` and `fight: FIGHT_SCHEDULED` (non-completed), so this is now the AC1 state. Rename the test and assert `NoConfidentPick`'s new text (`"Prediction temporarily unavailable"`) is present instead, and that no `role="img"` prediction bar exists.
  - [x] 5b. Do **not** touch `"renders no marker sentence for a completed fight with no recorded outcome yet"` (lines 370-376, uses `DATA_COMPLETED`) — must keep passing exactly as written; this is the explicit AC1 scope boundary (completed + no prediction is untouched, pre-existing behavior).
  - [x] 5c. Add: kicker renders for `DATA_WITH_PREDICTION` (scheduled + prediction present) — assert text containing `"Prediction last updated"`.
  - [x] 5d. Add: kicker absent for `DATA_SCHEDULED` (no prediction — AC1 state, no kicker per AC3's exclusion).
  - [x] 5e. Add: kicker absent for a completed fight even with a prediction present (build a `{ ...DATA_WITH_PREDICTION, fight: FIGHT_COMPLETED }` fixture) — confirms AC3's completed-fight exclusion.
  - [x] 5f. Add: axe passes for the new `NoConfidentPick` "temporarily unavailable" state (reuse `DATA_SCHEDULED`).
  - [x] 5g. Run full suite; confirm 646 + N pass, 0 regressions.

- [x] **Task 6:** Full regression pass — `npm run lint && npm run typecheck` (this repo is npm, not `pnpm` — see Dev Notes) plus the full Vitest suite and `npm run format:check`. Confirmed final count in Dev Agent Record.

### Review Findings

- [x] [Review][Decision] `fight.status === "cancelled"` is not special-cased anywhere this story touches — it falls into the same bucket as `"scheduled"` in both the Sentry gate (`fight.ts:281`, `!== "completed"`) and the `NoConfidentPick` branch (`FightPageTemplate.tsx`, `fight.status !== "completed"`). A cancelled fight will never get a prediction (there's no fight to predict), so (a) the Sentry `captureMessage` will fire a false "unavailable" warning for every cancelled fight indefinitely, and (b) the UI copy "Prediction temporarily unavailable" is misleading for a fight that will never resume. Flagged independently by two review layers. **Resolved (Calvin, 2026-09-30): Option 1** — narrow both gates to `=== "scheduled"` only; cancelled fights get no Sentry capture and fall through to the pre-existing generic `PredictionBar` placeholder, same treatment as completed-with-no-prediction. Converted to a patch below. [app/lib/db/queries/fight.ts:281, app/components/templates/FightPageTemplate.tsx]
- [x] [Review][Patch] Narrow the Sentry gate (`fight.ts:281`) from `fightRow.status !== "completed"` to `fightRow.status === "scheduled"`, and narrow `FightHero`'s `NoConfidentPick` branch condition from `fight.status !== "completed"` to `fight.status === "scheduled"` — per the resolved decision above, a cancelled fight with no prediction should get neither the Sentry capture nor the "temporarily unavailable" message; it falls through to the existing (pre-story, unchanged) generic placeholder instead. Added fixtures/tests for a cancelled fight with no prediction in both `fight.test.ts` (no Sentry capture) and `FightPageTemplate.test.tsx` (generic placeholder renders, not `NoConfidentPick`). [app/lib/db/queries/fight.ts, app/components/templates/FightPageTemplate.tsx]
- [x] [Review][Patch] `NoConfidentPick`'s `subMessage` doc comment contradicted its own (correct, spec-mandated) behavior — the JSDoc said `Pass "" explicitly to render an empty sub-line paragraph`, but the render guard (`{subLine && <p>...}`) means `subMessage=""` is falsy and renders **no** paragraph — which is exactly what Task 2b specifies. Fixed: comment now says `""` renders nothing, same as omitting the prop. [app/components/atomic/NoConfidentPick.tsx:9]
- [x] [Review][Patch] `crypto.randomUUID()` was called inside the same `try` block as `captureMessage` in the new Sentry capture — if UUID generation itself threw, the `catch` would swallow it and the Sentry message would never be sent, even though the failure had nothing to do with Sentry. Fixed: `requestId` is now computed before the `try`, so only a `captureMessage`-specific failure can be masked. [app/lib/db/queries/fight.ts:282-291]
- [x] [Review][Patch] The "last updated" kicker had no test coverage for two cases: (1) no axe/accessibility check on the `DATA_WITH_PREDICTION` render, and (2) no test that the kicker still renders when `prediction.confident === false` (AC3 requires it "regardless of `confident`" — the implementation was already correct, only the test was missing). Both added. [app/components/templates/FightPageTemplate.test.tsx]
- [x] [Review][Patch] The "last updated" kicker text had no `<time dateTime={...}>` wrapper. Fixed: the relative-time text is now wrapped in `<time dateTime={prediction.generatedAt.toISOString()}>`, with a test asserting the ISO timestamp attribute. [app/components/templates/FightPageTemplate.tsx]
- [x] [Review][Patch] Copy/tone inconsistency: `"Prediction temporarily unavailable"` had no trailing period, unlike every other `NoConfidentPick`/`PredictionWhy` string in this codebase. Fixed: now `"Prediction temporarily unavailable."`. [app/components/templates/FightPageTemplate.tsx]

- [x] [Review][Defer] The "last updated" kicker is computed once at cache-population time (`getFightPageData` is `"use cache"` + `cacheLife("days")`) and served identically to every viewer until the next revalidation — a "3h ago" string can read stale for up to a day. This is an inherent tradeoff of the story's RSC-only design (no client component added, per Decision 4/5's scope boundaries); fixing it properly would require a client-side re-render, which is out of scope for this story. [app/components/templates/FightPageTemplate.tsx] — deferred, architectural tradeoff of the chosen (RSC-cached, no-client-JS) design
- [x] [Review][Defer] A completed fight with no prediction row still falls through to a bare `<PredictionBar variant="result">` with no favored-fighter props — renders an empty 0%-fill bar with the stale "Prediction coming with the ML rollout." aria-label. This is pre-existing, unchanged, already-tested behavior explicitly out of scope for this story (Decision 1 / AC1's scope boundary) — but the underlying copy is now stale for *any* no-prediction state post-ML-launch, not just the non-completed one this story fixes. Worth a small follow-up story to replace this specific placeholder too. [app/components/templates/FightPageTemplate.tsx] — deferred, pre-existing, explicitly out of scope per Decision 1
- [x] [Review][Defer] The Sentry gate can fire during the legitimate, short race window between a fight being ingested and its webhook-triggered prediction actually landing (Story 4.5's generation is async/background). Not "constant" alert noise in practice (a scheduled fight's very first cache-populating render would need to land inside that narrow window), but it's a real edge the spec's Decision 4 didn't fully account for (it addressed *frequency* via cache-miss cadence, not this specific false-positive source). Non-blocking — the capture is non-fatal and wrapped in try/catch. Revisit if Sentry noise becomes a real ops problem; a `fight.createdAt`-based grace-period threshold would need product/ops input on the right window size. [app/lib/db/queries/fight.ts] — deferred, low-severity, needs ops input to tune
- [x] [Review][Defer] The new Sentry tests cast the mock's loose typing via `(context as { extra: { requestId: string } })` instead of typing `captureMessage`'s mock properly — cosmetic test-hygiene nitpick, doesn't affect correctness, consistent with similar low-severity typing items deferred in prior stories' reviews. [app/lib/db/queries/fight.test.ts] — deferred, cosmetic

### Dismissed (refuted on verification)

- `getFightPageData`'s Sentry capture could fire on every request, not just cache misses, causing duplicate/dedup issues — refuted: the function is a Next.js `"use cache"` function; the entire body (including the capture) only re-executes on a cache miss/regeneration, not on every request against a warm cache. Already correctly documented in the story's own Decision 4.
- `formatTimeAgo` has no bound beyond weeks (`52w ago`, `104w ago`, ...) — refuted as a gap: this is a deliberate, explicitly documented scope decision in Task 1a ("a stale prediction older than a week is already an anomaly worth a blunt unit — don't build out months/years").
- `NoConfidentPick`'s new `subMessage` prop is "speculative API surface" with no current consumer — refuted: explicitly justified by Decision 3 (a clean, already-tested extension point instead of inventing unapproved copy); the actual defect in this area is the doc-comment mismatch, already captured as its own patch finding above.
- `tags: { fightId: fightRow.id }` passed to Sentry without coercing to a string — refuted: `fights.id` is a Postgres `uuid` column (`schema.ts:28`), which Drizzle/postgres-js already represents as a JS `string` at runtime; no coercion is needed.
- Two `formatTimeAgo.ts` "boundary bugs" reported by one review layer (missing `< WEEK` branch; `HOUR` divisor used instead of `DAY` on the "d ago" line) — refuted: verified directly against the actual file on disk, which has all 5 branches correct (matches the passing `formatTimeAgo.test.ts` suite, including its 1d/6d/1w boundary tests). Root cause: a transcription error introduced when constructing that review layer's prompt (a line was dropped when pasting the diff), not an actual code defect.

---

## Dev Notes

### Current State of Files Being Modified

**`app/components/templates/FightPageTemplate.tsx`** (full content read, 253 lines) — `FightHero` (lines 40-149) currently renders, unconditionally: `<PredictionBar variant={completed ? "result" : "large"} {...spread props} />` (120-133), then `<PredictionWhy>`/`<CalibrationLine>` each guarded on `prediction !== null && prediction.confident !== false` (134-143). When `prediction === null`, the spread props contribute nothing, `confident` is `undefined` (not `false`), so `PredictionBar` falls through to its own internal empty-probability placeholder (`aria-label="Prediction coming with the ML rollout."`) rather than rendering `NoConfidentPick` — `NoConfidentPick` only auto-renders from inside `PredictionBar` when `confident === false && variant === "large"` (`PredictionBar.tsx:51-53`). This story adds a **new**, earlier branch in `FightHero` for the `prediction === null && !completed` case, which short-circuits before reaching `PredictionBar` at all.

**`app/components/atomic/PredictionBar.tsx`** (full content read, 111 lines) — untouched by this story. Its own placeholder aria-label fallback (line 28, `"Prediction coming with the ML rollout."`) remains reachable via two paths this story does **not** touch: (1) a completed fight with no prediction (`FightPageTemplate.test.tsx:370-376`), (2) `FightCard`'s `"inline"` variant on event pages when no prediction exists (Story 4.8, unrelated route). Do not delete or "clean up" this fallback string — it is still live code for those paths.

**`app/components/atomic/NoConfidentPick.tsx`** (full content read, 19 lines) — the `message?: string` prop already exists, with a doc comment literally reading `"Optional override message, e.g. for 'temporarily unavailable' variant (Story 4.10)"` — it was scaffolded ahead of time during Story 4.6 (commit `c348b16`). What's missing (and what this story adds) is a way to avoid pairing that override message with the hardcoded `SUB_LINE` confidence-threshold text, which is factually wrong for the "unavailable" case.

**`app/lib/db/queries/fight.ts`** (full content read, 345 lines) — `getFightPageData()` (160-344) is a `"use cache"` function (`cacheTag("events", "predictions", ...)`, `cacheLife("days")`). Step 7 (267-273) queries the latest `predictions` row and leaves `predictionRow` `undefined` when none exists — this is exactly the signal this story's Sentry capture and `NoConfidentPick` branch key off of. `PredictionData.generatedAt: Date` already exists (added Story 4.9, schema.ts's `predictions.generatedAt`) — no schema or query change needed for AC3's kicker, only a new render branch downstream.

**`app/lib/utils/`** — contains `cn.ts`, `deriveFavoredFighter.ts`, `parseCalibrationBucket.ts` (each with a co-located `.test.ts`); no time-formatting helper exists. This story adds the first one.

**Sentry** — already fully wired at the infrastructure level: `sentry.client.config.ts` (browser), `instrumentation.node.ts`/`instrumentation.edge.ts` via `instrumentation.ts`'s `register()` (server), `next.config.ts`'s `withSentryConfig` (build-time source maps). **Zero capture call sites exist anywhere in `app/` today** — this story's Task 3 is the first. `@sentry/nextjs` is already a dependency; no `package.json` change needed.

### Key Implementation Decisions

**Decision 1 — Scope the entire story to `fight.status !== "completed"`.** Verified directly against a passing test (`FightPageTemplate.test.tsx:370-376`) that a **completed** fight with no prediction is a distinct, already-correct, already-tested state — it represents historical/pre-ML-rollout data or a race between result-ingestion and prediction-generation, not "the service is down right now" in any actionable sense (there's nothing to recover into — the fight is over). Conflating the two would both break a passing test and mislabel permanently-absent historical data as "temporarily" unavailable.

**Decision 2 — "ML service unavailable" is modeled as a DB-observable proxy, not a live signal.** See Scope Note. `fight.status !== "completed" && prediction === null` is the operational definition of "unreachable/5xx for this fight" used throughout this story — there is no other signal available given the architecture's deliberate no-synchronous-call design (Story 4.7 AC3, `core-architectural-decisions.md`'s "Web ↔ ML service" row).

**Decision 3 — `NoConfidentPick`'s sub-line: suppress rather than invent replacement copy.** No UX spec anywhere (`ux-consistency-patterns.md`'s "No-confident-pick" pattern row, `ux-design-specification/component-strategy.md`) specifies wording for a "temporarily unavailable" sub-line. Rather than fabricate unapproved microcopy, this story suppresses the sub-line entirely for that state (Task 2b) — showing one accurate line ("Prediction temporarily unavailable") beats showing an accurate headline paired with an inaccurate, unrelated sub-line. If product/UX later wants a specific sub-line, `subMessage` is already there to take it — zero further plumbing needed.

**Decision 4 — Sentry capture cadence is bounded by cache misses, not page views (AC4).** Because `getFightPageData()` is `"use cache"`-scoped, this capture fires once per cache population (per `cacheLife("days")` window, or on a `revalidateTag("predictions")`-triggered refresh), not on every request. This is an accepted tradeoff (documented in AC4), not a gap to "fix" with an uncached side-effect — an uncached Sentry call on every request to a cached RSC data function would be a much bigger behavioral change than this story's scope, and would undermine the caching story's own performance goals (NFR-P3/NFR-P4).

**Decision 5 — No `packages/ml-service` changes.** Story 4.5 already built the webhook + poll-loop fallback for the ml-service's own resilience. This story is strictly about how the web layer presents the state that design already produces. Do not add a web-side health-check endpoint, retry logic, or circuit breaker — none is specified in the AC and none fits the "no synchronous call" architecture.

### Project Structure Notes

- New file: `app/lib/utils/formatTimeAgo.ts` (+ co-located `.test.ts`) — matches existing `app/lib/utils/` layout exactly.
- No new routes, no new DB tables/columns, no new API endpoints, no new dependencies.
- Repo tooling is **npm**, not the `pnpm` the architecture doc's CI/CD table implies (`architecture/core-architectural-decisions.md`: "Run `pnpm lint && pnpm typecheck`") — there is no `pnpm-lock.yaml`/workspace config anywhere in this repo, only `package-lock.json`. Use `npm run lint`, `npm run typecheck`, `npm test` (verify exact script names in `package.json` before running — don't assume `pnpm`'s script names transfer 1:1).
- Per `AGENTS.md`: this is Next.js 16.2.6 with `cacheComponents: true` (Cache Components / `"use cache"` model) — **not** the Next.js you may know from training data. `getFightPageData()`'s existing `"use cache"` + `cacheTag` + `cacheLife` usage is the pattern to follow; don't reach for `getServerSideProps`, `revalidate` route-segment config, or pre-15 caching APIs.

### Testing Standards Summary

- Co-locate unit tests (`formatTimeAgo.test.ts` next to `formatTimeAgo.ts`, per this repo's established pattern).
- Vitest + Testing Library + `vitest-axe` for a11y — every new rendered state needs an axe pass, matching every prior Epic 4 story's pattern (4.6-4.9 all added axe coverage per new variant).
- Never rely on wall-clock time in a test — `formatTimeAgo` takes an explicit `now` parameter specifically so tests are deterministic (Task 1c).
- Regression discipline: this story's diff must leave `FightPageTemplate.test.tsx:370-376` and both default-state `NoConfidentPick.test.tsx` tests passing **byte-for-byte unmodified** — if either needs a change, that's a signal the scope boundary (Decision 1) has been violated.

---

## References

- [Source: _bmad-output/planning-artifacts/epics.md#Story-4.10] Story AC (verbatim basis for AC1-AC4 above)
- [Source: _bmad-output/planning-artifacts/prd/non-functional-requirements.md] NFR-R3 ("Critical user paths... degrade gracefully when the ML prediction service is unavailable — pages still render with last-known data and a 'prediction temporarily unavailable' placeholder"), NFR-R4 (cache-miss coalescing — informs Decision 4), NFR-O4 (centralized error tracking)
- [Source: _bmad-output/planning-artifacts/architecture/core-architectural-decisions.md] "Web ↔ ML service" API pattern row (webhook/poll only, no synchronous call); "Monitoring & alerting" row (Sentry FE+BE)
- [Source: _bmad-output/planning-artifacts/ux-design-specification/ux-consistency-patterns.md#Prediction-Specific-Patterns] "No-confident-pick" row — same vertical real estate/typographic weight rule applies to the new "unavailable" state too (reusing `NoConfidentPick` achieves this for free)
- [Source: app/components/templates/FightPageTemplate.tsx] `FightHero` — primary edit target
- [Source: app/components/atomic/PredictionBar.tsx] Reference only — not modified this story
- [Source: app/components/atomic/NoConfidentPick.tsx, NoConfidentPick.test.tsx] Edit target (Task 2); doc comment already forward-references this story
- [Source: app/lib/db/queries/fight.ts:267-273] `predictionRow` resolution — Sentry capture insertion point (Task 3)
- [Source: app/components/templates/FightPageTemplate.test.tsx:101-135,177-182,370-376] Existing fixtures and the two tests whose scope boundary matters most (one to change, one to leave alone)
- [Source: _bmad-output/implementation-artifacts/4-7-integrate-predictions-into-fighthero-on-fight-pages.md] Scope Guardrails section explicitly forward-points to this story for the `NoConfidentPick`/"temporarily unavailable" work
- [Source: _bmad-output/implementation-artifacts/4-9-implement-post-fight-result-revealed-view.md] `PredictionData`/`generatedAt` provenance; established pattern for scope notes and DB-observable-proxy reasoning under this same architectural constraint

---

## Dev Agent Record

### Agent Model Used

Claude Sonnet 5 (claude-sonnet-5)

### Debug Log References

- No debugging surprises — every task's design decision had already been resolved during story creation (Scope Note / Key Implementation Decisions), so implementation matched the plan without rework.
- One test-design correction during Task 4/5: an early draft of the AC1 test asserted `screen.queryByRole("img")` to be absent, but `FighterAvatar` also renders with `role="img"`, producing a false "multiple elements found" failure — narrowed the assertion to the specific `PredictionBar` placeholder aria-label instead.
- `npm run format:check` flagged pre-existing line-wrap issues in the two test files this story touched (not introduced by the logic changes) — fixed with `npx prettier --write` on those two files only; nothing outside this story's file list was reformatted.

### Completion Notes List

- All 6 tasks complete, all 5 ACs satisfied. 665/665 tests pass (646 pre-story baseline + 19 new: 10 in new `formatTimeAgo.test.ts`, +1 net in `NoConfidentPick.test.tsx` (1 test rewritten to assert the fixed behavior, 1 new test added), +4 in `fight.test.ts` (Sentry capture/no-capture/error-swallow cases), +4 net in `FightPageTemplate.test.tsx` (1 test rewritten, 4 new)). Lint, typecheck, and format:check all clean.
- `formatTimeAgo.ts`: new pure utility, camelCase-named to match this directory's actual (not documented) convention; explicit `now` parameter keeps every test deterministic.
- `NoConfidentPick.tsx`: added `subMessage?: string`; sub-line now only defaults to the hardcoded confidence-threshold copy when both `message` and `subMessage` are omitted (the original default-everything call site — `PredictionBar`'s `confident === false` branch — is untouched and its two tests still pass unmodified).
- `fight.ts`: added a non-fatal `captureMessage("ml_prediction_unavailable", ...)` call (first Sentry call site anywhere in `app/`), gated on `!predictionRow && fightRow.status !== "completed"`, wrapped in try/catch so a Sentry-side failure can never break the page. No schema or query change — reuses the already-selected `fightRow`/`predictionRow`.
- `FightPageTemplate.tsx`: `FightHero`'s prediction block now branches on `fight.status !== "completed" && prediction === null` to render `<NoConfidentPick message="Prediction temporarily unavailable" />` instead of falling through to `PredictionBar`'s generic placeholder; when a prediction exists on a non-completed fight, a new mono "Prediction last updated {formatTimeAgo(...)}" kicker renders below the existing bar/why/calibration block. The `fight.status === "completed"` (Story 4.9 result-revealed) branch is completely untouched.
- Confirmed by test: `FightPageTemplate.test.tsx`'s pre-existing "renders no marker sentence for a completed fight with no recorded outcome yet" test (completed + no prediction) and both default-state `NoConfidentPick.test.tsx` tests pass byte-for-byte unmodified, exactly as the story's scope boundary required.
- No `packages/ml-service` (Python) changes — this story was entirely web-layer presentation, as scoped.

### Post-Review Patch Notes

- Code review (3-layer: Blind Hunter, Edge Case Hunter, Acceptance Auditor) found 1 decision-needed, 6 patches (after the decision was resolved and converted), 4 deferred, 5 dismissed (including 2 false positives caused by a transcription error in one reviewer's prompt, verified against the actual file and the passing test suite before dismissing).
- Decision resolved by Calvin: narrow both the Sentry gate and the `NoConfidentPick` branch from `fight.status !== "completed"` to `fight.status === "scheduled"` — a cancelled fight will never get a prediction (same as a completed fight), so it now falls through to the pre-existing generic placeholder with no Sentry capture, instead of getting a misleading "temporarily unavailable" message and an indefinite false alert.
- All 6 patches applied: the scheduled/cancelled narrowing above; fixed a misleading doc comment on `NoConfidentPick`'s `subMessage` (code was already correct); moved `crypto.randomUUID()` outside the Sentry `try` block so a UUID-generation failure can't silently swallow the capture; added a `<time dateTime>` wrapper to the kicker; added a trailing period to "Prediction temporarily unavailable." for copy consistency; added the two missing tests (axe on the kicker state, kicker rendering when `confident === false`) plus new cancelled-fight fixtures/tests in both `fight.test.ts` and `FightPageTemplate.test.tsx`.
- Final regression: 670/670 tests pass (665 post-implementation + 5 more from the patch round), lint/typecheck/format all clean.

### File List

- `app/lib/utils/formatTimeAgo.ts` (new)
- `app/lib/utils/formatTimeAgo.test.ts` (new)
- `app/components/atomic/NoConfidentPick.tsx` (modified — added `subMessage` prop + conditional sub-line rendering; doc comment fixed in review)
- `app/components/atomic/NoConfidentPick.test.tsx` (modified — 1 test rewritten, 1 new test)
- `app/lib/db/queries/fight.ts` (modified — Sentry `captureMessage` import + non-fatal capture call after step 7; gate narrowed to `"scheduled"` and `requestId` hoisted out of the `try` in review)
- `app/lib/db/queries/fight.test.ts` (modified — `@sentry/nextjs` mock + 5 new tests, including a cancelled-fight case added in review)
- `app/components/templates/FightPageTemplate.tsx` (modified — `FightHero`'s prediction block restructured; imports `NoConfidentPick` + `formatTimeAgo`; branch narrowed to `"scheduled"` and kicker wrapped in `<time dateTime>` in review)
- `app/components/templates/FightPageTemplate.test.tsx` (modified — 1 test rewritten, 9 new tests total including the review round's cancelled-fight, `<time>`, confident-false-kicker, and second axe test)

---

## Change Log

| Date | Change |
|------|--------|
| 2026-09-30 | Story created |
| 2026-09-30 | Implementation complete — 665/665 tests pass (646 + 19 new); lint/typecheck/format clean; status → review |
| 2026-09-30 | Code review (3-layer) — 1 decision resolved (narrow scheduled/cancelled handling), 6 patches applied, 4 deferred, 5 dismissed (2 false positives from a reviewer-prompt transcription error). 670/670 tests pass (665 + 5 new); lint/typecheck/format clean; status → done |
