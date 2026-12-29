# Story 7.5: Ranking Methodology — Weight-Class Segmentation & Recency

**Status:** ready-for-dev
**Epic:** 7 — Fighter Elo Ratings & Rankings (Growth, pulled forward)
**Story Key:** 7-5-ranking-methodology-weight-class-and-recency

---

## User Story

As a **fan**,
I want **rankings that reflect a fighter's standing within their actual weight class and recent
form**,
So that **the ordering reflects real competitive context rather than an artifact of a single,
slow-moving global rating** (refines FR43/FR44).

---

## Background — why this story exists

Filed after a live-data walkthrough surfaced two orderings that read as wrong at a glance:

1. A fighter on a long win streak (Brendan Allen) ranked above his division's actual champion.
2. A fighter who recently lost (Charles Oliveira, to Diego Lopes — confirmed present and correct
   in his displayed fight record, so this is **not** a data-completeness gap) still ranked highly.

Both are explained by how Story 7.1's engine (`packages/ingest/ingest/elo.py`) was deliberately
built, not a bug in it:

- **One rating per fighter per league, never per weight class.** `compute_ratings()` has no
  weight-class concept at all. `/[league]/rankings`'s weight-class filter (Story 7.2) only shows
  fighters whose *most recent rated fight* happened to be in that division — it filters the
  display, it does not compute a division-specific number. A fighter who built a rating fighting
  in one quality-of-competition pool can outrank someone in a harder division entirely on that
  single global number.
- **Standard Elo moves slowly, and there is no recency decay.** K=32 with a 1.2× finish
  multiplier means a single upset loss costs roughly 24–38 points — a small fraction of a
  rating built up over a long career. There is no inactivity penalty, no "weight recent fights
  more" term, and nothing that regresses a long-idle rating toward the mean.

Neither of these is wrong per se — they're standard, well-understood properties of a vanilla Elo
implementation, and 7.1 explicitly shipped "no tuning/backtesting harness" to justify anything
fancier. This story is where that tradeoff gets revisited with real data in front of us.

**Decided (2026-12-29):** both candidate directions are in scope — see Decisions below. The two
changes are materially different in shape and cost but are being taken together; Acceptance
Criteria and Tasks reflect that.

---

## Candidate direction 1 — Per-weight-class ratings

Compute (and store) a **separate Elo rating per (fighter, weight_class)** instead of one
per-fighter number, so a ranking filtered to a division reflects strength within that division
specifically.

Non-trivial design questions this raises, not yet answered:

- **Fighters change weight classes.** Does a fighter moving up/down divisions start fresh at
  `INITIAL_RATING` in the new class, carry over their old rating as a seed, or carry over some
  damped fraction of it? A clean restart undersells a proven fighter moving up; a full carry-over
  overstates how much skill transfers across a weight cut/gain.
- **Cross-division fights still have to update something.** Most fights are within one division,
  but not all (catchweights, a title unification, a one-off). The engine needs a defined rule for
  which rating pool(s) a given fight updates.
- **Schema change.** `fighter_ratings`/`fighter_rating_history` (migration `0016`) are keyed
  `(league_id, fighter_id)`; this needs `weight_class` added to that key, which is an additive
  migration but touches every reader (`rankings.ts`, `FighterPageTemplate`, `predictMatchup.ts`'s
  `resolve_matchup_weight_class`, `predictor.py`'s `_fetch_current_elo_rating`) — a wider blast
  radius than 7.1–7.4 combined.

## Candidate direction 2 — Recency weighting / inactivity decay

Keep one rating per fighter (no schema key change), but change the math so recent results count
more and/or a rating regresses toward some baseline during a long layoff. Smaller blast radius
than direction 1 (stays inside `elo.py`, same table shape), but needs a concrete, defensible
formula — "recent fights should matter more" isn't itself a spec. Candidates to choose from (not
mutually exclusive):

- A higher effective K-factor for a fighter's most recent N fights (recomputed at read time, or
  baked into the stored history).
- Time-based decay applied to `rating` as a function of days since `last_fought_at`, floored at
  some minimum so a long-retired great doesn't collapse to `INITIAL_RATING`.
- A reduced "no-fight" standing distinct from today's binary `ACTIVITY_WINDOW_DAYS` cutoff (today:
  in the list or not; a decay curve would instead fade a rating smoothly).

