# Story 7.2: Rankings Page at /[league]/rankings

**Status:** ready-for-dev
**Epic:** 7 — Fighter Elo Ratings & Rankings (Growth, pulled forward)
**Story Key:** 7-2-rankings-page-at-league-rankings

---

## User Story

As a **fan**,
I want **a ranked list of fighters, filterable by weight class**,
So that **I can see who is performing best right now** (FR43).

---

## Scope Note — read before starting

This is a **read-only** Next.js page. It ships no Python/migration changes — `fighter_ratings`
and `fighter_rating_history` already exist and are populated by Story 7.1
(`packages/ingest/ingest/ratings.py`, migration `0016_fighter_ratings.sql`). If anything here
looks like it needs a new column or a change to the Python engine, stop and raise it as an open
question rather than extending 7.1's code — see Open Question 2 below, which already hit this
once (the weight-class filter) and resolved it without touching Python.

**Not betting data.** Ratings are rankings only (FR27). No odds/line/sportsbook language or
links, matching 7.1's posture.

---

## Acceptance Criteria

**AC1 — Ranked list**
Given `fighter_ratings` is populated for a league (Story 7.1)
When a fan navigates to `/[league]/rankings`
Then the page server-renders a ranked list — rank, fighter name (linked to their profile),
current rating, record (`W-L-D`), and last-fight date — ordered by `rating` descending, with a
stable tiebreak (`fighter_ratings.fighterId`) so ties never reorder between requests or pages
And only fighters meeting **both** of two independently named constants are listed:
`fighters.isActive = true`, and `fighter_ratings.ratedFights >= MIN_RATED_FIGHTS` **and**
`fighter_ratings.lastFoughtAt` within `ACTIVITY_WINDOW_DAYS` of now — see "Verified since this
draft was written" below for why `isActive` alone does nothing useful against real data today,
and Open Question 1 for the two constants' values
And an unknown league returns `notFound()`, exactly like `/[league]/fighter` and
`/[league]/calibration`
And zero ranked fighters (a league with no rated fights yet, or every fighter filtered out)
renders a calm empty state, not an error

