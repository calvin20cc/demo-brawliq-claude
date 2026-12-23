# Story 6.2: Build /admin/ingest Dashboard with AdminJobStatus

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a **data operations engineer (Priya)**,
I want **a dashboard showing the status of every ingest source and its recent runs**,
so that **I can see at a glance whether ingest is healthy and investigate failures quickly** (FR3, NFR-O3, Journey 5).

## Acceptance Criteria

AC1–AC4 are the epic's. AC5–AC14 are the guardrails this repo needs to make them work end-to-end. **Read "The traps" 1 first: scoping this story turned up a live security gap on the very table the dashboard reads (and six sibling tables). See Open Question 1 and get Calvin's call before `dev-story`.**

1. **Page.** `/admin/ingest` lists **each configured ingest source** with its current status — **Healthy / Failing / Running / Stale** — as one `AdminJobStatus` row per source (UX-DR27). Server-rendered; admin-only (6.1's proxy gate **and** the page's own `requireAdmin()`).
2. **Row content.** Each `AdminJobStatus` shows: source name, status (text label + icon, never colour alone), last-run start time and duration, `records_processed`, last **successful** run time, and — when the latest run failed — a short, **redacted** error preview.
3. **Inspect.** Each row expands (native disclosure) to show the **last 10 runs** for that source: started, duration, outcome, records, and the redacted error. Works without JavaScript; keyboard-operable; state survives the auto-refresh.
4. **Refresh.** The page refreshes itself every **30 s** (visible tab only) and has a manual **Refresh** button; both re-render on the server (`router.refresh()`), never a client fetch of ingest data. A "Updated hh:mm:ss UTC" stamp shows when the data was read.
5. **Status derivation (pure, tested).** `deriveJobStatus()` in `app/lib/ingest/status.ts` — see the table in Dev Notes. Exactly one status per source; an unknown/never-run source is **Stale** (not Healthy). Thresholds are named constants.
6. **Sources.** The list is `INGEST_SOURCES` (a constant in `app/lib/ingest/sources.ts`, currently `["ufcstats"]` — the scheduled source) **unioned with any other source name present in `ingest_runs`** (so a manual `example`/future source run is never invisible). A source with **zero** runs still renders (as Stale, "no runs recorded").
7. **Data layer.** `getIngestDashboard(now)` in `app/lib/db/queries/ingestRuns.ts` (`server-only`; plain `db`, **not** `"use cache"`, no `cacheTag` — admin data must be live): one query per concern, bounded (last 10 runs per source via a window function), parameterised, never throws raw DB errors to the page (a failure renders an error state with a Refresh button and logs a sanitised line).
8. **Error text is untrusted.** `ingest_runs.error` holds `repr(exc)` from the worker and can contain URLs, hostnames, ids. Run it through the existing `redact()` (`app/lib/account/sanitize.ts`), truncate (preview 160 chars; expanded view 1,000), render as **escaped text** in a `<code>`/`<pre>` (never `dangerouslySetInnerHTML`, never a link), and keep it out of logs.
9. **Access control.** `app/admin/ingest/page.tsx` calls `requireAdmin()` itself (a layout doesn't re-run on client navigation — the 6.1 lesson); the query module is only ever called after it. No Server Action or Route Handler is added in this story (re-run is 6.3), so there is nothing to call `requireAdminAction()` on yet.
10. **`AdminJobStatus` component** (`app/components/composite/AdminJobStatus.tsx`, server component + a tiny `"use client"` refresher elsewhere): props are plain data (`source`, `status`, `latestRun`, `lastSuccessAt`, `runs`); an optional `actions?: ReactNode` slot exists for 6.3's Re-run / Purge buttons but **renders nothing now**. Tokens only (`success`/`danger`/`warning`/`info`/`surface`…); AA contrast; each status has a distinct icon + word.
11. **Admin landing.** `AdminHome`'s placeholder "Ingest dashboard — coming in Story 6.2" becomes a real link to `/admin/ingest` (the 6.1 test that asserted "no links" changes on purpose); the other two placeholders (6.3, 6.5) stay text.
12. **No leak, no cache.** The page inherits `noindex` and the proxy's `private, no-store`; nothing about it is added to `robots.txt`, the sitemap, `PRIMARY_NAV` or any public link.
13. **No worker coupling.** The web app reads the table only. It does **not** import the Python worker, call the worker, or use `SUPABASE_SECRET_KEY` here.
14. **Tests + gate.** Unit tests for `deriveJobStatus` (full matrix), the source union, the query (SQL shape, bounds, failure path), `AdminJobStatus` (each state, axe, no colour-only, error escaping, empty/never-run), the refresher (30 s interval, hidden-tab pause, cleanup, manual button), and the page (admin gate, error state); typecheck, lint, prettier, full suite green; `next build` once at the end.

## Tasks / Subtasks

- [x] Task 1: Pure status model (AC: 5, 6)
  - [x] 1a. `app/lib/ingest/sources.ts`: `INGEST_SOURCES = ["ufcstats"] as const` with a comment pointing at `packages/ingest/ingest/sources/__init__.py` (`SOURCES` registry — the TS side cannot import it; `example` is a dev fixture and deliberately not listed) and a `mergeSources(known, seen)` helper (stable order: known first, then seen A→Z, de-duplicated, trimmed, empty names dropped).
  - [x] 1b. `app/lib/ingest/status.ts`: `type JobStatus = "healthy" | "failing" | "running" | "stale"`, constants `STALE_AFTER_HOURS = 36`, `RUNNING_MAX_MINUTES = 45` (Open Question 3), and `deriveJobStatus({ latest, lastSuccessAt, now })`. Pure, no I/O. Also `runDurationMs(run)` (null while running / on a clock-skewed negative value).
  - [x] 1c. `status.test.ts` — the full matrix in Dev Notes (never run; running fresh; running hung → stale; failed latest → failing even if a success is recent; success fresh → healthy; success but older than 36 h → stale; failed latest AND no success ever → failing; future-dated `started_at`; `finished_at` before `started_at`; exact threshold boundaries ± 1 ms). `sources.test.ts` (union, order, dedupe, empty).
- [x] Task 2: Data layer (AC: 7, 8)
  - [x] 2a. `app/lib/db/queries/ingestRuns.ts` (`server-only`): `getIngestDashboard(now: Date): Promise<IngestDashboard>` returning `{ generatedAt, sources: Array<{ source, status, latest, lastSuccessAt, runs }> }`. Queries (plain `db`, drizzle/`sql`, parameterised): (i) distinct `source` from `ingest_runs`; (ii) last 10 runs per source — `row_number() over (partition by source order by started_at desc, id)` ≤ 10; (iii) last success per source — `max(finished_at) filter (where status = 'success')`. Run (ii) and (iii) in one round-trip where practical; **bounded and not N+1**. Map rows to a plain serialisable DTO (ISO strings or `Date`s — be consistent) and apply `redact()` + length caps **here**, so no component ever sees raw error text.
  - [x] 2b. Failure handling: catch → log `describeFailure(err)` (sanitised) → return `{ ok: false }` (discriminated result) so the page renders its error state; never leak the driver message to the UI.
  - [x] 2c. `ingestRuns.test.ts`: mocks `@/app/lib/db/client` like `adminRole.test.ts`; asserts the SQL text (window function, `limit`/`<= 10`, no string interpolation of inputs), the DTO mapping (redaction of a URL / uuid / email in `error`, truncation at the caps, `error: null` stays null), the source union with a source that only appears in the DB, a source with zero runs, and the failure path (sanitised log, no raw error in the result).
- [x] Task 3: `AdminJobStatus` + refresher (AC: 2, 3, 4, 10)
  - [x] 3a. `app/components/composite/AdminJobStatus.tsx` (server component, no `"use client"`): a `<section aria-labelledby>` per source containing a native `<details>` — `<summary>` shows name + status badge (icon + word) + last run (`<time dateTime>` + relative via `formatTimeAgo`) + records + last success + error preview; the body is a table/`<ol>` of the last 10 runs (started, duration, outcome word, records, error). Status → tokens: healthy `success`, failing `danger`, running `info`, stale `warning`. Respect `prefers-reduced-motion` (no spinner animation required — a static icon is fine). 44px summary target.
  - [x] 3b. `app/components/composite/IngestAutoRefresh.tsx` (`"use client"`): `useRouter().refresh()` every 30 s while `document.visibilityState === "visible"`; pauses when hidden, refreshes once on becoming visible if > 30 s elapsed; clears the interval on unmount; a **Refresh** `<Button>` (`aria-live` status "Refreshing…" via `useTransition`); shows `Updated hh:mm:ss UTC` from a prop. No ingest data crosses the client boundary.
  - [x] 3c. Tests: each of the 4 states renders its word + icon (not colour alone) and passes axe; never-run source (`latest: null`); a failed run shows the **escaped** error (a `<script>`/HTML string renders as text); expanded list shows ≤ 10 runs; `actions` slot renders nothing now but renders when supplied; refresher uses fake timers (30 s tick, hidden-tab pause/resume, unmount cleanup, button triggers refresh once).
- [x] Task 4: Route + landing link (AC: 1, 9, 11, 12)
  - [x] 4a. `app/admin/ingest/page.tsx` (server): heading, `<Suspense>` + an async `IngestDashboardContent` that **first** `await requireAdmin()`, then `getIngestDashboard(new Date())`, renders one `AdminJobStatus` per source, the `IngestAutoRefresh` bar, and an error state (message + Refresh) when the query result is `{ ok: false }`. `loading.tsx` skeleton (pulse blocks, `aria-hidden`). No `generateStaticParams`, no `"use cache"`.
  - [x] 4b. `app/admin/AdminHome.tsx`: make the first list item a real `<Link href="/admin/ingest">`; update `AdminHome.test.tsx` on purpose (it asserts zero links today) — exactly one link, correct href, axe still clean.
  - [x] 4c. `app/admin/ingest/page.test.tsx`: `requireAdmin` is called **before** the query (order assertion); a non-admin's redirect propagates and the query is never called; success renders one row per source; failure renders the error state with a Refresh button and **no** raw error text; axe on both.
- [x] Task 5: Docs (AC: all)
  - [x] 5a. `docs/admin-ingest.md` (new): what each status means and the thresholds (and where to change them), how sources are listed (the TS constant vs the Python registry — "add a source in both"), why the page is uncached, how the 30 s refresh works, how error text is redacted, and "what to do when it says Stale/Failing" (link to the 6.6 runbook as a TODO until it exists). Update `docs/runbook/admin-access.md` "Related".
- [x] Task 6: Verification (AC: 14)
  - [x] 6a. Gate: `npm run typecheck`, `npm run lint`, `npx prettier --check app docs`, `npm test` (baseline **1592 passing, 1 pre-existing failure** in `app/components/analytics/trackers.test.tsx > LandingTracker > blocked sessionStorage` — unrelated; do not "fix" it here). `next build` **once, at the end**; `/admin/ingest` must be `◐`/`ƒ`, every other route unchanged.
  - [ ] 6b. Manual (browser, signed in as the admin): the live data shows `ufcstats` as **Healthy** (the latest live run is a success, 2026-12-20); the last 10 runs expand and include the earlier failed runs with a redacted error; the 30 s tick and the Refresh button re-render; a non-admin account is bounced to `/`. If any step is not done, list it under "NOT done" and do **not** claim it.

## Dev Notes

### Scope boundaries (do not expand)

- In: the status model, the `ingest_runs` read query, `AdminJobStatus` (+ the refresher), `/admin/ingest`, the landing link, docs.
- Out: **Re-run / Purge cache actions** (6.3 — the component only reserves an `actions` slot), Slack/Sentry alerting (6.4), the audit-log viewer (6.5), runbooks (6.6), any change to the Python worker or its `ingest_runs` writes, a `sources` DB table, pagination/filters/search over runs, charts/trend graphs, CSV export, per-target (event/fight) drill-down, websockets/SSE live updates (G7), and the unrelated `events.ts` silent-fight-drop logging item from `deferred-work.md` (see Open Question 6).

### What exists today (read these before editing)

- `ingest_runs` (`app/lib/db/schema.ts:168`): `id, created_at, updated_at, source text, started_at, finished_at (nullable), status enum('running','success','failed') default 'running', records_processed int default 0, error text`. **No index except the PK**, no `league_id`. ~175 rows live (153 success / 22 failed), roughly one per day plus manual runs; latest `ufcstats` run 2026-12-20 (success, 40 records). Largest `error` is 117 chars; one contains a URL.
- Writer: `packages/ingest/ingest/db.py` — `start_run(source)` inserts `running`; `finish_run(...)` sets `status`, `finished_at`, `records_processed`, `error`. `run.py`: `error = repr(exc)` on a systemic failure, or `"all N target(s) failed; 0 records written"`. A run that **crashes before `finish_run`** (runner killed, timeout, `finish_run` itself failing — it is logged and swallowed) stays `running` forever → that is why "Running" needs an age limit (trap 3).
- Scheduling: `.github/workflows/cron-ingest-daily.yml` — 09:00 UTC daily, `timeout-minutes: 30`, `--source ufcstats --since-days 7`. Observed start times drift to ~14:56–15:43 UTC (runner queue/anti-bot solver), so cadence is ~24 h ± several hours.
- Sources: the Python registry `SOURCES` = `{example, ufcstats}`; only `ufcstats` is scheduled; `example` is a fixture.
- 6.1 deliverables to reuse: `requireAdmin()` (`app/lib/auth/admin.ts`), `app/admin/layout.tsx` (Suspense gate, `noindex`), `AdminHome`, the proxy gate + `private, no-store`.
- `app/lib/account/sanitize.ts` — `redact()` (URL/uuid/email → `[url]`/`[id]`/`[email]`) and `describeFailure()`. `app/lib/utils/formatTimeAgo.ts` exists. `app/components/atomic/Button.tsx`, `AlertDialog.tsx` (for 6.3, not needed here).
- Design tokens (`app/globals.css`): `bg/surface/surface-2/border/text/text-muted`, `success/danger/warning/info`, `brand-*`, `prediction-*`.
- No `app/lib/ingest/`, no `ingestRuns` query module, no `AdminJobStatus` yet.

### The traps

1. **Public-schema exposure — verified live (2026-12-20).** After 6.1 fixed `audit_log`, a read-only check of `pg_class` + `information_schema.role_table_grants` shows **`events`, `fighters`, `fights`, `leagues`, `rounds`, `ingest_runs` and `revalidate_idempotency_keys` have RLS OFF while `anon` (and `authenticated`) hold INSERT/SELECT/UPDATE/DELETE/TRUNCATE**. The publishable key ships in the browser bundle, so anyone can read, rewrite or `TRUNCATE` every fact table through PostgREST, forge `ingest_runs` rows (which this dashboard would then display as truth), or plant `revalidate_idempotency_keys` to block cache revalidation. Nothing in `app/` reads these tables through the Supabase client (all access is Drizzle as `postgres`, which bypasses RLS) and the ingest worker uses the secret key (also bypasses RLS), so enabling RLS with no policies and revoking the `anon`/`authenticated` grants should break nothing — **verify in a rolled-back transaction first**, exactly like 6.1. This is the same class of finding as 6.1's `audit_log`, bigger in blast radius. **Recommended: a separate, immediate hotfix migration (`0015`) for all seven tables, done before or alongside this story** — not smuggled into a dashboard story. Open Question 1.
2. **Don't trust what the dashboard shows until trap 1 is closed.** Because `ingest_runs` is anon-writable today, a "Healthy" row proves nothing about the worker. Say so in the docs until the lockdown ships.
3. **"Running" can be a lie.** A crashed run never reaches `finish_run`. Derive: `running` and `now - started_at ≤ RUNNING_MAX_MINUTES` → **Running**; `running` and older → **Stale** (hung), shown with "Run started X ago and never finished". The workflow timeout is 30 min, so 45 min is the cut-off (Open Question 3). Never show a 3-day-old `running` row as Running.
4. **"Stale" is derived, not stored.** There is no `stale` in the enum. Stale = no successful run within `STALE_AFTER_HOURS` (36 h = 24 h cadence + the observed ~6 h drift + margin), or never run, or hung (trap 3). Healthy must mean "the latest run succeeded **and** a success is recent" — a source can have a successful latest run that is old (cron stopped), which must read Stale, not Healthy.
5. **Failing beats Stale beats Healthy; Running beats Failing only while the run is fresh.** If a fresh run is in flight, show Running even if the previous run failed (the failure is still visible in the run list). A latest run that failed → Failing even when an older success is within 36 h (the newest information wins; `lastSuccessAt` is still shown).
6. **Error text is untrusted and may be sensitive** (AC8). `repr(exc)` can embed URLs/hosts/ids. Redact in the **query layer**, cap length, render escaped. Don't `title=`-leak the full string either. Never put it in a `console.*` call.
7. **Timezones.** Everything is UTC; show "UTC" in the stamp and the absolute times; relative time (`formatTimeAgo`) is a convenience next to a `<time dateTime>`. The page is dynamic, so the "ago" values are computed per request — no hydration mismatch as long as the **server** renders them and the refresher doesn't recompute them on the client.
8. **Auto-refresh must be cheap and safe.** `router.refresh()` re-runs the server component (one small query). Pause when the tab is hidden; clear the interval on unmount; never stack timers across renders (React Strict Mode double-invokes effects in dev — clean up properly). Preserve the expanded/collapsed state: native `<details>` DOM state survives a server re-render as long as the element keeps its key — key rows by `source`.
9. **`requireAdmin()` in the page, not just the layout.** Layouts don't re-run on client-side navigation (6.1). The `<Suspense>` boundary means the async content component is where the check runs; assert in a test that the query is not reached for a non-admin.
10. **Connection slots.** Supabase connection slots were exhausted (53300) by repeated builds before; the dashboard's per-refresh query should be one or two bounded queries using the shared `db` pool — no per-source loop of queries, no per-tick connections.
11. **`cacheComponents`.** Don't read `new Date()` at module scope or in a `"use cache"` scope; call it inside the async server component (after the cookies read via `requireAdmin()` it's already dynamic). Keep the root layout static.
12. **Source list drift.** The TS constant and the Python registry are two lists. The union-with-DB rule (AC6) means a new source shows up automatically once it has run; the constant only guarantees an *empty* scheduled source is visible. Document "add a source in both" and keep `example` out.
13. **Don't build 6.3 here.** No Re-run button, no cache purge, no Server Action, no `AlertDialog`. The `actions` slot is a prop only.
14. **Gambling rule / no external calls.** Nothing here touches odds or third parties; no new dependency (the 1.15 audit still runs).