Either direction (or both) needs a backtest against real historical fight data before shipping —
7.1 explicitly deferred this ("no tuning/backtesting harness"); this story is where that harness
would finally get built, at least informally, to compare candidate formulas against known-good
outcomes (e.g., "does the formula ever rank a recently-dethroned former champion above the fighter
who just beat them for the title") before picking one.

---

## Decisions (Calvin, 2026-12-29)

1. **Which direction(s)? → Both.** Per-weight-class segmentation (direction 1) and
   recency/inactivity decay (direction 2) are both in scope for this story.
2. **Division-move handling → Damped carry-over.** When a fighter's rating-relevant weight class
   changes, their rating in the new division is seeded from a damped fraction of their rating in
   the old one (not a full carry-over, not a fresh `INITIAL_RATING` restart). The exact damping
   fraction is **not yet chosen** — it's a concrete-number question, to be settled by backtesting
   against real division-change fighters already in the data (Volkanovski, Oliveira, Makhachev's
   2021 move to 155) before it's wired in broadly. Start from a round number like 50% as the
   working default and adjust from the backtest, don't ship it un-sanity-checked.
3. **Decay formula → Gradual decay toward 1500, floored.** After some grace period of inactivity,
   a rating drifts a small amount per month toward the 1500 mean, with a floor so it never falls
   below some minimum fraction of its peak (avoids a long-idle former champion collapsing toward
   the mean entirely). The grace period, monthly drift rate, and floor fraction are **not yet
   chosen** — same as above, these are concrete-number questions for the backtest step, not
   something to guess and ship. Cross-check candidate numbers against a few known long-layoff
   returns before picking defaults.
4. **Champion/title-holder signal → Out of scope.** Confirmed explicitly out of scope for this
   story; no new story opened for it (can be raised later if still wanted).

**Carried-over open question:** the concrete damping fraction (point 2) and decay
formula/grace-period/floor (point 3) are deliberately left as numbers-TBD-via-backtest rather than
guessed here — see Task 1 below.

---

## Acceptance Criteria

1. A separate Elo rating is computed and stored per `(fighter, weight_class)`, via an additive
   migration on top of `fighter_ratings`/`fighter_rating_history` (migration `0016`) — not a
   rewrite of that shape.
2. When a fighter's fights move to a new weight class, their rating there is seeded from a damped
   fraction of their rating in the prior division (direction 1, Decision 2) — the fraction is a
   named constant, chosen via Task 1's backtest, not hardcoded as a guess.
3. A fighter's displayed rating decays gradually toward 1500 as a function of time since their
   last fight, floored so it never drops below a minimum fraction of its peak (direction 2,
   Decision 3) — the grace period, monthly rate, and floor are named constants, chosen via Task 1's
   backtest.
4. `getRankingsPage`, `getFighterRatingSummary`, `getPreFightRatings`
   (`app/lib/db/queries/rankings.ts`), `_fetch_current_elo_rating` and `resolve_matchup_weight_class`
   (`packages/ml-service/ml_service/models/predictor.py`), and any fighter-profile rating display
   are all updated to read the weight-class-aware, decay-aware rating — no caller silently keeps
   reading a stale global number.
5. Before the new ratings replace the old ones in any user-facing surface, the damping fraction and
   decay formula are backtested against the real cases named in Decisions 2–3 and spot-checked
   against Calvin's own read of whether the resulting order looks right (e.g., Brendan Allen vs.
   his division's actual champion; Oliveira post-Lopes-loss).
6. No champion/title-holder UI treatment is introduced by this story (Decision 4).

---

## Dev Notes

### Files to read first (do not assume — verify)

- `packages/ingest/ingest/elo.py` — the current engine; both candidate directions change this
  file's core loop, not just its callers.
- `packages/ingest/ingest/ratings.py` — the CLI/persistence layer; direction 1's schema change
  would touch `replace_ratings`/`IngestRepository` here too.
- `supabase/migrations/0016_fighter_ratings.sql` — current `fighter_ratings`/
  `fighter_rating_history` shape; direction 1 needs an additive migration on top of this, not a
  rewrite.
- `app/lib/db/queries/rankings.ts` — every reader of `fighter_ratings.rating` that direction 1
  would need to make weight-class-aware (`getRankingsPage`, `getFighterRatingSummary`,
  `getPreFightRatings`).
- `packages/ml-service/ml_service/models/predictor.py` — `_fetch_current_elo_rating`,
  `resolve_matchup_weight_class`, `predict_matchup` (Story 7.4 + the fighter-comparison live-call
  feature) all assume one rating per fighter; direction 1 changes their contract too.
- `_bmad-output/implementation-artifacts/7-1-elo-rating-engine-and-ratings-tables.md` — the
  original engine's Dev Notes/Open Questions, for why K=32 and the finish multiplier were chosen
  as they were (useful context for direction 2's formula work).

---

## Tasks / Subtasks

1. **Build an informal backtest harness** against real historical fight data (reusing whatever's
   convenient from `packages/ingest/ingest/elo.py`'s own test fixtures or a throwaway script) to
   choose concrete numbers for: the division-move damping fraction (Decision 2), and the decay
   grace period / monthly rate / floor (Decision 3). Compare candidate values against the known
   cases named in Decisions 2–3 (AC5). Output: a short written note of the chosen constants and why,
   not just the numbers alone.
2. **Schema migration**: add `weight_class` to the `fighter_ratings`/`fighter_rating_history` key
   (additive migration on top of `0016`). Update `IngestRepository`/`replace_ratings`
   (`packages/ingest/ingest/ratings.py`) accordingly.
3. **Engine changes** (`packages/ingest/ingest/elo.py`): segment `compute_ratings()` by weight
   class using the chosen damping fraction for division moves; apply the chosen decay formula to
   stored ratings as a function of time since last fight. Define the rule for which pool(s) a
   cross-division fight (catchweight, unification) updates.
4. **Update readers**: `app/lib/db/queries/rankings.ts` (`getRankingsPage`,
   `getFighterRatingSummary`, `getPreFightRatings`), `packages/ml-service/ml_service/models/
   predictor.py` (`_fetch_current_elo_rating`, `resolve_matchup_weight_class`, `predict_matchup`),
   and any other caller found via grep for `fighter_ratings`/`.rating` usage.
5. **Verify against AC5's real cases** end-to-end (rankings page, fighter profile, comparison
   tool) before considering this done — not just unit-level engine tests.
6. **Regression-test** the existing Story 7.1–7.4 test suites (elo engine, ratings persistence,
   predictor, rankings page) to confirm nothing silently broke for leagues/fighters this doesn't
   change.

---

## Dev Agent Record

Not started.
