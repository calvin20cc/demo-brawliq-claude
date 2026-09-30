# Story 4.9: Implement Post-Fight Result-Revealed View

**Status:** done
**Epic:** 4 — ML Predictions & Trust Layer
**Story Key:** 4-9-implement-post-fight-result-revealed-view

---

## User Story

As a **fan returning the morning after a card**,
I want **fight pages and event pages to show predictions next to actual results**,
So that **calibration intuition builds over weeks** (Journey 4 mechanics).

---

## Scope Note — read before starting

epics.md's Story 4.9 AC bundles this work with *"the calibration view aggregates these across cards and surfaces the running accuracy by weight class."* That aggregate-view piece has **zero existing page, route, component, or UX-spec anywhere in the repo** (confirmed by exhaustive search — `CalibrationLine` is strictly per-fight/per-bucket). Per Calvin's decision (2026-09-29), it is **out of scope for this story** and has been carved out into its own backlog story, **4-11-build-aggregate-calibration-view-by-weight-class**, to get a proper UX design pass first. This story (4.9) covers everything else in the original AC: the webhook-driven `prediction_outcomes` UPSERT, the `PredictionBar` `result`-variant marker, wiring it into `FightHero` and `FightCard`, and the event-page roll-up tally.

---

## Acceptance Criteria

**AC1 — Fight results trigger a `prediction_outcomes` UPSERT**
Given a fight's row is written with `status = "completed"` (this can arrive as either an **INSERT** — the common case, since the UFCStats ingest source only lists already-completed events — or an **UPDATE**, for a fight that was ingested while `scheduled` and later re-ingested with a result)
When the ML service's `/webhooks/fights` endpoint receives that event
Then it UPSERTs a `prediction_outcomes` row: `fightId`, `actualWinnerId` (from `record.winner_id`, nullable — `null` represents a draw/no-contest), `completedAt` (the time the webhook processed the event)
And the UPSERT is idempotent (`ON CONFLICT (fight_id)`, matching the existing UNIQUE index)
And `/api/revalidate` is called afterward so the fight and event pages reflect the new outcome without waiting for cache TTL