### Status derivation (the contract `status.test.ts` encodes)

Inputs: `latest` = newest run by `started_at` (or null), `lastSuccessAt` = newest `finished_at` among `success` runs (or null), `now`.

| latest | condition | status |
|---|---|---|
| none | — | **stale** (no runs recorded) |
| `running` | `now - started_at ≤ 45 min` | **running** |
| `running` | older than 45 min | **stale** (hung) |
| `failed` | — | **failing** |
| `success` | `lastSuccessAt` within 36 h of `now` | **healthy** |
| `success` | `lastSuccessAt` older than 36 h | **stale** |

Edge cases to pin down in tests: `started_at` in the future (clock skew) → treated as "just started"; `finished_at < started_at` → duration `null`; a `success` run with null `finished_at` → `lastSuccessAt` falls back to `started_at`; exact boundaries (45:00.000 vs 45:00.001; 36 h ± 1 ms).

### Previous story intelligence (6.1, 5.x)

- 6.1: admin gating is layered — proxy → layout → **page**; fail closed; `requireAdmin` redirects with `redirect("/")` (never inside a try/catch); `private, no-store` is set on `/admin` responses by the proxy; the AdminHome test intentionally asserts no links (changes here); `adminRole.test.ts` shows how to assert a drizzle `sql` chunk (SQL text lives in `{value: string[]}` chunks, bound params are bare chunks). The live-DB workflow that worked: read-only inspection → rolled-back verification script → apply with `npm run db:migrate` (the tracking table is current through `0014`) → post-check; each live step needs Calvin's approval.
- 5.8/5.9: tests assert behaviour, redaction helpers, discriminated results, "NOT done" must be explicit; `next build` once.
- The previous review's lesson: put the *reason* in a log line when something fails closed, and never log claims/secrets.

