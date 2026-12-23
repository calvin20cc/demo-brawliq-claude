# Story 7.5: Ranking Methodology — Weight-Class Segmentation & Recency

**Status:** backlog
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

**This story does not yet have locked Acceptance Criteria.** The two candidate changes below are
materially different in shape and cost, and can be taken independently or together. Open
Questions below need Calvin's call on direction before this moves to `dev-story`.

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

## Open Questions — need Calvin's call before `dev-story`

1. **Which direction(s)?** Per-weight-class segmentation (direction 1), recency/decay (direction
   2), both, or neither (close this story, document the limitation instead — see the prior
   conversation's "just document it" option, still available). These are independent axes; a
   decision on one doesn't require a decision on the other in the same pass.
2. **If direction 1: how does a division move handle the old rating?** Fresh `INITIAL_RATING`,
   full carry-over, or a damped fraction — needs a concrete rule, not a vibe, since it's directly
   testable against real fighters who've changed weight classes (there are several in the live
   data: Volkanovski, Oliveira, Makhachev's own 2021 move to 155 among them).
3. **If direction 2: which decay formula, and what does "floored at a minimum" mean concretely?**
   Needs a number, not just a shape, and ideally a short backtest against a handful of known
   layoff cases (a fighter who returned after 2+ years and what the "right" answer should have
   looked like) before committing.
4. **Does a champion/title-holder signal belong in this story at all?** Separately flagged during
   discussion: the schema has no "current champion" concept anywhere (`fighters` table, checked —
   no `is_champion`/`title_holder` column, no `titles` table), so a "pin the champion to the top
   regardless of rating" UI treatment would require a **new data source/ingest change**
   (title-holder tracking isn't scraped today), not just a ranking-math change. Recommended: treat
   as explicitly out of scope for this story — a different problem (new ingested data) wearing
   the same "rankings look wrong" complaint. Raise it as its own future story if wanted.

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

Not broken down yet — blocked on Open Question 1 (which direction(s)) before task planning makes
sense; direction 1 and direction 2 would have materially different task lists.

---

## Dev Agent Record

Not started.