**AC2 — Webhook now accepts `UPDATE` events (not just `INSERT`)**
Given the current `/webhooks/fights` endpoint rejects any `payload.type != "INSERT"` with `{"queued": false, "reason": "not_an_insert"}`
Then it must also accept `"UPDATE"` — both types validate `table == "fights"`, extract `fight_id`, and (unchanged from today) unconditionally queue prediction generation
And only a genuinely unsupported type/table combination returns the "not handled" 202 response (rename the reason code — it's no longer accurate to call it `"not_an_insert"` once UPDATE is accepted)

**AC3 — `PredictionBar`'s `result` variant renders an outcome marker**
Given a fight has both a prediction and a recorded, non-draw outcome
Then `<PredictionBar variant="result" favoredWon={true|false} .../>` renders a small marker dot at the bar's right edge (favored fighter won) or left edge (favored fighter did not win)
And the marker uses a neutral color token (never red/green, never the brand-gold fill color)
And the marker is `aria-hidden` — the outcome is instead conveyed via an appended aria-label sentence (non-color-dependent, matches this component's existing accessibility pattern)
And when `favoredWon` is omitted (no outcome yet, or a draw/no-contest), no marker renders — the bar looks identical to today's `result`-less-marker state

**AC4 — `FightHero` (fight page) shows the result-revealed state**
Given the fight's `status === "completed"`
Then `FightHero` renders `<PredictionBar variant="result">` instead of `variant="large"`, passing `favoredWon` derived from the prediction + outcome when both exist
And `PredictionWhy`/`CalibrationLine` continue to render exactly as before (unchanged — only the bar variant/marker changes)

**AC5 — `FightCard` (event page) shows the result-revealed state**
Given a fight on an event page has `status === "completed"`
Then its `FightCard` renders `<PredictionBar variant="result">` (instead of `"inline"`), with `favoredWon` when available
And `PredictionWhy` suppression rules from Story 4.8 (`confident !== false`) are unchanged

**AC6 — Event page roll-up tally**
Given an event page has one or more **graded** fights (a fight counts as graded when it has a non-`confident:false` prediction AND a recorded, non-draw outcome)
Then the event header shows an honest tally: `"BrawlIQ went {correct}/{graded} on this card"`
And events with zero graded fights render nothing extra (no empty/zero tally shown)
And draws/no-contests and `confident:false` predictions are excluded from both the numerator and denominator (not graded — see Key Implementation Decisions)

**AC7 — No regression**
Given the full test suite before this story runs 602/602 TS tests (plus the ml-service's own pytest suite)
When all story changes are applied
Then 602 + N TS tests pass, and the ml-service pytest suite passes with its own N new/updated tests, no regressions

---

## Tasks / Subtasks

- [x] **Task 1 (AC1, AC2):** Extend `packages/ml-service/ml_service/routers/webhooks.py`
  - [x] 1a. Change the type/table guard from `if payload.type != "INSERT" or payload.table != "fights":` to `if payload.table != "fights" or payload.type not in ("INSERT", "UPDATE"):`. Rename the rejection reason from `"not_an_insert"` to `"not_a_fights_change"` (update the one existing test that asserts on this string — see Task 6).
  - [x] 1b. Add `from datetime import UTC, datetime` to the imports.
  - [x] 1c. Add a new function `_store_prediction_outcome(fight_id: UUID, record: dict[str, Any]) -> None`, placed near `_generate_and_store_prediction`:
    ```python
    def _store_prediction_outcome(fight_id: UUID, record: dict[str, Any]) -> None:
        """UPSERT prediction_outcomes when a fight's result lands. Idempotent."""
        log_ctx = log.bind(fight_id=str(fight_id))
        try:
            db = get_db()
            db.table("prediction_outcomes").upsert(
                {
                    "fight_id": str(fight_id),
                    "actual_winner_id": record.get("winner_id"),
                    "completed_at": datetime.now(UTC).isoformat(),
                },
                on_conflict="fight_id",
            ).execute()
            log_ctx.info("prediction_outcome_stored")
            revalidate_predictions(str(fight_id), "outcome")
        except Exception as exc:
            log_ctx.error("prediction_outcome_store_failed", error=repr(exc))
    ```
    (`"outcome"` is a sentinel passed as `revalidate_predictions`'s `model_version` param — that function only uses it to build the `Idempotency-Key` header, there's no real model version for an outcome event. Do not modify `revalidate_predictions`'s signature — reuse as-is.)
  - [x] 1d. In the endpoint (`fights_webhook`), after the existing `background_tasks.add_task(_generate_and_store_prediction, ...)` call (**do not remove or gate this call — it stays exactly as it is today, unconditional on status; see Dev Notes for why**), add:
    ```python
    if payload.record.get("status") == "completed":
        background_tasks.add_task(
            _store_prediction_outcome,
            fight_id=fight_id,
            record=payload.record,
        )
    ```
  - [x] 1e. Update the module docstring (line 1, currently `"""POST /webhooks/fights — Supabase fights INSERT webhook listener."""`) to reflect that it now also handles UPDATE and outcome recording.

- [x] **Task 2 (AC1):** Extend `app/lib/db/queries/fight.ts` to read the recorded outcome
  - [x] 2a. Imported `predictionOutcomes`.
  - [x] 2b. Added `PredictionOutcomeData` interface.
  - [x] 2c. Added `outcome: PredictionOutcomeData | null` to `FightPageData`.
  - [x] 2d. Step 9 query, gated on `fightRow.status === "completed"`.
  - [x] 2e. Returned in `FightPageData`. 3 new tests added (maps outcome, null when none, skips query for non-completed fight — 35/35 fight.test.ts pass).

- [x] **Task 3 (AC1):** Extend `app/lib/db/queries/events.ts` to batch-read recorded outcomes
  - [x] 3a. Imported `predictionOutcomes`.
  - [x] 3b. Added `outcome: PredictionOutcomeData | null` to `EventFight` (reused type from `fight.ts`).
  - [x] 3c. Batch-fetch via `inArray`, one query for the whole card.
  - [x] 3d. Mapped into `EventFight.outcome`. 3 new tests added (maps outcome, null when none, batch-not-N+1 with 2 fights — 20/20 events.test.ts pass).

- [x] **Task 4 (AC3, AC4, AC5, AC6):** Add `deriveFavoredWon` to `app/lib/utils/deriveFavoredFighter.ts`
  - [x] 4a. Added, co-located with `deriveFavoredFighter`.
  - [x] 4b. 4 new tests added (7/7 pass).

- [x] **Task 5 (AC3):** Add the outcome marker to `PredictionBar` (`app/components/atomic/PredictionBar.tsx`)
  - [x] 5a. Added `favoredWon?: boolean`.
  - [x] 5b. Marker gated on `variant === "result" && favoredWon !== undefined`; uses the existing, previously-unused `bg-prediction-uncertain` token (part of the same tokenized prediction palette — "warm slate," explicitly documented as no-red/no-green) — no new color introduced. 8px dot at `left: 0px` / `left: calc(100% - 4px)`.
  - [x] 5c. `buildAriaLabel` appends `" {fighter} won."` / `" {fighter} did not win."` when `favoredWon !== undefined`.
  - [x] 5d. Widened `PredictionBarSkeleton`'s variant type + height ternary.
  - [x] 5e. `confident === false` branch untouched. 10 new tests added (25/25 PredictionBar.test.tsx pass).

- [x] **Task 6 (AC1, AC2):** Update `packages/ml-service/tests/test_webhook.py`
  - [x] 6a. Replaced `test_webhook_202_non_insert_event` with `test_webhook_202_unhandled_event` (DELETE) + `test_webhook_202_unhandled_table` (wrong table), both asserting the renamed `"not_a_fights_change"` reason.
  - [x] 6b. Added `test_webhook_202_update_completed_stores_outcome`.
  - [x] 6c. Added `test_webhook_202_insert_completed_stores_outcome`.
  - [x] 6d. Added `test_webhook_202_update_scheduled_no_outcome`.
  - [x] 6e. Added `test_store_prediction_outcome_upserts_and_revalidates`, `test_store_prediction_outcome_null_winner_for_draw`, `test_store_prediction_outcome_swallows_errors`. 18/18 test_webhook.py tests pass; 124/124 full ml-service pytest suite passes; ruff/black clean. mypy shows 4 pre-existing errors in untouched lines (62-63, from Story 4.5) — same supabase-py JSON-typing class of error also present in untouched `predict.py`/`poll.py`; not introduced by this story.

- [x] **Task 7 (AC4):** Wire the result variant into `FightHero` (`app/components/templates/FightPageTemplate.tsx`)
  - [x] 7a. Imported `deriveFavoredWon`.
  - [x] 7b. Computed `favoredWon` (null → undefined conversion).
  - [x] 7c. `variant={fight.status === "completed" ? "result" : "large"}`. 5 new tests added (33/33 FightPageTemplate.test.tsx pass).

- [x] **Task 8 (AC5):** Wire the result variant into `FightCard` (`app/components/composite/FightCard.tsx`)
  - [x] 8a. Added `favoredWon?: boolean`.
  - [x] 8b. `variant={status === "completed" ? "result" : "inline"}`. 4 new tests added (27/27 FightCard.test.tsx pass).

- [x] **Task 9 (AC6):** Wire outcome data + roll-up tally into `EventPageTemplate.tsx`
  - [x] 9a. Imported `deriveFavoredWon`.
  - [x] 9b. `predictionProp.favoredWon` computed.
  - [x] 9c. `gradedFights`/`correctCount` computed before render.
  - [x] 9d. Tally rendered in event header, omitted when zero graded fights. 3 new tests added (17/17 EventPageTemplate.test.tsx pass).

- [x] **Task 10:** Tests (TypeScript) — all sub-items complete, see per-task notes above for counts. Full suite run recorded in Dev Agent Record.

### Review Findings

- [x] [Review][Decision] Predictions are generated unconditionally for every INSERT/UPDATE (unchanged since 4.5, deliberately preserved per Decision 1) — including the common real-world path where a fight arrives already `status: "completed"` via INSERT. This story is the first to publicly *grade* predictions ("BrawlIQ went N/M"), which makes two pre-existing behaviors newly consequential: (1) a "prediction" for an already-decided fight gets generated and graded as if it were a genuine forecast, and (2) since the "latest prediction wins" reduction (from 4.8) has no floor requiring the prediction to predate the outcome, a later model re-run/backfill could silently flip an already-graded verdict. The underlying model computation is leakage-safe by construction (4.3.a's `build_features(fid, t)` contract), so this is not a data-leakage bug — but it is a product-trust question. **Decision:** only grade a prediction whose `generatedAt` predates the outcome's `completedAt` (option c) — prediction generation itself stays unconditional (Decision 1 unchanged), only the grading filter tightens. Folded into the patch below. [packages/ml-service/ml_service/routers/webhooks.py, app/components/templates/EventPageTemplate.tsx]
- [x] [Review][Patch] Roll-up tally and per-card marker disagree on "graded" — `EventPageTemplate.tsx`'s `gradedFights` excludes `confident:false` predictions from the aggregate tally, but `predictionProp.favoredWon` (both in `EventPageTemplate.tsx` and `FightHero` in `FightPageTemplate.tsx`) is derived whenever an outcome exists, with no `confident` check — so a `confident:false` completed fight still renders a won/lost marker + aria-label sentence on its own card while being silently excluded from the headline "BrawlIQ went N/M" claim. Separately, `events.ts`'s outcome batch query (unlike `fight.ts`'s, which gates on `status === "completed"`) isn't gated on fight status at all, so a stale/premature outcome row on a non-completed fight would leak into both the tally and an individual card's marker. **Fixed:** added a shared `isPredictionGraded(prediction, outcome)` helper (confident + decisive outcome + `generatedAt < completedAt`, folding in the decision above) used by both `EventPageTemplate.tsx` and `FightHero`, plus an explicit `fight.status === "completed"` check at both call sites as defense-in-depth; `events.ts`'s outcome query now only fetches for fights whose `status === "completed"` (mirrors `fight.ts`'s gate). [app/components/templates/EventPageTemplate.tsx, app/components/templates/FightPageTemplate.tsx, app/lib/db/queries/events.ts, app/lib/utils/deriveFavoredFighter.ts]
- [x] [Review][Patch] `_store_prediction_outcome`'s docstring claims "Idempotent," but it restamps `completed_at` to the current wall-clock time on every call, including redundant/duplicate webhook deliveries or a later correction (e.g. `winner_id`/`method` fix) that leaves `status` at `"completed"` — silently losing the original completion time on every re-delivery. **Fixed:** the function now checks for an existing row first and only includes `completed_at` in the upsert payload when creating the row for the first time; a repeat call updates `actual_winner_id` only. [packages/ml-service/ml_service/routers/webhooks.py]

- [x] [Review][Defer] Outcome-storage failures in `_store_prediction_outcome` are swallowed silently (log only, no retry/dead-letter/visible incompleteness flag) — consistent with `_generate_and_store_prediction`'s identical fire-and-forget error handling from Story 4.5, not unique to this diff; proper observability/retry is its own feature. [packages/ml-service/ml_service/routers/webhooks.py] — deferred, pre-existing pattern
- [x] [Review][Defer] `buildAriaLabel`'s contract doesn't type-enforce that `favoredWon` requires `probability` to also be defined — unreachable given all current call sites (favoredWon is only ever derived alongside a prediction, which always carries a probability), but worth hardening if a future caller decouples them. [app/components/atomic/PredictionBar.tsx] — deferred, no current reachable path
- [x] [Review][Defer] The marker's `4px` inset offset is a magic number coupled to the `size-2` dot class with no test tying them together — if the dot size ever changes, the offset silently stops centering it; cosmetic/test-hygiene, not a functional defect. [app/components/atomic/PredictionBar.tsx, app/components/atomic/PredictionBar.test.tsx] — deferred, cosmetic
- [x] [Review][Defer] The predictions dedup tiebreak (`desc(generatedAt), desc(id)`, `id` being a random UUID) gives cross-run stability but not a semantically meaningful "correct" pick on a true `generatedAt` tie — inherited unchanged from Story 4.8, not part of this diff, already accepted there as satisfying the actual goal (stop flapping across runs). [app/lib/db/queries/events.ts] — deferred, pre-existing, out of this diff

### Dismissed (refuted on verification)

- Marker uses the same color regardless of win/loss, differing only by position — matches the project's own documented accessibility convention ("position and opacity augment color encoding... never a second color," confirmed in the UX spec); not a bug.
- Outcome batch query's "no reduction needed" comment rests on an "unverified" UNIQUE constraint — the `idx_prediction_outcomes_fight_id` UNIQUE index is real, defined in `schema.ts` since Story 4.2; confirmed by direct inspection.
- `FightCard`'s variant changes based on `status` alone, independent of whether `prediction` data exists — matches Decision 4, an explicit documented design choice, not an oversight.
- Draws are visually indistinguishable from "no result yet" — already an explicit, documented Scope Guardrail in this story ("no dedicated UI treatment for draws is specified").
- Cache-tag mismatch between `revalidate_predictions`'s `["fights","events"]` tags and the TS layer's `"predictions"` tag — already researched and documented in Dev Notes: both `fight.ts`/`events.ts` also tag `"events"`, which the Python call does hit, so invalidation still works.
- Mock-chain tests are coupled to query call order/count rather than verifying predicates — already tracked as a defer item from Story 4.8's code review (`deferred-work.md`), not a new discovery.
- Acceptance Auditor flagged `fight.ts`'s gender/bucket-matching calibration logic as violating AC4's "CalibrationLine unchanged" — false positive: that logic was a Story 4.8 code-review patch, applied and merged into the working tree *before* 4.9 began (nothing has been committed to git this session, so the diff tool built for this review bundled 4.8's already-reviewed changes in with 4.9's). AC4's "unchanged" is relative to 4.9's starting state, which already included that fix.

---

## Dev Notes

### Current State of Files Being Modified

**`packages/ml-service/ml_service/routers/webhooks.py`** (224 lines, full content known) — single endpoint `POST /webhooks/fights`. Today: HMAC-verifies, parses `FightsWebhookPayload`, rejects anything where `type != "INSERT" or table != "fights"` with `{"queued": false, "reason": "not_an_insert"}`, then unconditionally schedules `_generate_and_store_prediction` as a background task for **any** INSERT regardless of the fight's `status`. `_generate_and_store_prediction` (lines 30-91) predicts, derives `calibration_bucket`/`one_line`, UPSERTs `predictions` (`on_conflict="fight_id,model_version"`), and calls `revalidate_predictions(fight_id, model_version)`.

**`packages/ml-service/ml_service/services/revalidator.py`** (71 lines, full content known) — `revalidate_predictions(fight_id, model_version)` POSTs `{"paths": [], "tags": ["fights", "events"]}` to `/api/revalidate` with HMAC + an `Idempotency-Key: f"{fight_id}:{model_version}"` header. Note: it does **not** post the `"predictions"` tag — but since both `fight.ts` and `events.ts` already tag their cache scopes with `"events"` too, this still fully invalidates both pages. This is a pre-existing quirk, not something to fix here — reuse the function as-is (see Task 1c's `"outcome"` sentinel).

**`packages/ml-service/ml_service/poll.py`** — unrelated to this story. It only polls `status = "scheduled"` fights to catch missed *prediction* generation; it has no analog for detecting newly-completed results, and this story does not add one (Supabase webhook is the only trigger for `prediction_outcomes`, no poll-loop fallback for it — out of scope, not mentioned in the AC).

**`app/lib/db/schema.ts:211-229`** — `predictionOutcomes` table already exists (built in Story 4.2, done): `fightId` (FK, UNIQUE), `actualWinnerId` (nullable — draw/NC), `completedAt` (notNull). **No migration needed for this story.** Confirmed via exhaustive search: no TypeScript code anywhere reads or writes this table yet (only its schema definition and a schema-completeness test reference it) — this story is the first consumer.

**`app/components/atomic/PredictionBar.tsx`** (91 lines, full content known) — the `"result"` variant is currently a **stub**: it only affects bar height (`h-3`, same as `"large"`, via the line-40 ternary). There is no marker/dot/outcome prop or rendering logic at all today, despite Story 4.6's AC listing "Result-revealed" as one of three required `PredictionBar` states — this story is what actually builds it out. `PredictionBarSkeleton`'s type signature doesn't even include `"result"` (`variant?: "large" | "inline"`) — pre-existing gap, fixed here (Task 5d).

**`app/components/composite/FightCard.tsx`** (155 lines, full content known) — always renders `<PredictionBar variant="inline" .../>` regardless of `status`; `FightCardPrediction` (this story's Task 8a target) currently has `probability?`, `favoredFighterName?`, `confident?`, `oneLine?` — no outcome field.

**`app/components/templates/FightPageTemplate.tsx`**, `FightHero` sub-component — always renders `<PredictionBar variant="large" .../>` regardless of `status`; the existing `resultLine` computation (completed-fight winner/method/round text) is separate, unaffected, and untouched by this story.

**`app/components/templates/EventPageTemplate.tsx`** — the event header section (lines ~36-46) already renders a `{fights.length}-fight card` kicker; the roll-up tally slots in next to it. No aggregation logic exists in this file today — every per-fight value (`resultProp`, `predictionProp`) is computed independently inside the `fights.map(...)` block.

### Key Implementation Decisions

**Decision 1 — Accept the webhook on both INSERT and UPDATE, and do NOT gate the existing (unconditional) prediction-generation call on status.** Research confirmed the UFCStats ingest source's `discover()` only lists *completed* events, so most real-world "a fight's result is recorded" events actually arrive as an **INSERT** with `status: "completed"` already set, not a later UPDATE. Gating prediction generation on `status === "scheduled"` would be a natural-seeming cleanup, but it risks silently changing 4.5's already-shipped, already-tested behavior for a case not in this story's AC — deliberately left alone. The wasted prediction-regeneration for an already-decided fight is a pre-existing, harmless (idempotent UPSERT) inefficiency, not introduced by this story.

**Decision 2 — `completedAt` = webhook-processing time, not a "true" fight-end timestamp.** There is no column anywhere (fights, events) recording the actual real-world time a fight ended — only the event's date. `datetime.now(UTC)` at the moment the webhook processes the result is the most defensible available proxy ("when we found out"), and matches the column's actual semantic use (it's read nowhere yet, so there's no existing consumer expectation to violate).

**Decision 3 — Draws/no-contests and `confident:false` predictions are excluded from grading (AC6).** A draw means the favored fighter didn't "win," but grading it as a miss conflates "wrong pick" with "no winner to be right or wrong about" — excluded entirely (neither hit nor miss), matching common sports-prediction UX conventions of not grading pushes. `confident:false` fights are excluded because the system explicitly declined to make a confident pick on them (`NoConfidentPick`/suppressed `PredictionWhy`) — grading them anyway would contradict that restraint messaging. This mirrors `deriveFavoredWon`'s own `null` return for draws, reused directly in the tally computation.

**Decision 4 — `FightCard`'s `result` variant is thicker (`h-3`) than its normal `inline` (`h-1.5`).** The UX spec's variant table doesn't scope `"result"` to fight-hero-only placement, and both 4.7's and 4.8's forward-pointers explicitly name `FightCard` as a `result`-variant integration point. The slightly thicker bar for completed fights on the event page is accepted as intentional — a completed fight's revealed result plausibly deserves marginally more visual weight than a still-pending prediction.

**Decision 5 — Marker rendering is gated on `variant === "result"`, not on `favoredWon` alone.** Keeps the marker a `result`-specific behavior (matching the UX spec's variant table literally: "`result` (with outcome dot)"), rather than making it a variant-agnostic prop that happens to also work on `"large"`/`"inline"`.

**Decision 6 (added during code review) — "Graded" requires `prediction.generatedAt < outcome.completedAt`, not just a non-suppressed prediction + decisive outcome.** Both reviewers independently flagged that this story is the first to publicly grade predictions, which makes a pre-existing, deliberately-preserved 4.5 behavior (predictions generate unconditionally, including for already-completed fights) newly consequential — a post-hoc "forecast" could be graded as if genuine, and a later model re-run could retroactively flip an already-graded verdict. Rather than touch the webhook's generation logic (Decision 1 stays as-is), grading itself is tightened: a prediction only counts toward the roll-up tally or a per-card marker when it was actually generated before the outcome was recorded. Implemented as a shared `isPredictionGraded(prediction, outcome)` helper (checks `confident`, decisive outcome, and the timing floor) used by both `EventPageTemplate` and `FightHero`, each also defensively re-checking `fight.status === "completed"` even though the query layer already gates on it.

### Scope Guardrails — OUT OF SCOPE for 4.9

- The aggregate "calibration view... running accuracy by weight class" — carved out to **Story 4-11** (see Scope Note above).
- Gating `_generate_and_store_prediction` on fight status (Decision 1) — pre-existing behavior, not touched.
- A poll-loop fallback for missed result-recording webhooks — not in the AC; only the webhook path is specified.
- Any change to `revalidate_predictions`'s signature or tag list — reused as-is.
- Draw/no-contest handling beyond "exclude from grading" — no dedicated UI treatment for draws is specified.

---

## References

- [Source: _bmad-output/planning-artifacts/epics.md#Story-4.9] Story AC (as originally written, before the calibration-view scope split)
- [Source: _bmad-output/planning-artifacts/ux-design-specification/component-strategy.md:22-28] PredictionBar anatomy/variants including "result (with outcome dot)"
- [Source: _bmad-output/planning-artifacts/ux-design-specification/ux-consistency-patterns.md:119-126] "Result-revealed (post-fight) | Small marker dot on the probability bar showing actual outcome. Neutral colors, never red/green."
- [Source: packages/ml-service/ml_service/routers/webhooks.py] Webhook endpoint to extend
- [Source: packages/ml-service/ml_service/services/revalidator.py] `revalidate_predictions` — reuse, do not modify
- [Source: packages/ml-service/tests/test_webhook.py] Existing test to rework (`test_webhook_202_non_insert_event`) plus new tests
- [Source: packages/ingest/ingest/sources/ufcstats.py:56-62] `discover()` — confirms completed-event results usually arrive via INSERT, not UPDATE
- [Source: app/lib/db/schema.ts:211-229] `predictionOutcomes` table (built in Story 4.2, unconsumed until now)
- [Source: app/components/atomic/PredictionBar.tsx] `result` variant stub to build out
- [Source: app/components/composite/FightCard.tsx] `FightCardPrediction`/inline-variant call site
- [Source: app/components/templates/FightPageTemplate.tsx] `FightHero`'s large-variant call site
- [Source: app/components/templates/EventPageTemplate.tsx] Roll-up tally insertion point
- [Source: app/lib/utils/deriveFavoredFighter.ts] Existing helper (Story 4.8) — add `deriveFavoredWon` alongside it
- [Source: _bmad-output/implementation-artifacts/4-8-integrate-inline-predictions-into-fightcard-on-event-pages.md, 4-7-integrate-predictions-into-fighthero-on-fight-pages.md] Both explicitly forward-pointer to Story 4.9 for the result/outcome marker

---

## Dev Agent Record

### Agent Model Used

Claude Sonnet 5 (claude-sonnet-5)

### Debug Log References

- `test_webhook_202_non_insert_event` had to be replaced, not just extended — its own assertion (`type: "UPDATE"` rejected) became incorrect the moment AC2 was implemented. Split into `test_webhook_202_unhandled_event` (DELETE) and `test_webhook_202_unhandled_table` (wrong table) to preserve coverage of the "genuinely unhandled" branch.
- `fight.test.ts`'s and `events.test.ts`'s existing fixtures all use `status: "completed"`/`FIGHT` with `status: "scheduled"` respectively — adding the new outcome query (gated on `status === "completed"`) meant every pre-existing "happy path" test in `fight.test.ts` now also fires a 9th query; since nothing was pushed for it, it pops `[]` harmlessly (verified no regressions) — no fixture changes were needed for the pre-existing tests themselves, only for new dedicated outcome tests.
- `EventPageTemplate.test.tsx` and `FightPageTemplate.test.tsx`'s `EventFight`/`FightPageData` fixtures required `outcome: null` added (new required field) — caught by `tsc --noEmit`, not by vitest (JS runtime doesn't enforce it), which is why typecheck was run explicitly before considering tests complete.

### Completion Notes List

- All 10 tasks complete. TypeScript: 646/646 tests pass (602 pre-story baseline + 44 new, including review-round additions). ml-service: 125/125 pytest pass (19/19 in `test_webhook.py`). Typecheck, lint, format (TS) and ruff/black (Python) all clean.
- `webhooks.py`: now accepts `INSERT`/`UPDATE` fights events; `_store_prediction_outcome` UPSERTs `prediction_outcomes` when `status === "completed"`, reusing `revalidate_predictions` with an `"outcome"` sentinel. Existing unconditional prediction-generation call left untouched (Decision 1). Review-round fix: `completed_at` is now only stamped on first creation of the row (checks for an existing row before deciding whether to include it in the upsert payload) — a repeat call only updates `actual_winner_id`.
- `fight.ts`/`events.ts`: both now read `prediction_outcomes` (single lookup gated on completed status / batch `inArray` respectively), reusing the shared `PredictionOutcomeData` type. Review-round fix: `events.ts`'s outcome query now also gates on fight status (only queries for fightIds whose status is `"completed"`), matching `fight.ts`'s symmetry. `PredictionData` gained a `generatedAt` field (needed for the grading-integrity fix below).
- `deriveFavoredFighter.ts`: added `deriveFavoredWon`, and (review round) `isPredictionGraded` — a shared predicate (confident + decisive outcome + `generatedAt < completedAt`) used by both templates so the roll-up tally and the per-card marker can never disagree on what counts as graded.
- `PredictionBar.tsx`: `result` variant now renders an 8px marker dot using the previously-unused, already-tokenized `bg-prediction-uncertain` color (no new color introduced); aria-label appends outcome text; `PredictionBarSkeleton` widened to include `"result"`.
- `FightHero`/`FightCard`/`EventPageTemplate`: all three switch to the `result` variant for completed fights and pass `favoredWon` only when `isPredictionGraded` (+ an explicit `fight.status === "completed"` defense-in-depth check) is true. `EventPageTemplate` additionally computes and renders the "BrawlIQ went X/Y on this card" roll-up using the same shared predicate.
- mypy shows 4 pre-existing errors (supabase-py JSON-typing class of issue, same as untouched `predict.py`/`poll.py`) — not introduced by this story, not touched.
- `next build` not re-verified — same sandbox network-egress limitation to the live Supabase DB noted in Story 4.8; typecheck/lint/test all pass, which is the gate this project has used for prior stories under the same constraint.
- Scope note: the aggregate "calibration view... running accuracy by weight class" from epics.md's original Story 4.9 AC was descoped to a new backlog story (**4-11-build-aggregate-calibration-view-by-weight-class**) per Calvin's decision during story creation — zero existing page/route/UX-spec for it anywhere in the repo.
- Code review (3-layer): 1 decision resolved (grading-integrity — only grade pre-completion predictions), 2 patches applied (graded/marker consistency + status gating; `completed_at` preservation), 4 deferred (pre-existing/cosmetic), 7 dismissed (refuted on verification — see story's Review Findings section). One process note surfaced to the user: nothing had been committed to git across Stories 4.8+4.9, which caused one false-positive Acceptance Auditor finding (a 4.8 patch misattributed to 4.9's scope) — recommended committing both stories now to keep future diffs cleanly scoped.

### File List

- `packages/ml-service/ml_service/routers/webhooks.py` (modified — accepts UPDATE, new `_store_prediction_outcome`, `completed_at` preserved across repeat calls)
- `packages/ml-service/tests/test_webhook.py` (modified — replaced 1 test with 2, added 9 new total)
- `app/lib/db/queries/fight.ts` (modified — `PredictionOutcomeData` interface + `generatedAt` on `PredictionData`, outcome query)
- `app/lib/db/queries/fight.test.ts` (modified — outcome fixtures + tests)
- `app/lib/db/queries/events.ts` (modified — batch outcome query gated on completed status, `generatedAt` on mapped prediction)
- `app/lib/db/queries/events.test.ts` (modified — outcome fixtures + tests, including status-gating regression)
- `app/lib/utils/deriveFavoredFighter.ts` (modified — added `deriveFavoredWon` and `isPredictionGraded`)
- `app/lib/utils/deriveFavoredFighter.test.ts` (modified — tests for both new helpers)
- `app/components/atomic/PredictionBar.tsx` (modified — marker rendering, aria-label, skeleton variant widened)
- `app/components/atomic/PredictionBar.test.tsx` (modified — 10 new tests)
- `app/components/composite/FightCard.tsx` (modified — `favoredWon` prop, result-variant switch)
- `app/components/composite/FightCard.test.tsx` (modified — 4 new tests)
- `app/components/templates/FightPageTemplate.tsx` (modified — `FightHero` result-variant switch + `isPredictionGraded`-gated `favoredWon`)
- `app/components/templates/FightPageTemplate.test.tsx` (modified — `outcome: null`/`generatedAt` fixture fields, tests including confident/timing-gate regressions)
- `app/components/templates/EventPageTemplate.tsx` (modified — roll-up tally + `favoredWon` wiring via shared `isPredictionGraded`)
- `app/components/templates/EventPageTemplate.test.tsx` (modified — `outcome: null`/`generatedAt` fixture fields, tests including confident/timing/status-gate regressions)

---

## Change Log

| Date | Change |
|------|--------|
| 2026-09-29 | Story created — scope split: aggregate calibration view carved out to Story 4-11 per Calvin's decision |
| 2026-09-29 | Implementation complete — 634/634 TS tests pass (602 + 32 new), 124/124 ml-service pytest pass; status → review |
| 2026-09-29 | Code review (3-layer) — 1 decision resolved, 2 patches applied (graded/marker consistency + status gating, `completed_at` preservation), 4 deferred, 7 dismissed. 646/646 TS tests pass (602 + 44 new), 125/125 ml-service pytest pass; status → done |