### Git intelligence

Branch `dev`; 6.1 and its review fixes are **uncommitted** in the working tree (nothing has been committed since `6d3ce7d`). Conventions: `feat(6.2): …`, colocated tests, prettier, lefthook. **No migration in this story** unless Calvin chooses to fold the lockdown in (Open Question 1; if so it is `0015`, hand-authored, journal `when` > 1793417736359 — do **not** run `db:generate`).

### Testing standards

Vitest 4 + Testing Library 16 + `vitest-axe` (`fireEvent`, no `user-event`); fake timers for the refresher; mock `next/navigation` (`useRouter`, `redirect` throws a sentinel), `@/app/lib/auth/admin`, `@/app/lib/db/client`. Baseline: **1592 passing + 1 pre-existing failure**; extend, don't rewrite (only `AdminHome.test.tsx` changes on purpose).

### Build / environment cautions

- `next build` **once**, at the end. Don't run it while another build/`db:migrate` holds connections.
- Read-only live checks (to confirm the dashboard against real rows) are fine; any write or migration needs Calvin's explicit approval. Never read `.env*`.

### Latest tech notes

- Next 16: `router.refresh()` re-fetches the current route's server components without losing client state (details/open state is DOM state and persists); under `cacheComponents` a dynamic async component must sit in `<Suspense>`; read `node_modules/next/dist/docs/` before relying on any API (AGENTS.md).
- Postgres: `row_number() over (partition by source order by started_at desc, id)` for per-source top-N; `max(finished_at) filter (where status = 'success')` for last success; `ingest_runs` has no secondary index — fine at ~175 rows (+~1/day); add `(source, started_at desc)` only if the table grows past ~10⁵ rows.
- A11y: native `<details>/<summary>` is keyboard- and screen-reader-operable with no JS; status badges need text + icon; `<time dateTime>` for timestamps; `aria-live="polite"` for "Refreshing…".

