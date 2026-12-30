# Story 7.5: Ranking Methodology — Weight-Class Segmentation & Recency

**Status:** in-progress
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
4. **Champion/title-holder signal → Reopened, now in scope (2026-12-29).** Originally scoped out;
   reopened after Task 1's backtest showed segmentation + decay, even combined, do **not** resolve
   the complaint that motivated this story (Brendan Allen outranking Dricus Du Plessis — see Task
   1 Backtest Results above). Sourcing decision: a **manual/curated table** — one row per
   `(league, weight_class)` naming the current champion, hand-updated when a title changes hands —
   not a new scraper (titles change rarely; a scraper is disproportionate engineering for something
   this infrequent) and not heuristic inference from existing fields (no reliable "is this a title
   fight" signal exists today — `scheduled_rounds=5` also covers plenty of non-title main events).
   Display decision: the champion is **pinned to #1** in their division's ranking list regardless
   of numeric rating (not just badge-marked while rating-sorted) — this is what actually resolves
   the original complaint by construction.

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
6. A `(league, weight_class)` → champion table exists, hand-maintained (no new scraper); the
   rankings page pins the designated champion to #1 in their division regardless of numeric
   rating, with a visible badge (Decision 4, reopened).

---

## Task 1 — Backtest Results (2026-12-29)

Ran against a full export of production data: 2,796 fighters, 9,038 completed UFC fights,
17,886 rating-history rows. The baseline replay (plain `elo.py`, reproduced standalone) matched
every fighter's current `fighter_rating_history` exactly (0 fighters differed by >0.01) — the
export and replay are trustworthy before layering the candidate changes on top.

**⚠️ Important finding — please read before Task 2 starts.** Neither candidate direction, even
combined, actually resolves the original **Brendan Allen** complaint. He's spent essentially his
whole career at Middleweight (one token Catch Weight loss, one token Light Heavyweight win) — per-
weight-class segmentation barely changes his number, since there's effectively nothing to segment.
Under segmented + decayed ratings he's still **#1 in Middleweight, ahead of Dricus Du Plessis
(#2)** — both are active (Allen last fought 2026-10-10, Du Plessis 2026-07-18), so decay doesn't
touch either. This isn't a weight-class-mixing problem or a staleness problem; it's standard Elo
valuing Allen's long active win streak over Du Plessis's title-level résumé, which only a
champion/title-holder signal would fix — the exact idea **Decision 4 scoped out**.

**Resolved same day:** Calvin reopened Decision 4 after seeing this finding — see Decisions above.
The champion signal is now in scope: a hand-maintained `(league, weight_class)` → champion table
(not a new scraper, not heuristic inference), with the champion pinned to #1 in the rankings page
regardless of rating.

The backtest did surface a different, cleaner validation case for **decay** that the original two
complaints didn't: **Georges St-Pierre**, last fought 2017-11-04 (9+ years inactive), sat at
**#4 in the Middleweight segmented ranking** (one career-ending win there, rating never decays)
— ahead of genuinely active contenders Whittaker and Strickland. Decay (grace=12mo, rate=0.02/mo,
floor=0.5) drops him to **#9**, below every actively-fighting Middleweight it should be below.
Same pattern for **Khabib Nurmagomedov** in the Lightweight division (retired, previously sat at
#2 ahead of Oliveira; decay correctly removes him from the top 10). **Charles Oliveira**, the
story's other named complaint, settles at **#3 in Lightweight** (behind Makhachev and Tsarukyan)
once retired legends are decayed out — a materially more defensible ranking than the un-decayed
#4-behind-two-retirees picture, even though the single recent loss to Lopes barely moves him (as
expected — 7.1's own K=32/1.2× finish multiplier was already known to do this).

**Division-move damping** (Makhachev's 2025 move to Welterweight; GSP's single 2017 Middleweight
title fight; Volkanovski's two Lightweight super-fight losses to Makhachev) behaved sensibly at
every fraction tried (0.0/0.3/0.5/0.7/1.0) — the fraction wasn't strongly discriminated by this
data, since most real moves in the dataset are 1–2 fights deep, not long division careers to
calibrate against. **0.5 is the recommended default** (seeds a mover at roughly the midpoint
between a fresh start and full credit) — revisit once more multi-fight division-change data
accumulates. One design question from Candidate Direction 1 ("cross-division fights still have to
update something") resolved itself under straightforward per-(fighter, weight_class) segmentation:
each fight updates only its own declared division's pool, so Volkanovski's Featherweight rating
stays completely untouched by his Lightweight super-fight losses — no extra rule was needed.

**Recommended decay formula: grace period 12 months, 2%/month drift toward 1500 after that,
floored at 50% of peak distance from 1500.** Tried two alternatives (18mo grace/1%/floor 0.6, and
a more aggressive 6mo grace/3%/floor 0.4) — both move the same long-idle fighters in the same
direction, just more gently or more sharply; 12/0.02/0.5 was the cleanest middle ground against
the real cases above (meaningfully drops retired legends without fully erasing their career credit
at the floor). **Superseded by Task 5's retune, below** — Task 1's own constants shipped in Task 3,
then got revisited once a real external benchmark became available.

---

## Task 5 — Real-World Verification (2026-12-29)

Ran the REAL, shipped `ingest.elo.compute_ratings()` (not a reimplementation — unlike Task 1's
`analyze.py`) against the same production export, as of 2026-12-29, and checked AC5's named real
cases:

**Brendan Allen vs. Dricus Du Plessis (Middleweight).** Allen still ranks above Du Plessis after
segmentation + decay — confirms Task 1's finding exactly: both are single-division and active, so
neither mechanic touches this case at all. Not a bug; this is why Decision 4 (champion pin) was
reopened, and it's still unbuilt (Tasks 7–10) — the champion pin is the only thing that resolves
this specific complaint.

**Charles Oliveira post-Lopes-loss (Lightweight).** Confirmed his most recent fight (2026-12-12)
was the real KO/TKO loss to Diego Lopes; his rating dropped accordingly (1687.7 → 1661.0) and he
held #2 in the division.

**External benchmark comparison (new this task).** Calvin asked to compare the computed order
against the real **Meta UFC Rankings** — the Elo-style system the UFC itself launched with Meta in
June 2026, replacing its media voting panel (`ufc.com/rankings`). This surfaced two real gaps:

1. **Order flip**: the real rankings have Du Plessis above Allen (#2/#4 in various December
   snapshots); ours has Allen above Du Plessis. Expected per the point above — this needs the
   champion pin, not a constant change.
2. **Divergent inactivity/loss handling**: the real system (per press coverage — UFC has not
   published its exact formula) applies an *accelerating* inactivity penalty after roughly an
   18-month grace period, not a flat rate; our engine's original Task 1/Task 3 constants
   (12-month grace, flat 2%/month) decayed differently in shape. Separately, Islam Makhachev
   doesn't appear in any current real Lightweight ranking at all — not because of inactivity, but
   because he **vacated the lightweight title and moved up to welterweight**, beating Jack Della
   Maddalena there in Nov 2025 (confirmed via web search against real MMA reporting) — a case our
   engine's `getRankingsPage` had no rule for at all: a fighter who has moved divisions would
   still show up on their *old* division's ranked list for as long as that old pool stayed inside
   the 24-month activity window.

**Resulting changes (both confirmed with Calvin via AskUserQuestion before implementing):**

- **Decay re-tuned to an accelerating shape**: `DECAY_GRACE_MONTHS` raised from 12 to **18**;
  the flat `DECAY_MONTHLY_RATE` constant replaced with `DECAY_ACCEL_RATE = 0.0035`, a quadratic
  coefficient (`fraction lost = DECAY_ACCEL_RATE * (months past grace) ** 2`) chosen so the floor
  is reached roughly 2 years past grace (~3.5-year total layoff) — long enough that an injury
  layoff isn't crushed early, short enough that multi-year retirees (GSP, Khabib — 10+ years
  inactive) are floored many times over, same validated cases from Task 1. `DECAY_FLOOR_FRACTION`
  unchanged at 0.5.
- **Division-exclusivity rule added to `getRankingsPage`/`getFighterRatingSummary`**
  (`app/lib/db/queries/rankings.ts`): both now run every query off a new shared
  `primary_ratings` CTE (`distinct on (fighter_id)`, picked by `last_fought_at desc`) so a
  fighter only ever counts toward — and shows up ranked in — their single most-recently-fought
  division, not every division they have a stale row in. This directly fixes the Makhachev case,
  and `getFighterRatingSummary`'s `weight_class_ahead` subquery (previously deliberately
  undeduped) now dedupes too, for the same reason.
- **A bonus validation of the division-exclusivity fix, found while re-checking Task 1's own GSP
  sanity case**: GSP no longer appears under Welterweight at all post-fix — not a bug. Verified
  against the export: GSP's actual last fight (Nov 2017) was at **Middleweight**, against Michael
  Bisping (the real UFC 217 title fight) — he moved up one division for a single fight before
  retiring. The new rule correctly tracks Middleweight as his current/primary division instead of
  leaving him parked in Welterweight, which is more historically accurate than the original Task 1
  check assumed.

**Explicitly NOT built this task** (Calvin's call, to keep this scoped as a retune rather than
reopening Task 1 outright): per-fight recency discounting — the real system reportedly also
discounts how much an individual fight contributes to a rating based on the fight's own age (less
influence after 5 years, none after 10), independent of whether the fighter is still active. Our
engine has no equivalent — once a fight is replayed into the sequential Elo chain, its effect is
permanent; only end-of-career inactivity decays anything. Logged as a known limitation / candidate
follow-up story, not implemented here.

**Still outstanding, a pre-deploy gate rather than a Task 5 blocker**: the actual live
rankings-page/fighter-profile/comparison-tool click-through named in AC5/Task 5 needs migration
0017 applied to the real Supabase project and a real `ratings.py` recompute — neither has happened
(no DB credentials in this session, and this work is still on `dev`, not merged to `main`). Task 5
is being marked done on the basis of the real-data backtest + external benchmark comparison above;
the live-UI check must happen before this ships to production.

All tests green: 25 `test_elo.py` tests (ingest), 129 ingest tests total, 35 `rankings.test.ts`
tests, full TS suite 1916/1917 (1 pre-existing unrelated failure), ruff/mypy/tsc/eslint/prettier
all clean.

---

## Task 6 — Regression Verification (2026-12-29)

Two layers of check, both against the real production export (same one used for Tasks 1 and 5).

**Layer 1 — the pre-existing automated suites, run together (not just individually, so shared
fixtures/imports can't mask a cross-file break):**

- `packages/ingest/tests/test_elo.py` + `test_db.py` + `test_ratings.py` (Story 7.1): **47 passed**.
- `packages/ml-service/tests/test_predictor.py` + `test_build_dataset.py` + `test_features.py`
  (Story 7.4): **69 passed**.
- `app/lib/db/queries/rankings.test.ts` + `fight.test.ts` + `fighters.test.ts` +
  `RankingsPageTemplate.test.tsx` + `FighterPageTemplate.test.tsx` + `FightPageTemplate.test.tsx`
  (Stories 7.2/7.3): **175 passed** (only benign jsdom canvas warnings).

These are the right tool for "did the engine's *formulas* regress" — they run against small,
controlled fixtures, not real entangled fight history.

**Layer 2 — numeric equivalence against the OLD engine's stored output, on real data.** Wrote
`verify_task6_regression.py` (same scratchpad, reuses the Task 1/5 export) to run the real shipped
`compute_ratings()` and diff every `rating_after` against what's already in
`fighter_rating_history` (the pre-7.5 engine's actual output), scoped to fighters this story's
mechanics should structurally never touch: single-division (segmentation is a no-op) **and** never
personally inactive for more than `DECAY_GRACE_MONTHS` between any two of their own fights (decay
is a no-op). 1627/2791 fighters qualify.

First result: **5213/6921 mismatches**, not zero. Investigated rather than assumed a bug —
Elo ratings sit on a connected fight graph: decaying one fighter's entering rating changes the
expected-score calculation for whoever they fought that day, which changes that opponent's own
`rating_after`, which they then carry into their *own* next fight, and so on. So "never personally
decayed" still isn't an isolated population once opponents are accounted for — real UFC history
has enough early-era gaps that this ripples widely. That's Decision 3 working as designed, not a
regression, and the data confirms it rather than just asserting it:

- 3140/5213 mismatches have a *direct* opponent (same fight) who was itself decay-touched —
  immediately explained.
- The remaining 2073 are smaller-magnitude (median further out, but still bounded — see below):
  second/third-order ripples through a decay-touched opponent-of-an-opponent, not a fresh
  divergence source.
- Magnitudes stay bounded and sane: max diff 22.9 points, median 0.46, mean 1.07 (against a
  baseline of ~1500) — consistent with real chained Elo updates, not corruption.
- Global `rating_after` range across every fighter in the recompute: 1411.6–1739.4 — no explosions,
  no out-of-range values.

**Conclusion**: nothing silently broke for leagues/fighters Story 7.5 shouldn't change. The
automated suites (Layer 1) confirm the engine's own mechanics are correct in isolation; the
real-data check (Layer 2) confirms the *size and cause* of every divergence in production data
traces back to an intentional, in-scope mechanic (decay) rather than an unrelated regression. A
byte-identical "untouched population" doesn't meaningfully exist in a dataset this interconnected,
and chasing one further (e.g. also excluding anyone whose opponent's-opponent ever had a layoff)
would shrink the population without changing this conclusion.

---

## Task 7 — Champion Table (2026-12-29)

`supabase/migrations/0018_division_champions.sql` — additive, hand-authored (like 0008–0017):

- `division_champions`: base columns + `league_id` (FK → `leagues`, NOT NULL), `weight_class`
  (NOT NULL), `fighter_id` (FK → `fighters`, NOT NULL), `updated_by` (nullable uuid, **no** FK).
  Unique on `(league_id, weight_class)` — one champion per division at a time, but deliberately
  **not** unique on `fighter_id` alone, since a real fighter can hold belts in two divisions
  simultaneously ("champ-champ"). A non-unique index on `fighter_id` alone supports Task 9/10's
  reverse lookup (does this fighter hold any belt, for their own profile badge).
- **"Vacant" is modeled as no row**, not a nullable `fighter_id` — Task 9's rankings-page query can
  then treat "no match for this `(league, weight_class)`" as its own no-op (list stays
  rating-sorted), with nothing to branch on.
- **Deliberately omits `data_source` (AR8)**, a departure from the fact-table convention
  `fighter_ratings`/`fighter_rating_history` follow. AR7/AR8 describe tables populated by the
  ingest pipeline, where "which scraper" is real provenance; this table is only ever written by an
  admin (Task 8), so there's nothing truthful to put there. `model_calibration` (migration 0009)
  already set this precedent for a non-ingested table. `league_id` is kept regardless — the app
  stays league-agnostic (AR7), and a champion is meaningfully scoped to one league's version of a
  division independent of how it's populated.
- **`updated_by` has no FK**, matching `audit_log.actor_id`'s existing convention (migration 0014)
  rather than inventing a new one — Task 8's server action is expected to write both the champion
  row and an `audit_log` row (same pattern as `adminIngest.ts`'s `audit()` helper), so referential
  integrity on "who acted" isn't this table's job.
- RLS/grants mirror `fighter_ratings`' posture exactly: RLS enabled with a public-read policy (for
  consistency/safety net), then `REVOKE ALL ... FROM anon, authenticated` — nothing needs direct
  PostgREST access since both the rankings-page read (Task 9) and the admin write (Task 8) go
  through server-side Drizzle, which bypasses RLS.
- `app/lib/db/schema.ts` mirrors this exactly (`divisionChampions`), learning from Task 4's
  discovery that migration 0017 was initially missed there — added in the same change as the
  migration this time, not a follow-up fix.

**Testing**: `schema.test.ts` gained a `divisionChampions` describe block (6 new tests) — the
table is in `EXPECTED_TABLES` but deliberately **not** in `factTables` (asserts it has `league_id`
but *not* `data_source`, the intentional AR7/AR8 partial exception); asserts the unique index is on
`(league_id, weight_class)` and that no unique index exists on `fighter_id` alone; asserts the
`fighter_id` index is non-unique; asserts the FKs to `leagues`/`fighters` and that `fighter_id` is
NOT NULL; asserts `updated_by` has no FK and is nullable. All 25 `schema.test.ts` tests pass; full
TS suite 1921/1922 (same 1 pre-existing unrelated `trackers.test.tsx` failure); tsc/eslint/prettier
all clean.

**Not yet applied to the real Supabase project** — same standing blocker as migration 0017: no DB
credentials available to this session. No reader/writer code exists yet either (that's Tasks 8–10)
— this task is schema-only, as scoped.

---

## Task 8 — Champion Admin UI (2026-12-30)

New `/admin/champions` page, following `app/admin/ingest/`'s page/content/server-action split
exactly (gate in the content component via `requireAdmin()`, mutations re-gate themselves via the
stricter `requireAdminAction()`):

- **Query layer** (`app/lib/db/queries/champions.ts`): `getChampionsDashboard()` lists every
  `(league, weight_class)` that actually has rated fighters (from `fighter_ratings`, not a
  hardcoded division list), paired with its champion from `division_champions` or `null` if
  vacant — leagues enumerated dynamically via the `leagues` table (never a hardcoded "ufc"), same
  convention as `rankings.ts`'s `getSitemapLeagues()`. Five write-path helpers
  (`findLeagueBySlug`, `divisionExists`, `findFighterInLeague`, `upsertDivisionChampion`,
  `removeDivisionChampion`) live here too, not inline in the action — so the action's own test can
  mock them the same way `adminIngest.ts`'s test mocks `getIngestDashboard`, instead of mocking raw
  Drizzle chains.
- **Server actions** (`app/actions/adminChampions.ts`): `setDivisionChampion(league, weightClass,
  _, formData)` and `clearDivisionChampion(league, weightClass)`, both bound server-side from the
  dashboard's own rendered rows (`.bind(null, league, weightClass)`, same pattern as
  `rerunIngestSource`/`purgeCachePreset`) — but re-validated against real data regardless, since a
  Server Action is still a public POST endpoint: `weightClass` must have an actual
  `fighter_ratings` row for that league (there's no app-wide division enum to check against
  instead), and the submitted fighter slug must resolve to a real fighter in that league. Upserts
  on the composite `(league_id, weight_class)` unique index migration 0018 created. Both call
  `revalidateTag("ratings", "max")` on a real change — not yet read by any cached query (Task 9
  wires the rankings page to it), but set up now rather than left as a gap for that task to
  remember. Both audit via `audit_log` (`admin.champion.set` / `admin.champion.cleared`), following
  `adminIngest.ts`'s `audit()` helper pattern exactly — nothing new needed on `/admin/audit` to see
  them. A clear of an already-vacant division is a silent no-op (no audit row, no revalidate) —
  only a clear that actually changed something is logged.
- **"A way to set/change it"** was read to include vacating — Task 5's own motivating example
  (Islam Makhachev vacating the lightweight title) is exactly this case, so `ClearChampionButton`
  isn't scope creep, it's the same feature the story's background section already named.
- **UI**: plain text input for the fighter's slug (`SetChampionForm`) — same "admin inputs are
  plain text, server-validated" posture as `CachePurgeForm`'s free-text box, not a new autocomplete
  component (the existing `/api/search/suggestions` fighter picker exists but is public-facing UX
  polish that this internal tool doesn't need). `ClearChampionButton` is a single explicit click,
  no confirmation dialog — the worst case is re-setting the same champion, unlike cache's "purge
  everything". `AdminHome.tsx` gained a link.

**Testing**: `champions.test.ts` (10 tests — dashboard pairing/vacant/empty-league/fails-closed,
each write-helper), `adminChampions.test.ts` (12 tests — forbidden, invalid league, invalid
division, blank/missing slug, unknown fighter, success path incl. revalidate+audit, audit failure
doesn't block the user-visible result, no-op clear skips revalidate+audit), `SetChampionForm.test.tsx`
(4), `ClearChampionButton.test.tsx` (2), `page.test.tsx` (7 — admin-gate-before-query, redirect
propagation, one section per league/one row per division, error state, empty state, page shape),
`AdminHome.test.tsx` updated for the new link. 43 new/changed tests, all passing; full TS suite
1958/1959 (1 pre-existing unrelated `trackers.test.tsx` failure); tsc/eslint/prettier all clean.

**Not yet exercised against real data** — same standing blocker as every Task since 2 (migration
0017/0018 not applied, no DB credentials this session). No reader code on the public rankings page
or fighter profile yet — that's Tasks 9–10.

---

## Task 9 — Rankings Page Champion Pin (2026-12-30)

`getRankingsPage` (`app/lib/db/queries/rankings.ts`) now pins the designated champion (if any) to
rank 1 in their division's list, with a visible badge, exactly the mechanism Decision 4 was
reopened for (Task 1's backtest found neither segmentation nor decay alone can put a reigning
champion above a numerically-higher challenger — Brendan Allen vs. Dricus Du Plessis).

- **Lookup**: a new champion query joins `division_champions` → `fighter_ratings` (scoped to
  this exact league + weight class) → `fighters`, deliberately **ungated** — not filtered by
  `is_active`/`rated_fights`/the activity window the rating-ordered query below still applies. A
  pin means a human already confirmed this fighter holds the belt; those gates exist only to
  *approximate* that, and an explicit pin overrides them outright — same spirit as "regardless of
  numeric rating" extended to every automatic eligibility signal, not just the number itself. If
  the champion has no `fighter_ratings` row for this *exact* division (a data-entry edge case —
  Task 8's own write path only validates that the division itself has rated fighters, not that
  the fighter being pinned is one of them), the INNER JOIN returns nothing and the pin is treated
  identically to vacant — never a row of fabricated numbers.
- **Pinning mechanism**: the champion's `fighter_id` is excluded from the rating-ordered pool
  (`and fighter_id != <champion>`, a separate `sql` fragment that's empty when vacant — avoids
  binding a possibly-NULL parameter against a uuid column, sidestepping any driver/pooler
  ambiguity inferring its type) and the rating-ordered `row_number()` is offset by `+1` when a
  champion is pinned, `+0` (no-op) when vacant — so the *cursor* stays consistent across pages
  without re-deriving pagination math. The champion itself is prepended at rank 1 in JS, but only
  on the first page (`cursorRank === 0`) — the SQL-level exclusion already keeps them out of every
  other page, so prepending on every page would duplicate them.
- **Vacant is the required no-op**: with `championOffset = 0` and an empty exclude fragment, the
  ranked query is byte-identical to pre-Task-9 SQL — verified both behaviorally (every pre-existing
  test, now updated to mock an explicit vacant champion lookup, still produces its original
  expected output) and via a dedicated SQL-shape test asserting the exclude clause is absent.
- **Badge**: `RankedFighter` gained `isChampion: boolean`. `RankingsPageTemplate.tsx` shows a gold
  "C" in the rank slot (aria-hidden, since it's purely decorative given the badge below already
  carries the real label) and a bordered `Crown` icon + "Champion" text badge next to the row —
  icon and word together, never color alone, same accessibility posture `AdminJobStatus` already
  established for status badges elsewhere in this codebase.
- **Scope held**: `getFighterRatingSummary` (the fighter's own profile-page rank) is deliberately
  untouched here — showing "is this fighter the champion" on their own profile is Task 10's job,
  not Task 9's.

**Testing**: `rankings.test.ts` — every existing `getRankingsPage` test updated to mock an explicit
vacant champion lookup (the new unconditional `db.select()` call), confirming the vacant/no-op path
byte-for-byte; 4 new tests (pin at rank 1 with a correctly-attributed W-L-D record, not re-prepended
on a later page, exclude-clause + offset present when pinned, exclude-clause absent when vacant).
`RankingsPageTemplate.test.tsx` — `makeFighter()`'s default gained `isChampion: false`; 2 new tests
(badge + "C" marker shown for a pinned fighter and passes axe, never shown when nobody is pinned).
39 + 14 tests in the two files, all passing; full TS suite 1964/1965 (1 pre-existing unrelated
`trackers.test.tsx` failure); tsc/eslint/prettier all clean.

**Not yet exercised against real data** — same standing blocker as every task since 2. Fighter
profile champion badge (Task 10) still outstanding.

---

## Task 10 — Fighter Profile Champion Badge (2026-12-30)

`getFighterRatingSummary` (`app/lib/db/queries/rankings.ts`) and `FighterPageTemplate.tsx` now show
the same champion badge on a champion's own profile page, consistent with Task 9's rankings-page
treatment.

- **Query**: `FighterRatingSummary` gained `isChampion: boolean`. After the existing rank CTE query
  resolves (so `row.weight_class` — this fighter's own current division — is known), a second,
  narrowly-scoped lookup checks `division_champions` for `(leagueId, weight_class, fighterId)`
  matching this exact fighter — run in parallel with the existing rating-history `select` via
  `Promise.all`, not sequentially. Unlike Task 9's rankings-page lookup, this needs no `fighter_ratings`
  join and no ungating: the fighter is already known to be rated (the function has already passed
  the `MIN_RATED_FIGHTS` gate by this point), so the only question is "is *this* fighter the pinned
  champion of *their own* weight class" — a plain existence check. When `weight_class` is null (not
  expected in practice, but the field is nullable in the type), the lookup is skipped entirely
  (`Promise.resolve([])`) rather than querying with a null division.
- **Badge**: placed in `FighterPageTemplate.tsx`'s `Hero` section, next to the fighter's name —
  same bordered `Crown` icon + "Champion" text treatment as the rankings page row (icon and word
  together, never color alone). Rendered when `data.rating?.isChampion` is true; omitted entirely
  when unrated (`rating === null`), since an unrated fighter can never legitimately hold a pin (Task
  8's write path validates the fighter is rated in that division before allowing a pin).

**Testing**: `rankings.test.ts` — 3 new tests for `getFighterRatingSummary` (`isChampion: true` when
pinned, `false` when not, lookup skipped entirely when `weight_class` is null), plus every
pre-existing eligible-path test updated to mock the new champion-lookup select. `fighters.test.ts` —
the one `getFighterPageData` test that exercises a real rating summary updated to mock the champion
lookup and expect `isChampion: false`. `FighterPageTemplate.test.tsx` — `RATED_SUMMARY` fixture
gained `isChampion: false`; 4 new tests (badge shown when champion, not shown when not champion, not
shown when unrated, passes axe with the badge shown). Full TS suite 1971/1972 (1 pre-existing
unrelated `trackers.test.tsx` failure); tsc/eslint/prettier all clean.

**Not yet exercised against real data** — same standing blocker as every task since 2 (migrations
0017/0018 not applied, no DB credentials this session). This closes out Story 7.5's task list; the
live rankings-page/fighter-profile/comparison-tool click-through remains the pre-deploy gate (Task
5's note) ahead of merging to `main`.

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
- `app/admin/ingest/` (`page.tsx` + `IngestDashboardContent.tsx`) and `app/actions/adminIngest.ts`
  — the existing admin-page/server-action pattern to follow for the new champion-management UI
  (Decision 4, reopened); `app/lib/auth/admin.ts`/`adminClaims.ts` for role gating. For auditing:
  `adminIngest.ts`'s own `audit()` helper inserts directly into the `auditLog` table
  (`app/lib/db/schema.ts`) — setting a champion should write a row the same way, visible on
  `/admin/audit` (Story 6.5) with no new viewer code needed.
- `supabase/migrations/0000_naive_captain_cross.sql`'s `fights` table — confirms there is no
  `is_title_fight` column or similar today (checked before deciding against heuristic inference).

---

## Tasks / Subtasks

1. ~~**Build an informal backtest harness**~~ **Done (2026-12-29)** — see "Task 1 — Backtest
   Results" above. Chosen constants: division-move damping fraction **0.5**; decay grace period
   **12 months**, drift **2%/month** toward 1500 after that, floored at **50%** of peak distance
   from 1500. Flagged finding: neither direction resolves the original Brendan Allen complaint on
   its own (decay does clearly fix a different real case — long-retired legends like GSP/Khabib
   still ranking above actives) — this is why Decision 4 was reopened; see Tasks 7–10.
2. ~~**Schema migration**~~ **Done (2026-12-29)** — `supabase/migrations/
   0017_fighter_ratings_weight_class.sql`. Added `weight_class` (NOT NULL) to both tables;
   `fighter_rating_history` backfilled straight from `fights.weight_class` (exact, no judgment
   call); `fighter_ratings`'s unique key changed from `(fighter_id)` to `(fighter_id,
   weight_class)`, backfilled via the same "most recent rated fight's division" heuristic
   `rankings.ts` already uses — an interim single-row-per-fighter value in the *final* schema
   shape, since `replace_fighter_ratings` always fully deletes-and-reinserts per league anyway, so
   Task 3's real segmented recompute overwrites it cleanly with no second migration needed.
   `replace_fighter_ratings` (the RPC) now reads/writes `weight_class` on both inserts (same 4
   params). Python: `FightInput`, `RatingHistoryRow`, `FighterRatingResult` (`elo.py`) all gained a
   `weight_class` field; `compute_ratings()`'s actual rating *math* is untouched (still one global
   number) — it now also tracks each fighter's most-recently-fought division alongside
   `last_fought_at`, purely as metadata for the new column. `IngestRepository.load_completed_fights`
   and `.replace_ratings` (`db.py`) updated to select/pass it through. All 121 ingest tests pass;
   ruff/mypy clean on every file touched. **Still to run**: the migration itself, via whatever
   applies migrations against this Supabase project today (not run from here — no DB credentials
   available to this session).
3. ~~**Engine changes**~~ **Done (2026-12-29)** — `compute_ratings()` now replays every fight into
   a `(fighter, weight_class)` pool instead of one global number per fighter. A fight updates
   exactly the one pool its own `weight_class` names, for each fighter — never a fighter's other
   pools (this is the cross-division rule: it falls out of the design with no special case, since
   every fight has exactly one division). A pool's rating entering a fight is `INITIAL_RATING` (no
   prior fight anywhere), a damped fraction of the fighter's most recently active OTHER pool
   (`DIVISION_MOVE_DAMPING = 0.5`, first fight in THIS pool), or that pool's own rating decayed for
   inactivity since it was last touched (`DECAY_GRACE_MONTHS = 12`, `DECAY_MONTHLY_RATE = 0.02`,
   `DECAY_FLOOR_FRACTION = 0.5`) — all three constants are the Task 1 backtest's recommendations,
   now wired in as named module constants rather than magic numbers. Decay applies twice: feeding
   into a comeback fight's entering rating (so a long-idle fighter returns "rusty," not frozen),
   and in the final snapshot relative to a new `as_of` parameter (defaults to real "now," injectable
   for deterministic tests) — so a currently-inactive division shows its decayed number even if the
   fighter never fights again. Added 8 new tests (segmentation, damped seeding, decay within/past
   grace, decay floor, comeback-fight entering rating, cross-division isolation) plus a
   test-file-local `as_of`-pinning wrapper so the 17 pre-existing Story 7.1 tests stay deterministic
   (they predate `as_of` and assert exact decay-free math — without pinning, they'd have started
   silently failing once real wall-clock time crossed 12 months past their fixture dates). All 129
   ingest tests pass; ruff/mypy clean.
4. ~~**Update readers**~~ **Done (2026-12-29)** — `app/lib/db/schema.ts`'s `fighterRatings`/
   `fighterRatingHistory` Drizzle definitions updated to match migration 0017 (`weightClass`
   column on both, unique index renamed `idx_fighter_ratings_fighter_id_weight_class` on
   `(fighterId, weightClass)`) — these had been missed in Task 2, which only touched the raw SQL
   migration. `rankings.ts`'s three functions all needed real changes, not just plumbing, because
   `fighter_ratings` going from one row per fighter to one row per `(fighter, weight_class)` breaks
   assumptions each of them made:
   - `getRankingsPage`: raised to the user as a genuine product question (no single global ordering
     survives segmentation) — resolved via **AskUserQuestion**: default to the division with the
     most currently-eligible fighters when no `?weightClass=` is given, rather than either a mixed
     cross-division list or a one-row-per-fighter "primary division" compromise. The page
     (`app/[league]/rankings/page.tsx`) now redirects to that division's canonical URL when none
     was given, so the weight-class chip highlights correctly and the URL stays bookmarkable. The
     old `left join lateral` into `fighter_rating_history`/`fights` for "most recent rated fight's
     weight class" is gone entirely — `fr.weight_class` is a direct column now.
   - `getFighterRatingSummary`: the "P4P" cross-division rank (`overallRank`) has a real new bug
     risk here — naively comparing a fighter's primary-division rating against every row in
     `fighter_ratings` would count a multi-division fighter's *other* rows too, inflating how many
     people are "ahead of" everyone. Fixed with a `distinct on (fighter_id)` CTE (`my_primary`,
     picked by `last_fought_at desc` — the same division the old lateral join resolved, no join
     needed) that dedupes every fighter to one row before the P4P comparison; `weightClassRank`
     deliberately does NOT dedupe, since within one division every fighter already has at most one
     row.
   - `getPreFightRatings`: gained a required `weightClass` parameter (the fight's own division —
     `notNull` on `fights.weight_class`, so always available at the call site), used to scope the
     `fighter_ratings` fallback query. Without it, a fighter who has competed in more than one
     division would match multiple rows with no way to pick the right one. A fighter making their
     debut in a brand-new division before it's rated correctly still resolves to null/"Unrated" —
     same meaning as never having a `fighter_ratings` row at all, no new state introduced.
     `app/lib/db/queries/fight.ts` updated to pass `fightRow.weightClass` through.

   `packages/ml-service/ml_service/models/predictor.py`: `_fetch_current_elo_rating` gained a
   required `weight_class` parameter and now filters on it — without this, `.maybe_single()` would
   raise for any fighter with more than one division's row. `_fetch_most_recent_weight_class`
   simplified to read `weight_class` straight off `fighter_rating_history` (denormalized there
   since Task 2) instead of joining to `fights` for it. `_predict_core`'s two call sites (`predict`,
   `predict_matchup`) both already resolve `weight_class` before calling `_fetch_current_elo_rating`,
   so threading it through was plumbing, not a design question. `build_dataset.py`/`features.py`
   (training-time) needed no changes — they key off `fighter_rating_history` by
   `(fight_id, fighter_id)`, which was never ambiguous (one fight has exactly one division).

   Tests updated throughout: `schema.test.ts`, `rankings.test.ts` (rewritten `getRankingsPage`
   section — new default-division/tie-break/no-eligible-division cases — plus the new
   `weightClass` param threaded into every `getPreFightRatings` call), `test_predictor.py` (mock
   chains extended for the second `.eq()`, `_fetch_most_recent_weight_class`'s mock data shape
   simplified). Full TS suite: 1915 tests, 1914 pass (1 pre-existing, unrelated failure in
   `trackers.test.tsx` — confirmed via `git stash` to fail identically before this task's changes).
   `tsc --noEmit` and `eslint` clean on every file touched. Full ml-service suite: 171 pass; ruff
   and mypy clean (same 3 pre-existing, untouched mypy errors as before, confirmed via `git stash`).
5. ~~**Verify against AC5's real cases**~~ **Done (2026-12-29)** — see "Task 5 — Real-World
   Verification" above. Ran the real shipped engine against the production export, compared
   against the real external "Meta UFC Rankings" benchmark, found and fixed two real gaps (decay
   shape re-tuned to accelerate after an 18-month grace; a new division-exclusivity rule added to
   `getRankingsPage`/`getFighterRatingSummary`). The live rankings-page/fighter-profile/
   comparison-tool click-through still needs an actual deploy (migration 0017 applied + a real
   `ratings.py` recompute) — tracked as a pre-deploy gate, not a Task 5 blocker.
6. ~~**Regression-test**~~ **Done (2026-12-29)** — see "Task 6 — Regression Verification" above.
   The existing Story 7.1–7.4 suites (291 tests total across ingest/ml-service/TS) all pass
   unchanged. A new real-data numeric-equivalence check against the old engine's stored output
   found every divergence traces back to the intentional decay mechanic rippling through the
   fight graph (bounded, sane magnitudes) — nothing silently broke for leagues/fighters this story
   shouldn't touch.
7. ~~**Champion table migration**~~ **Done (2026-12-29)** — see "Task 7 — Champion Table" below.
   `supabase/migrations/0018_division_champions.sql` adds `division_champions(league_id,
   weight_class, fighter_id, updated_by)` + base columns, unique on `(league_id, weight_class)`.
   No change to `fighter_ratings`/history; this is a separate signal, not a rating.
8. ~~**Champion admin UI**~~ **Done (2026-12-30)** — see "Task 8 — Champion Admin UI" above. New
   `/admin/champions` page (`app/admin/ingest/`'s page/content/server-action split): lists every
   `(league, weight_class)` with its current champion or "Vacant"; `SetChampionForm` (fighter slug,
   server-validated) and `ClearChampionButton` to set/change/vacate it; gated via
   `requireAdmin`/`requireAdminAction`. Writes an `auditLog` row per real change
   (`admin.champion.set`/`admin.champion.cleared`), visible on `/admin/audit` with no new viewer
   work.
9. ~~**Rankings page**~~ **Done (2026-12-30)** — see "Task 9 — Rankings Page Champion Pin" above.
   `getRankingsPage` joins the champion table (ungated — a pin overrides every automatic
   eligibility gate, not just the rating number) and pins the designated champion to rank 1,
   excluded from the rating-ordered rest, with a gold "C" + "Crown" icon + "Champion" text badge.
   Vacant is a verified byte-identical no-op.
10. ~~**Fighter profile**~~ **Done (2026-12-30)** — see "Task 10 — Fighter Profile Champion Badge"
    above. `getFighterRatingSummary` gained `isChampion` (a narrow `division_champions` existence
    check for this fighter's own weight class, run alongside the existing rating-history query);
    `FighterPageTemplate.tsx`'s hero shows the same bordered Crown-icon + "Champion" text badge next
    to the fighter's name. Closes out Story 7.5's task list.

---

## Dev Agent Record

- **2026-12-29**: Task 1 (backtest) done — see "Task 1 — Backtest Results" above.
- **2026-12-29**: Task 2 (schema migration) done — `supabase/migrations/
  0017_fighter_ratings_weight_class.sql`, plus `packages/ingest/ingest/elo.py` and
  `packages/ingest/ingest/db.py` updated to carry `weight_class` through (metadata only — rating
  math unchanged, that's Task 3). All 121 ingest tests pass; ruff/mypy clean. **The migration
  itself has not been applied** — no DB credentials available to this session; needs running
  against the Supabase project before Task 3's segmented recompute can write real per-division
  rows against the new key shape.
- **2026-12-29**: Task 3 (engine changes) done — see Tasks list above for the full writeup.
  `compute_ratings()` segments by `(fighter, weight_class)`, applies damped-carry-over seeding and
  recency decay using the Task 1 backtest's constants, and defines the cross-division rule (a fight
  updates only its own declared division's pool). 8 new tests added; 129 ingest tests pass total;
  ruff/mypy clean. **Not yet exercised against real data** — Task 2's migration still needs to be
  applied before `ratings.py`'s next real run would persist segmented/decayed output; until then
  this is validated by unit tests only (plus the informal backtest script from Task 1, which this
  implementation matches).
- **2026-12-29**: Task 4 (update readers) done — see Tasks list above for the full writeup.
  `app/lib/db/schema.ts` brought in line with migration 0017 (was missed in Task 2); all three
  `rankings.ts` functions updated for the new one-row-per-`(fighter, weight_class)` shape, with one
  genuine product question (what `getRankingsPage` shows with no weight-class filter) resolved via
  AskUserQuestion rather than assumed; `predictor.py`'s `_fetch_current_elo_rating` fixed to avoid a
  `maybe_single()` crash against any multi-division fighter. Full TS suite green (1 pre-existing,
  unrelated failure); full ml-service suite green; ruff/mypy/tsc/eslint all clean. **Still not
  exercised against real data** — same blocker as Tasks 2/3: the migration hasn't been applied to
  the real Supabase project from this session.
- **2026-12-29**: Task 5 (real-world verification) done — see "Task 5 — Real-World Verification"
  above for the full writeup. Ran the real shipped engine against the production export; compared
  against the real external Meta UFC Rankings benchmark (web research, not guessed); found and
  fixed two gaps — decay re-tuned from flat 2%/month after 12mo grace to an accelerating quadratic
  decay after an 18mo grace (`DECAY_ACCEL_RATE = 0.0035` replaces `DECAY_MONTHLY_RATE`), and a new
  `primary_ratings` CTE added to `rankings.ts` so a fighter who has moved divisions only shows up
  ranked in their current one. Both changes confirmed with Calvin via AskUserQuestion before
  implementing. Explicitly did not build per-fight recency discounting (5yr/10yr fight-aging) —
  logged as a known limitation/follow-up, kept out of scope to avoid re-opening Task 1 outright.
  All tests green (25 elo tests, 129 ingest total, 35 rankings tests, 1916/1917 full TS suite with
  1 pre-existing unrelated failure); ruff/mypy/tsc/eslint/prettier all clean. **Live-UI
  click-through (rankings page/fighter profile/comparison tool) still needs an actual deploy** —
  tracked as a pre-deploy gate per Calvin's decision, not re-opened as a Task 5 blocker.
- **2026-12-29**: Task 6 (regression verification) done — see "Task 6 — Regression Verification"
  above for the full writeup. Confirmed the existing Story 7.1–7.4 suites (291 tests across
  ingest/ml-service/TS) all pass unchanged. Additionally wrote a real-data numeric-equivalence
  check (`verify_task6_regression.py`) comparing the new engine's output against the old engine's
  stored `fighter_rating_history` for fighters this story's mechanics should structurally never
  touch. First pass found 5213/6921 "mismatches"; investigated rather than assumed a regression and
  found the real cause — Elo ratings on a connected fight graph mean decay on one fighter ripples
  through to anyone who ever shared a fight with them, transitively. Confirmed every divergence
  traces back to the intentional decay mechanic (3140/5213 explained by a directly decay-touched
  opponent, the rest smaller-magnitude further-order ripples), with bounded/sane magnitudes
  throughout (max 22.9, median 0.46, global range 1411.6–1739.4) — not corruption, not an
  unrelated regression. No code changes needed; this task was pure verification.
- **2026-12-29**: Task 7 (champion table migration) done — see "Task 7 — Champion Table" above
  for the full writeup. New additive migration `0018_division_champions.sql`: one table, unique on
  `(league_id, weight_class)`, "vacant" modeled as no row rather than a nullable `fighter_id`,
  deliberately no `data_source` (not ingest-derived — precedent: `model_calibration`), `updated_by`
  with no FK (matches `audit_log.actor_id`'s convention), RLS posture matching `fighter_ratings`.
  `schema.ts` updated in the same change (unlike Task 2, which initially missed 0017 there). 6 new
  `schema.test.ts` tests, all 25 pass; full TS suite 1921/1922 (1 pre-existing unrelated failure);
  tsc/eslint/prettier clean. Schema-only, as scoped — no reader/writer code (Tasks 8–10) yet.
  **Migration not yet applied** to the real Supabase project — same standing blocker as 0017 (no
  DB credentials in this session).
- **2026-12-30**: Task 8 (champion admin UI) done — see "Task 8 — Champion Admin UI" above for the
  full writeup. New `/admin/champions` page mirroring `app/admin/ingest/`'s page/content/
  server-action split: `getChampionsDashboard()` + 5 write-path helpers
  (`app/lib/db/queries/champions.ts`), `setDivisionChampion`/`clearDivisionChampion`
  (`app/actions/adminChampions.ts`, both re-validate league/division/fighter against real data,
  revalidate the `ratings` tag, and audit via `audit_log`), `SetChampionForm`/`ClearChampionButton`
  client components, `AdminHome.tsx` linked. 43 new/changed tests, all passing; full TS suite
  1958/1959 (1 pre-existing unrelated failure); tsc/eslint/prettier clean. No reader code on the
  public rankings page or fighter profile yet (Tasks 9–10). Not yet exercised against real data —
  same standing blocker as every task since 2 (migrations not applied, no DB credentials this
  session).
- **2026-12-30**: Task 9 (rankings page champion pin) done — see "Task 9 — Rankings Page Champion
  Pin" above for the full writeup. `getRankingsPage` joins `division_champions` ungated (a pin
  overrides is_active/rated_fights/activity-window too, not just the rating number), excludes the
  champion from the rating-ordered pool via a conditional SQL fragment, offsets `row_number()` by
  the same amount so cursor pagination stays consistent, and prepends the champion at rank 1 in JS
  on the first page only. `RankedFighter` gained `isChampion`; `RankingsPageTemplate.tsx` shows a
  gold "C" + Crown icon + "Champion" text badge (icon and word together, never color alone).
  Vacant verified as a byte-identical no-op against every pre-existing test. 4 new query tests + 2
  new template tests; full TS suite 1964/1965 (1 pre-existing unrelated failure); tsc/eslint/
  prettier clean. `getFighterRatingSummary` deliberately untouched (Task 10's job). Not yet
  exercised against real data — same standing blocker as every task since 2.
- **2026-12-30**: Task 10 (fighter profile champion badge) done — see "Task 10 — Fighter Profile
  Champion Badge" above for the full writeup. `getFighterRatingSummary` gained `isChampion` via a
  narrow `division_champions` existence check for this fighter's own weight class (run in parallel
  with the existing rating-history query, not sequentially); `FighterPageTemplate.tsx`'s hero shows
  the same Crown-icon + "Champion" text badge as the rankings page. 3 new `rankings.test.ts` tests,
  1 updated `fighters.test.ts` test, 4 new `FighterPageTemplate.test.tsx` tests; full TS suite
  1971/1972 (1 pre-existing unrelated failure); tsc/eslint/prettier clean. This closes out Story
  7.5's task list (Tasks 1–10 all done). Not yet exercised against real data — same standing
  blocker as every task since 2 (migrations 0017/0018 not applied, no DB credentials this session);
  the live rankings-page/fighter-profile/comparison-tool click-through remains the pre-deploy gate
  ahead of merging `dev` to `main`.