**AC2 — Weight-class filter**
Given the same URL-param and chip-UI pattern as `/[league]/fighter` (`FilterChips`,
`?weightClass=...`)
When a fan selects a weight class
Then the list is scoped to fighters whose **most recent rated fight** (by
`fighter_rating_history.ratedAt`, joined to that fight's `weightClass`) was in that weight class
— not "has ever fought in it," which is `/[league]/fighter`'s coarser EXISTS-based filter and
would be wrong here (a fighter who moved weight classes mid-career would appear in both)
And the weight-class chip list is the distinct weight classes among currently-ranked fighters
only (never a class with zero ranked fighters in it)

**AC3 — Pagination**
Given more ranked fighters than fit on one page
When a fan reaches the end of the list
Then a "Load more" control (matching `/[league]/fighter`'s link-based pattern, not a client
JS infinite-scroll) fetches the next page via a keyset cursor on `(rating, fighterId)` — see
Open Question 3 for the page size

**AC4 — Caching and revalidation**
Given Story 7.1's `ratings.py` already purges the `"ratings"` cache tag on every successful
recompute (verified: see "Verified since this draft was written," below — no Python change
needed)
Then the rankings query is a `"use cache"` function tagged `cacheTag("ratings", "fighters")`
with `cacheLife("hours")`, so either a ratings recompute or a fighter-data ingest purges it

**AC5 — Nav, sitemap, a11y**
Given the existing "Explore" primary-nav section and sitemap conventions
Then `/[league]/rankings` is recognized by `getActiveNavKey()`'s Explore-matching pattern
(`app/lib/nav/primaryNav.ts`) so the Explore tab/row highlights on this page, exactly like
`/[league]/fighter`
And the route (one entry per league, no per-fighter fan-out — this is a single list page, not
`generateSitemaps()`-style per-entity paging) is added to `app/sitemap.ts`
And no odds/betting/sportsbook language or links appear anywhere on the page (FR27), and the
page and its new components pass `axe-core` with zero violations

---

## Tasks / Subtasks

- [ ] **Task 1 (AC1, AC2, AC4):** Query — `app/lib/db/queries/rankings.ts`
  - [ ] 1a. `getRankingsPage(league, filters)`, `"use cache"`, `cacheTag("ratings", "fighters")`, `cacheLife("hours")`. Resolve league, `notFound`-equivalent `null` return on unknown slug (mirror `getFighterDirectoryPage`'s shape).
  - [ ] 1b. Named constants `MIN_RATED_FIGHTS` and `ACTIVITY_WINDOW_DAYS` (Open Question 1), each with a comment explaining the choice.
  - [ ] 1c. Base candidate query: join `fighterRatings` → `fighters`, filter `isActive`, `ratedFights >= MIN_RATED_FIGHTS`, `lastFoughtAt >= now() - ACTIVITY_WINDOW_DAYS`, order by `rating desc, fighterId asc`, keyset-paginate (Open Question 3 for page size).
  - [ ] 1d. Weight-class filter: a `DISTINCT ON (fighter_id)` (or equivalent) subquery over `fighterRatingHistory` joined to `fights.weightClass`, ordered by `ratedAt desc` per fighter, to get each candidate's most-recent-rated-fight weight class (AC2 — **not** the coarser "ever fought in it" EXISTS `/[league]/fighter` uses).
  - [ ] 1e. Record (`W-L-D`) for just the current page's fighter IDs (small N — never the whole roster), batched in one grouped query, not N+1. **Use the corrected draw definition from 7.1** (`winnerId IS NULL AND method LIKE 'Decision - %'`), not `fighters.ts`'s existing `method.toLowerCase().includes("draw")`, which live data shows never matches (Open Question 4).
  - [ ] 1f. Distinct weight classes for the chip list, scoped to the already-filtered candidate set (AC2's last clause), not every weight class in the league.
  - [ ] 1g. `app/lib/db/queries/rankings.test.ts`.
- [ ] **Task 2 (AC1, AC2, AC3, AC5):** Page + template
  - [ ] 2a. `app/[league]/rankings/page.tsx` — thin glue: `generateMetadata`, `notFound()`, delegate rendering to a template component (mirror `/[league]/calibration/page.tsx`'s shape, not `/[league]/fighter/page.tsx`'s inline-everything shape).
  - [ ] 2b. `app/components/templates/RankingsPageTemplate.tsx` (+ `RankingsPageTemplateSkeleton`): ranked list, rank number, `FighterCard` (`list-row`, with `record` and a `keyStat` of `{ label: "RATING", value: Math.round(rating) }` — reuses existing props, no change to `FighterCard` itself), "Load more" link, empty state. `app/components/templates/RankingsPageTemplate.test.tsx` incl. axe.
  - [ ] 2c. Reuse `FilterChips`/`FilterChipsSkeleton` as-is (weight-class chips only; no gender/status chips needed here — AC1's `isActive` gate already covers "active," and rankings have no retired-fighter concept).
  - [ ] 2d. `app/[league]/rankings/loading.tsx` (mirror `/[league]/fighter/loading.tsx`).
- [ ] **Task 3 (AC5):** Nav + sitemap
  - [ ] 3a. Add `rankings` to `EXPLORE_LEAGUE_SECTION` in `app/lib/nav/primaryNav.ts`; extend `primaryNav.test.ts`.
  - [ ] 3b. Add a `rankings-0`-style entry to `app/sitemap.ts`: one `/[league]/rankings` URL per
    row of `select slug from leagues` (the same dynamic-enumeration-via-the-`leagues`-table
    pattern `getSitemapEvents`/`getSitemapFighters` already use — never a hardcoded `"ufc"`),
    not a per-fighter fan-out like `generateSitemaps()`'s fighter pages. Extend `sitemap.test.ts`.
- [ ] **Task 4 (AC5):** Full regression pass — JS gate (typecheck, lint, prettier, test, build); record counts in Dev Agent Record.
- [ ] **Task 5:** No README/runbook changes expected (read-only UI feature); confirm nothing in `docs/` claims this page doesn't exist yet and needs updating (e.g. a stray "ships no UI" reference carried over from 7.1 — grep before closing).

---

## Dev Notes

### Files to read first (do not assume — verify)

- `app/[league]/fighter/page.tsx` and `app/lib/db/queries/fighters-directory.ts` — the directory
  list / `FilterChips` / cursor-pagination pattern this story's filter UI and pagination mirror.
- `app/[league]/calibration/page.tsx` and `app/components/templates/CalibrationPageTemplate.tsx`
  — the thinner "page delegates to a template component" shape this story's page should follow
  instead (the fighter directory inlines everything in `page.tsx`; don't copy that part of it).
- `app/lib/db/queries/fighters.ts` — `getFighterPageData`'s existing wins/losses/draws
  computation. **Do not copy its draw detection as-is** — see "Verified since this draft was
  written," below.
- `app/lib/nav/primaryNav.ts` — `EXPLORE_LEAGUE_SECTION`, the exact regex AC5 means by "the
  Explore nav-matching pattern."
- `app/sitemap.ts` and `app/lib/db/queries/events.ts`'s `getSitemapEvents` — the
  dynamic-enumeration-via-`leagues`-table pattern every existing sitemap query already uses
  (never a hardcoded `"ufc"`). Rankings needs one URL per league, not per-fighter, so this is a
  small addition, not a new paged sitemap file (unless the league count ever gets large enough
  to matter, which it doesn't today).
- `app/components/composite/FighterCard.tsx` — already has unused `record` and `keyStat` props
  (Story 1.5 shipped them with no real caller yet); this story is their first consumer. Do not
  widen `FighterCard`'s own prop surface for a "rank number" — compose that in the new template
  instead (see Task 2b).
- `app/lib/db/schema.ts` — `fighterRatings`/`fighterRatingHistory` (Story 7.1): confirm the exact
  column names (`ratedFights`, `lastFoughtAt`, `ratedAt`) before writing the query.
- `docs/admin-cache.md` — `KNOWN_TAGS` (Story 6.3's manual-purge allowlist). Open Question 5.

### Verified since this draft was written (2026-12-23)

- **`fighters.isActive` is always `true` in real data — it does nothing useful as a filter
  today.** Grepped the entire ingest worker: `ParsedFighter.is_active` defaults to `True`
  (`packages/ingest/ingest/models.py`) and `packages/ingest/ingest/parsers/ufcstats.py` always
  passes `is_active=True` explicitly; nothing anywhere ever sets it `False`. AC1 still includes
  the `isActive` gate because the epic's own AC names it explicitly and a future ingest change
  could someday set it meaningfully — but don't expect it to filter anything out against today's
  data. The real "is this fighter still relevant" signal this story has to lean on is
  `fighter_ratings.lastFoughtAt` within `ACTIVITY_WINDOW_DAYS` (and `ratedFights >=
  MIN_RATED_FIGHTS`). Note the existing `/[league]/fighter` directory's own `status=active`
  filter has this exact same pre-existing no-op problem — not something to fix here, just don't
  be surprised the two pages behave identically on this axis.
- **`fighters.ts`'s existing draw detection never matches any real row.** `getFighterPageData`
  computes `draws` via `f.method?.toLowerCase().includes("draw")` — but Story 7.1's live query
  of real `fights.method` values (9,038 completed fights) found **no row anywhere contains the
  substring "draw"**; UFCStats reuses the same `Decision - Unanimous/Split/Majority` labels for
  a draw as for a win, distinguished only by `winner_id IS NULL`. This is a pre-existing bug in
  the fighter profile page (out of scope here — not filed as a fix in this story; flagging it is
  enough), but it means copying that logic into the rankings query's own record computation would
  propagate a known-wrong result into brand-new code. Use the corrected definition from 7.1's
  `elo.py` instead: `winnerId IS NULL AND method LIKE 'Decision - %'`. See Open Question 4 for
  whether to also fix `fighters.ts` while in the area.
- **No Python change is needed for AC4.** `ratings.py` (Story 7.1) already calls
  `revalidate_paths([], tags=["ratings"], ...)` on every successful run, and `run.py`'s own
  post-ingest call already includes `"fighters"`. Tagging this query with both means either
  event purges it — nothing in `packages/ingest` needs to change.
- **`MIN_RATED_FIGHTS = 3` has a direct precedent already in this codebase**:
  `packages/ml-service/ml_service/predict_upcoming.py`'s own module docstring states "Fights
  whose fighters have fewer than 3 prior fights get no prediction (by design)." Reusing the same
  threshold for "is this fighter's rating meaningful enough to rank" keeps one consistent
  "too little data" line across the app rather than inventing a second one. See Open Question 1.

### Key decisions (defaults — flag if you want different)

1. Page is a thin `page.tsx` + a `RankingsPageTemplate` component, following `/[league]/calibration`'s
   shape, not `/[league]/fighter`'s inline shape — keeps the ranked-list rendering independently
   unit- and axe-testable without a full Next.js route render.
2. `FighterCard`'s existing `record`/`keyStat` props are reused as-is; the rank number is
   composed in the template (e.g. a small leading badge/column), not added to `FighterCard`.
3. Record (W-L-D) is computed only for the current page's fighters, never the whole roster —
   avoids an N-fighter-wide query or N+1 pattern for what could be a large active roster.

---

## Open Questions — need Calvin's call before `dev-story`

1. **`MIN_RATED_FIGHTS` and `ACTIVITY_WINDOW_DAYS` values.** Recommended: `MIN_RATED_FIGHTS = 3`
   (direct precedent: `predict_upcoming.py`'s own "fewer than 3 prior fights" eligibility line —
   see above) and `ACTIVITY_WINDOW_DAYS = 730` (24 months — generous enough to include fighters
   coming off a long injury layoff or contract dispute, which are common in this sport, while
   still excluding genuinely retired/inactive fighters). Alternative: a shorter window (e.g. 365
   days) if Calvin wants the list to read as "who's fighting *right now*" more strictly.
2. **Weight-class filter correctness over performance.** Recommended: compute "most recent rated
   fight's weight class" at read-time via a `DISTINCT ON`/window-function join (no migration, no
   Python change) rather than denormalizing a `weightClass` column onto `fighter_ratings` written
   by `ratings.py`. Keeps 7.2 entirely a read-side Next.js story. Alternative: if this join proves
   too slow in practice (unlikely at current data volume — a few thousand rated fighters at
   most), a follow-up story could add the denormalized column; flag that as deferred work rather
   than doing it preemptively here.
3. **Page size for the ranked list.** Recommended: **50** (a ranked leaderboard reads naturally
   with more rows per page than a browsing grid; `/[league]/fighter`'s `PAGE_SIZE = 24` is sized
   for a multi-column grid, not a single list). Alternative: reuse `24` for consistency with the
   fighter directory if Calvin would rather keep one page-size constant across both pages.
4. **Should `app/lib/db/queries/fighters.ts`'s pre-existing draw-detection bug be fixed while
   this story is already touching the same concept?** Recommended: **no, leave it** — it's a
   different page (fighter profile), already shipped, out of this story's stated scope, and a
   silent behavior change to an unrelated page deserves its own story/ask rather than riding in
   on this one (same posture 6.6 took with the `predict_upcoming.py` Sentry gap). Alternative:
   fix it here too, since the correct logic is now written down in two places (7.1's `elo.py` and
   this story) and a third copy-paste of the wrong version would be worse than fixing the
   original.
5. **Should `"ratings"` be added to `KNOWN_TAGS` in `app/lib/ingest/cachePurge.ts`** (the
   `/admin/cache` manual-purge allowlist, Story 6.3), now that it's a real, consumed tag (unlike
   7.1's state, where it was a documented-but-unused no-op)? Recommended: **yes** — an operator
   should be able to manually purge rankings the same way they can purge `"fighters"`/`"events"`/
   `"predictions"` today, and 7.1 explicitly deferred this exact registration to "whichever story
   first makes the tag real." Alternative: leave it unregistered until Story 7.3 also consumes
   the tag, registering it once for both at once.

---

## Dev Agent Record

_(filled in during implementation)_
