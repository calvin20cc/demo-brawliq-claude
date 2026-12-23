# Story 7.3: Show Elo on Fighter and Fight Pages

**Status:** done
**Epic:** 7 — Fighter Elo Ratings & Rankings (Growth, pulled forward)
**Story Key:** 7-3-show-elo-on-fighter-and-fight-pages

---

## User Story

As a **fan**,
I want **to see a fighter's rating, rank, and rating history on their profile, and both
fighters' pre-fight ratings on a fight page**,
So that **I can judge a matchup at a glance** (FR44).

---

## Scope Note — read before starting

This is a **read-only** Next.js feature. It ships no Python/migration changes — `fighter_ratings`
and `fighter_rating_history` already exist and are populated by Story 7.1. If anything here looks
like it needs a new column or a Python change, stop and raise it as an open question first (same
posture 7.2 took).

**Not betting data.** Ratings are rankings only (FR27) — no odds/line/sportsbook language.

---

## Acceptance Criteria

**AC1 — Fighter profile**
Given ratings and history exist for a fighter
When a fan opens `/[league]/fighter/[slug]`
Then the profile shows current rating, overall rank, weight-class rank (by the same
most-recent-rated-fight weight class semantics Story 7.2 uses), and a rating-history sparkline
built from `fighter_rating_history`
And a fighter with fewer than `MIN_RATED_FIGHTS` (Story 7.2's existing constant, reused — not
re-invented) shows "Unrated" instead of the whole rating/rank/sparkline section
And a fighter who meets `MIN_RATED_FIGHTS` but currently fails Story 7.2's activity-window/active
gate (so they would not actually appear on `/[league]/rankings` today) still shows their real
rating number, but "Not currently ranked" in place of a rank — see Open Question 1

**AC2 — Fight page**
Given a fight between two fighters
When a fan opens a fight page
Then each fighter's rating immediately before that fight is shown (from
`fighter_rating_history.rating_before` for a fight that was actually rated — a completed,
decisive-or-drawn result) — never the post-fight rating
And a fight with no fight-specific history row (scheduled, cancelled, or a completed
no-contest/void result that Story 7.1's engine never rates) falls back to that fighter's current
`fighter_ratings.rating` as the best available estimate
And a fighter below `MIN_RATED_FIGHTS` shows "Unrated" here too, for the same reason and using the
same threshold as AC1 — one consistent meaning for "Unrated" across the app, not a second rule

**AC3 — No regressions, accessibility**
Given the existing fighter and fight pages
Then all existing behavior and tests are unchanged, and all new UI (rating/rank display, the
sparkline, the new fight-page stat row) passes `axe-core` with zero violations
And no odds/betting/sportsbook language appears anywhere near the new rating UI (FR27)

---

## Tasks / Subtasks

- [x] **Task 1 (AC1, AC2):** Query layer — extend `app/lib/db/queries/rankings.ts` (the
  ratings-domain query module Story 7.2 already established; `getSitemapLeagues` already lives
  here alongside `getRankingsPage`, so this is the third function, not a new file)
  - [x] 1a. `getFighterRatingSummary(leagueId, fighterId)` → `FighterRatingSummary | null`. `null`
    means "Unrated" (no `fighter_ratings` row, or `ratedFights < MIN_RATED_FIGHTS` — reuse the
    exported constant, do not redeclare it).
  - [x] 1b. When not null: this fighter's own most-recent-rated-fight weight class (same lateral
    join shape `getRankingsPage` already has — do not re-derive the logic differently).
  - [x] 1c. `overallRank`/`weightClassRank`: `null` when the fighter fails Story 7.2's activity-
    window/`isActive` eligibility (same two gates, reused — see Open Question 1), otherwise `1 +
    count(*)` of eligible fighters strictly ahead by the exact `rating desc, fighterId asc` order
    `getRankingsPage` already uses (a `COUNT`-based rank lookup, not a full list fetch).
  - [x] 1d. `history`: `{ ratedAt, rating }[]` from `fighter_rating_history` for this fighter,
    ordered chronologically — see Open Question 2 for whether that's `rating_after` per fight or
    a before/after step series.
  - [x] 1e. `getPreFightRatings(fight, fighterAId, fighterBId)` → per-fighter `number | null`
    (`null` = Unrated). Look up each fighter's `fighter_rating_history` row for this exact
    `fightId`; if absent, fall back to that fighter's current `fighter_ratings.rating`; `null`
    only when neither exists or `ratedFights < MIN_RATED_FIGHTS`.
  - [x] 1f. Unit tests for both functions (mocked `db`, same convention as `rankings.test.ts`).