### Open Questions — need Calvin's call before `dev-story`

1. **The public-table exposure (trap 1).** Recommended: a **separate hotfix first** — migration `0015` enabling RLS (no policies) and revoking `anon`/`authenticated` privileges on `events, fighters, fights, leagues, rounds, ingest_runs, revalidate_idempotency_keys`, verified in a rolled-back transaction and applied only with your approval (and a quick grep + app smoke test that nothing reads these through the Supabase client). Alternatives: fold it into this story (bigger scope, but the dashboard then reads trustworthy data), or lock down only `ingest_runs` here and defer the rest (leaves the fact tables writable by anyone — not recommended).
2. **Which sources are listed?** Recommended: a TS constant `["ufcstats"]` **plus** any source seen in `ingest_runs` (so manual/other runs are never hidden). Alternatives: only sources present in `ingest_runs` (a never-run scheduled source would be invisible), or a new `ingest_sources` table (more moving parts; belongs with G1's multi-source work).
3. **Thresholds.** Recommended: Stale if no success in **36 h**; a `running` row is hung after **45 min** (workflow timeout is 30). Alternative: 26 h / 35 min is tighter but would flap given the observed ~6 h start drift.
4. **Refresh mechanism.** Recommended: client `router.refresh()` every 30 s while the tab is visible + a manual button, page stays fully dynamic (no cache). Alternative: `"use cache"` with `cacheLife({ revalidate: 30 })` + a shared cache tag (cheaper under many admins, but stale-by-design and tag plumbing for little benefit with one or two admins).
5. **Inspect depth.** Recommended: expand shows the last 10 runs inline with the redacted error (cap 1,000 chars). Alternative: a separate `/admin/ingest/[source]` detail page (more navigation, better for deep links; 6.3/6.5 may want it later).
6. **The deferred `events.ts` silent-fight-drop logging item** (`deferred-work.md`: "add structured logging/Sentry capture in the admin observability story (6.2)"). Recommended: **out of scope** here — it's a data-layer logging concern, not a dashboard surface; I'll re-point the note at 6.4 (Sentry/Slack alerting). Alternative: include a small Sentry/structured-log call in this story.

## Dev Agent Record

### Agent Model Used

Claude Sonnet 5.5 (claude-sonnet-5-5)

### Debug Log References

- All six Open Questions were answered "recommended" by Calvin (2026-12-20): hotfix first (Q1), TS constant ∪ seen sources (Q2), 36 h / 45 min (Q3), client refresh every 30 s (Q4), inline Inspect (Q5), `events.ts` logging out of scope (Q6).
- Q1 follow-through — **migration `0015_lock_down_public_tables.sql`** (hand-authored, journal entry added). Scoping it found that `followTarget → targetExists()` runs as the `authenticated` role and SELECTs `fighters`/`fights`/`events`, so a blanket revoke/RLS-without-policy would have broken every follow. Final design: RLS on all 7 tables; `leagues`, `rounds`, `ingest_runs`, `revalidate_idempotency_keys` fully closed to `anon`/`authenticated`; `fighters`/`fights`/`events` keep a SELECT-only policy + SELECT grant for `authenticated`, nothing for `anon`; `TRUNCATE/REFERENCES/TRIGGER` revoked from `anon`/`authenticated` on the already-RLS tables (RLS can't police TRUNCATE).
- Rolled-back verification of 0015 against the live DB: **32/32 checks passed** (incl. the real follow flow as `authenticated`: existence check → insert → read → delete; `postgres`/Drizzle still reads everything). **0015 APPLIED LIVE 2026-12-20 by Calvin** (`npm run db:migrate`; the agent's attempt was blocked by the auto-mode check). Post-check (read-only): migration id 16 recorded; all 14 public tables have RLS; `ingest_runs`/`leagues`/`rounds`/`revalidate_idempotency_keys` closed to `anon`+`authenticated`; `fighters`/`fights`/`events` SELECT-only for `authenticated`, nothing for `anon`; `service_role` privileges intact; app pages, search, sitemap and the dashboard query all still return 200/rows.
- `redact()` only stripped `http(s)://` URLs, so a `postgres://user:pass@host` string inside an error message would have been logged. Widened to any URL scheme (+ tests); it also guards the 5.8/5.9 logs.
- Build log showed my 6.1 `getAdminUserId()` swallowing Next's "cookies() rejects during prerendering" signal (the same pre-existing pattern flagged in 5.5/5.6). Fixed with `unstable_rethrow(err)` + a test; the admin line no longer appears in the build log (the `getCurrentUserId`/`AccountContent` ones are pre-existing and untouched).
- The query was also run read-only against live data: 10 `ufcstats` rows, latest run success (2026-12-20), one earlier failure inside the window; the raw postgres-js driver returns `Date`s, and `toDate()` accepts both `Date` and ISO strings (drizzle's driver can return strings).

### Completion Notes List

- **Code review (2026-12-20, high effort; covered 6.1 + 6.2 + 0015):** 1 important, 5 nits, 1 pre-existing. Applied: (important) `normalizePathname` decoded the WHOLE path or nothing, so a malformed escape elsewhere (`/%61dmin/x%`) left `/%61dmin` undecoded and outside the admin/protected checks — verified NOT exploitable today (Next returns 404 for these) but now decoded segment-by-segment with a lenient per-segment fallback + tests (`/%61dmin%` is correctly NOT admin: the segment is `admin%`); new `requireAdminStrict()` (claim + DB role) used by `/admin/ingest` so a revoked/banned admin loses the data at the next 30 s refresh; `redact()` now also strips JWTs, `sb_secret_/sb_publishable_` keys, Bearer tokens, IPv4(:port) and `*.supabase.co` hosts, and caps its input at 8 KB (no quadratic blow-up); the source map is keyed by the TRIMMED name so a source stored with stray whitespace can't render as "no runs"; `AdminJobStatus` heading id is slugged and the heading/stats/error moved OUT of `<summary>` (summary is now a short label); the refresher's visible stamp is no longer a live region — only a user-initiated Refresh is announced. **Not applied (pre-existing, Calvin's call):** `ALTER DEFAULT PRIVILEGES … REVOKE ALL ON TABLES FROM anon, authenticated` so a future table can't be exposed by default — it would also make future migrations that rely on the default grants (like 0011's users/follows) need explicit GRANTs — and a CI check that every `public` table has RLS (needs a database in CI).

- Implemented: `app/lib/ingest/{sources,status}.ts`, `app/lib/db/queries/ingestRuns.ts`, `AdminJobStatus`, `IngestAutoRefresh`, `/admin/ingest` (+ `loading.tsx`, `IngestDashboardContent`), the landing link, `docs/admin-ingest.md`.
- Final gate: typecheck, `eslint --max-warnings=0`, `prettier --check app docs` clean; 1668/1669 tests (the 1 failure is the pre-existing `trackers.test.tsx` one); `next build` OK (`/admin/ingest` is `◐`, other routes unchanged).
- **NOT done:** (1) Task 6b — the browser walkthrough of `/admin/ingest` as the admin (expect `ufcstats` **Healthy**, the last 10 runs including the earlier failed ones with a redacted error, the 30 s tick + Refresh, and a non-admin bounced to `/`); (2) a signed-in follow smoke test in the browser (the follow path was verified as the `authenticated` role in the rolled-back transaction, not through the UI).

### File List

New: `app/lib/ingest/{sources,status}.ts` (+tests), `app/lib/db/queries/ingestRuns.ts` (+test), `app/components/composite/AdminJobStatus.tsx` (+test), `app/components/composite/IngestAutoRefresh.tsx` (+test), `app/admin/ingest/{page,loading,IngestDashboardContent}.tsx` (+`page.test.tsx`), `supabase/migrations/0015_lock_down_public_tables.sql`, `app/lib/db/migration-0015.test.ts`, `docs/admin-ingest.md`.
Changed: `app/admin/AdminHome.tsx` (+test), `app/lib/account/sanitize.ts` (+test), `app/lib/auth/admin.ts` (+test), `supabase/migrations/meta/_journal.json`, `docs/runbook/admin-access.md`.