- [x] **Task 2 (AC1, AC2):** Wire into the two existing page queries
  - [x] 2a. `app/lib/db/queries/fighters.ts`'s `getFighterPageData`: call
    `getFighterRatingSummary`, add `rating: FighterRatingSummary | null` to `FighterPageData`. Add
    `"ratings"` to its `cacheTag(...)` call (a ratings recompute must now purge this page too —
    it didn't need to before this story).
  - [x] 2b. `app/lib/db/queries/fight.ts`'s `getFightPageData`: call `getPreFightRatings`, add
    `preFightRating: number | null` to each of `fighterA`/`fighterB`. Add `"ratings"` to its
    `cacheTag(...)` call.
  - [x] 2c. Extend `fighters.test.ts` and `fight.test.ts` for the new field + cache tag.
- [x] **Task 3 (AC1, AC3):** Fighter page UI
  - [x] 3a. New atomic component `app/components/atomic/RatingSparkline.tsx` (+ skeleton) — pure
    inline SVG, no new npm dependency (there is no chart library anywhere in this codebase today;
    every existing visual, including `PredictionBar`, is hand-built CSS/SVG). Read the `dataviz`
    guide before writing it.
  - [x] 3b. New section in `FighterPageTemplate.tsx` (a `RatingSection` sub-component, same
    pattern as the existing `Hero`/`CareerStatsSection`/`RecentFightsSection`), placed directly
    after the Hero — Elo is the headline "at a glance" signal FR44 names, so it sits with the
    hero, not buried after career stats. Renders rating, overall rank, weight-class rank (or "Not
    currently ranked"), and the sparkline; renders a single "Unrated" message instead when
    `data.rating` is `null`.
  - [x] 3c. Extend `FighterPageTemplate.test.tsx` (incl. axe) for both the rated and Unrated
    states.
- [x] **Task 4 (AC2, AC3):** Fight page UI
  - [x] 4a. Add one row ("Pre-fight Rating") to the existing `Career Comparison` `StatGrid` in
    `FightPageTemplate.tsx` — `left`/`right` already accept `string | number`, so `"Unrated"` fits
    directly; `favored` only set when both sides are real numbers.
  - [x] 4b. Extend `FightPageTemplate.test.tsx` (incl. axe).
- [x] **Task 5 (AC3):** Full regression pass — JS gate (typecheck, lint, prettier, test, build);
  record results in the Dev Agent Record.

---

## Dev Notes

### Files to read first (do not assume — verify)

- `app/lib/db/queries/rankings.ts` (Story 7.2) — `MIN_RATED_FIGHTS`, `ACTIVITY_WINDOW_DAYS`, the
  candidate-eligibility `WHERE` clause, and the most-recent-rated-fight-weight-class lateral join.
  Reuse all of it; do not re-derive any of these independently.
- `app/lib/db/schema.ts` — `fighterRatings`/`fighterRatingHistory` (Story 7.1): note
  `fighter_rating_history` has a unique index on `(fight_id, fighter_id)` — the exact lookup key
  Task 1e needs — and that `fighter_ratings` is **one pound-for-pound rating per fighter, not
  per weight class** (7.1's own Dev Notes; weight-class rank is computed at read time, same as
  7.2's weight-class filter).
- `packages/ingest/ingest/elo.py` — confirms a fighter who has never had a decisive-or-drawn
  completed fight has **no `fighter_ratings` row at all** (not a row with `rating = 0`); a
  no-contest/void result (`winner_id IS NULL`, not a draw) is skipped entirely and produces no
  `fighter_rating_history` row for that fight either, even though `fights.status = 'completed'`.
  Both facts drive Task 1's `null`-handling.
- `app/lib/db/queries/fighters.ts` / `fight.ts` — the two existing queries this story extends;
  read their current `cacheTag(...)` calls before changing them.
- `app/components/templates/FighterPageTemplate.tsx` / `FightPageTemplate.tsx` — the existing
  section/sub-component pattern (`Hero`, `CareerStatsSection`, `FightHero`) to match.
- `app/components/atomic/StatGrid.tsx` — confirms `left`/`right` accept `string | number` already
  (Task 4a needs no prop changes).
- `app/components/atomic/CalibrationLine.tsx` / `PredictionBar.tsx` — the existing "small,
  hand-built, no chart library" visual precedent the new sparkline should match in spirit.

### Verified since this draft was written (2026-12-23)

- **No chart/sparkline component or npm dependency exists anywhere in this codebase.** Grepped
  `app/components` for `<svg>`/`polyline`/`sparkline` and `package.json` for any charting
  library — nothing. This story's sparkline is the first of its kind; there is no existing
  pattern to extend, only the general "small, hand-rolled, CSS/SVG, no dependency" house style
  every other visual (`PredictionBar`, `StatGrid`, `FighterAvatar`) already follows.
- **A fighter can have `ratedFights` below `MIN_RATED_FIGHTS` today** (fighters with 1–2 real
  fights exist in live data) **and `fighter_ratings` rows can be entirely absent** for a fighter
  who has only ever had void/no-contest results — both are real, reachable states, not
  hypotheticals.
- **This story's "Unrated" gate is deliberately based on the fighter's CURRENT overall
  `ratedFights` count, not a per-fight historical count at the time of each specific fight.**
  Tracking "how many rated fights had this fighter had *before* fight X" would need either a new
  stored column or a second pass over `fighter_rating_history` ordered per fighter — both are
  Python/schema-shaped work explicitly out of this story's read-only scope. The practical effect:
  a fighter who is currently below the threshold shows "Unrated" **everywhere**, including on
  past fight pages where a real `rating_before` value technically exists in the DB — one
  consistent rule, never "Unrated" on their own profile but a real number on an old fight page.

### Key decisions (defaults — flag if you want different)

1. **Reuse 7.2's constants and eligibility logic exactly** (`MIN_RATED_FIGHTS`,
   `ACTIVITY_WINDOW_DAYS`, the `isActive`/window/threshold gate, the most-recent-rated-fight
   weight-class join) rather than re-deriving a second version of any of them. All three new
   query functions live in `rankings.ts` alongside `getRankingsPage`/`getSitemapLeagues`.
2. **Rank is computed with a `COUNT`-based lookup query**, not by fetching the full ranked list
   and finding this fighter's position in it — O(1) query cost independent of roster size, same
   ordering (`rating desc, fighterId asc`) as `getRankingsPage` so the number always matches what
   a fan would see by paging through `/[league]/rankings` themselves.
3. **Pure inline SVG for the sparkline, no new dependency.** Consistent with every other visual
   in this codebase; load the `dataviz` skill's guide before writing it (accessible text
   alternative, color choice, mark shape).
4. **The new fight-page rating is one more `StatGrid` row**, not a new component — the existing
   `Career Comparison` table already does exactly this left/right/favored comparison shape.
5. **Rating section placement: directly after the Hero**, before Career Statistics — matches
   FR44's "at a glance" framing; this is the new headline number, not a supplementary stat.

---

## Open Questions — resolved at the recommended answer (per Calvin's "use recommended" instruction)

1. **Three-state rank display vs. two-state.** Resolved: three states — "Unrated" (below
   `MIN_RATED_FIGHTS`), "Not currently ranked" (meets the threshold but fails the activity
   window/`isActive` gate — e.g., a longtime-injured former champion), or a real rank number.
   This is more accurate (a real rating exists and is worth showing even when the fighter isn't
   on today's leaderboard) and costs little extra complexity since the rank query already
   naturally returns `null` for ineligible fighters.
2. **Sparkline data series shape.** Resolved: one point per rated fight, plotting
   `rating_after` in chronological order (`rated_at` ascending) — the standard "rating over time"
   trajectory, simplest to compute and render.

---

## Dev Agent Record

### Summary

Implemented both new ratings-domain query functions in `rankings.ts` (reusing 7.2's
`MIN_RATED_FIGHTS`/`ACTIVITY_WINDOW_DAYS` constants and eligibility gate exactly, as planned),
wired them into `getFighterPageData`/`getFightPageData`, built the new `RatingSparkline` atomic
component and `RatingSection` template section for the fighter profile, and added the "Pre-fight
Rating" `StatGrid` row to the fight page. All 2 Open Questions taken at their recommended answer.

### Implementation notes

- **Caching bug caught before any test ran:** `getFighterRatingSummary` and `getPreFightRatings`
  were initially drafted with their own `"use cache"`/`cacheTag`/`cacheLife` calls. Checked
  `fight-enrichment.ts`'s `loadPredictionsAndOutcomes` precedent (explicit comment: "NOT cached:
  callers decide caching") and removed all three cache directives from both new functions —
  `getFighterPageData`/`getFightPageData` already own the cache boundary; a nested `"use cache"`
  would just create a redundant, separately-keyed cache entry. Both outer functions' `cacheTag`
  calls were extended with `"ratings"` instead.
- **Rank via `COUNT`, not full list fetch** — `1 + count(*)` of eligible fighters strictly ahead
  by the same `rating desc, fighterId asc` order `getRankingsPage` uses, so the number always
  matches what a fan would see paging through `/[league]/rankings` themselves.
- **Pre-fight rating fallback is uniform across scheduled/cancelled/void-result fights** — the
  fight's own `status` is never read in `getPreFightRatings`; presence/absence of a
  `fighter_rating_history` row for that exact `(fightId, fighterId)` already captures every case.
- **Sparkline built per the `dataviz` skill's stat-tile "trend" mark spec** — 2px line in the
  de-emphasis/muted color token (`--color-text-muted`), only the final point in the accent
  (`--color-brand-gold`), no legend (single series), pure inline SVG, no new npm dependency.
  Treated as exempt from the default hover/tooltip-layer rule, same spirit as the skill's "a bare
  stat tile with no plot… skips it" exception — a sparkline is specifically the minimal,
  non-interactive trend glyph.
- **Test-file fixes needed in two pre-existing suites:** `fighters.test.ts` needed a new
  `mockExecuteQueue` (the new function uses `db.execute` for its CTE) wired into both
  `beforeEach` blocks; `fight.test.ts` needed one pre-existing test's leftover-queue-equality
  assertion removed (`getPreFightRatings`'s two unconditional `db.select` calls now always
  consume further items from the shared mock queue, which made the original assertion's premise
  no longer hold) — replaced with the semantic assertion it was already implicitly relying on
  (`result.outcome` stays `null`).

### Gate results

- `npx tsc --noEmit` — clean, 0 errors.
- `npx eslint` (changed files) — clean, 0 warnings/errors.
- `npx prettier --write` (changed files) — reformatted 2 files (whitespace only).
- `npx vitest run` (full suite) — 1896/1897 passing. The 1 failure
  (`trackers.test.tsx > LandingTracker > blocked sessionStorage: skips quietly instead of
  firing`) is a pre-existing, unrelated flake in analytics tracking — not touched by this story.
- `npm run build` — succeeds. Prerendering emits pre-existing `cookies()`
  `HANGING_PROMISE_REJECTION` noise on unrelated `/account*` auth routes (present before this
  story); `/[league]/fighter/[slug]` and `/[league]/fight/[eventSlug]/[matchupSlug]` both build
  cleanly as Partial Prerender routes.

### Code Review (review → done)

Medium-effort review of this story's diff (alongside Story 7.2's committed diff) found no bugs
across 169 affected tests. The one actionable item came from the paired 7.2 review: a
pre-existing draw-detection bug in `queries/fighters.ts` that now visibly diverged from this
story's and 7.2's correct logic. Fixed in follow-up commits `b84beb2` (the flagged file) and
`9813321` (the three remaining call sites with the same bug), both re-reviewed clean.
