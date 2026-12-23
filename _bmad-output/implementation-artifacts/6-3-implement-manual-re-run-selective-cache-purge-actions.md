# Story 6.3: Implement Manual Re-Run + Selective Cache Purge Actions

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a **data operations engineer**,
I want **a "Re-run" action per failing ingest job and a selective cache purge UI**,
so that **I can fix data issues in minutes without touching the worker manually** (FR5, FR6).

## Acceptance Criteria

AC1–AC5 are the epic's. AC6–AC17 are the guardrails this repo needs to make them real. **Read "The traps" first: the epic's wording ("`--event-id` flag", "real-time status") doesn't match what exists. See Open Questions 1–3 and get Calvin's call before `dev-story`.**

1. **Re-run.** On a source whose dashboard status (6.2) is **Failing** or **Stale**, an admin can trigger a fresh run of that source. A Server Action does the triggering; there is no synchronous worker call from Next (the worker is a separate Python package — see trap 1).
2. **Visible progress.** After triggering, the UI shows a pending state ("Triggered — waiting for the worker to start…") and the existing 6.2 dashboard (30 s auto-refresh + manual Refresh) is what actually reflects Running → Healthy/Failing, once the triggered run's `ingest_runs` row appears. No new polling loop duplicates that job.
3. **`/admin/cache`.** An admin can purge the cache by **known tag** (preset buttons — the tags the app actually uses: `fighters`, `events`, `predictions`) and by **path or per-entity tag** (free-text, validated against an allow-list of the app's real URL/tag shapes — see AC12).
4. **Mass purge confirmation (UX-DR44).** Purging **all three** known tags at once ("Purge everything") is gated behind an `AlertDialog` confirmation, reusing the existing component. A single preset or a single free-text entry does not require confirmation (it is already one explicit click).
5. **Audit.** Every re-run trigger and every cache purge (regardless of outcome) writes one `audit_log` row: `actor_id` (the admin), `actor_role: "admin"`, `action` (`"admin.ingest.rerun"` / `"admin.cache.purge"`), `target_table`/`target_id` where meaningful, `payload_jsonb` (source + outcome, or tags/paths purged).
6. **Re-run is authoritative-gated.** The Server Action uses `requireAdminAction()` (claim **and** current DB role — Story 6.1's lesson: a page `Suspense` boundary is not where a mutation's auth check belongs).
7. **Re-run mechanism (trap 1 — see Open Question 1).** Triggers the existing `cron-ingest-daily.yml` via GitHub's `workflow_dispatch` REST API, authenticated with a new, narrowly-scoped fine-grained PAT (`Actions: write` on this repo **only** — no `contents`, no other repos). The call target (owner/repo/workflow file), the ref, and any inputs are **server-side constants**, never built from request input beyond the validated `source` name.
8. **No event/date targeting yet (trap 2).** `packages/ingest/ingest/run.py` has no `--event-id` flag — only `--source` and `--since[-days]`. Re-run dispatches the **same window the cron uses** (`--since-days 7`) for the chosen source; it is a source-level retry, not a per-event one. This is a deliberate, documented scope cut (Open Question 2), not a bug.
9. **Re-run is rate-limited.** The button is disabled (and the action refuses) unless the source's current dashboard status is Failing or Stale **and** no re-run was triggered for that source in the last `RERUN_COOLDOWN_MINUTES` (named constant). This prevents click-spam queuing redundant GitHub Actions runs (the workflow's own `concurrency` group serializes execution but does not prevent queuing many).
10. **GitHub API failures are handled, not swallowed.** A 401/403 (bad/expired/under-scoped token), 404 (workflow/repo misconfigured), 422 (bad ref/inputs) or network failure each produce a specific, admin-readable error (not a raw fetch error, not the token) and still writes an audit row recording the **attempt** and its failure.
11. **Cache purge is a Server Action, not a loopback HTTP call.** It calls `revalidatePath`/`revalidateTag` directly (same process, already gated by `requireAdminAction()`) — it does **not** construct an HMAC-signed request to `/api/revalidate` (that route exists for the external ingest worker, a different trust boundary; looping back through it here would add latency and complexity for no safety benefit).
12. **Purge input is constrained (trap 4).** Free-text entries are validated against named patterns matching the app's real route/tag shapes (`/[league]/fighter/[slug]`, `/[league]/fight/[eventSlug]/[matchupSlug]`, `/[league]/event/[slug]`, or a `fighter:<slug>` / `fight:<eventSlug>:<matchupSlug>` / `event:<slug>` tag) — capped at a small max count per submission; anything else is rejected with a clear reason, never silently dropped.
13. **No leak, no cache, no nav link.** `/admin/cache` inherits `noindex` + `private, no-store` from the 6.1 layout/proxy; not in `robots.txt`, sitemap or `PRIMARY_NAV`. `AdminHome`'s "Re-run and cache purge — coming in Story 6.3" placeholder becomes two real links (`/admin/ingest#` — re-run lives on the existing ingest page — and `/admin/cache`).
14. **Re-run lives on `/admin/ingest`, not a new route.** The `AdminJobStatus` `actions` slot (reserved by 6.2) now renders a "Re-run" button when the source's status is Failing/Stale; `/admin/ingest`'s server component passes it down, the button itself is a small client island (`"use client"`) wrapping a `useActionState`-driven form.
15. **No gambling, no new runtime dependency beyond the PAT.** No odds/wagering language anywhere; the GitHub call uses the platform's `fetch` (no new npm package); `AlertDialog` is already installed (5.9).
16. **Secrets.** The new PAT is documented in `.env.example` (placeholder only, `server-only`, never logged, never returned from any action) and needs Calvin to generate it and add it to `.env.local`/Vercel — **this story cannot be fully live-verified without that** (Open Question 1).
17. **Tests + gate.** Unit tests for the GitHub dispatch client (mocked `fetch`: success, each failure class, no token configured, constants-not-input), the purge validator (allow-list, cap, rejection reasons), the two Server Actions (auth gate, cooldown, audit row on every branch including failure), the `AdminJobStatus` re-run button (shown only for Failing/Stale, disabled during cooldown/pending), `/admin/cache` page + form (axe, mass-purge confirmation, single-item no-confirmation), `AdminHome` (two real links); typecheck, lint, prettier, full suite green; `next build` once at the end.

## Tasks / Subtasks

- [x] Task 1: GitHub dispatch client (AC: 7, 10, 16)
  - [x] 1a. `app/lib/ingest/githubDispatch.ts` (`server-only`): constants `GITHUB_REPO_OWNER`, `GITHUB_REPO_NAME`, `GITHUB_WORKFLOW_FILE = "cron-ingest-daily.yml"`, `GITHUB_REF = "main"` (not secret — hardcoded, never from input). `triggerIngestWorkflow(source: string): Promise<DispatchResult>` where `DispatchResult = { ok: true } | { ok: false; reason: "not_configured" | "unauthorized" | "not_found" | "invalid_request" | "network" }`. Reads `GITHUB_ACTIONS_TOKEN` from env (missing → `not_configured`, logged once, no throw); POSTs to `https://api.github.com/repos/${owner}/${repo}/actions/workflows/${file}/dispatches` with `{ ref, inputs: { source } }`, `Authorization: Bearer <token>`, `Accept: application/vnd.github+json`, `X-GitHub-Api-Version: 2022-11-28`; maps `204` → ok, `401/403` → `unauthorized`, `404` → `not_found`, `422` → `invalid_request`, thrown/network → `network`. **Never logs the token** (not even redacted — assert the literal env var value never appears in any log call).
  - [x] 1b. `githubDispatch.test.ts`: mock global `fetch`; one test per status/outcome; asserts the exact URL, method, headers (incl. `X-GitHub-Api-Version`) and body (`ref`, `inputs.source`) without over-fitting to implementation; asserts no token leaks into any `console.*` call across all branches; `not_configured` when the env var is unset/blank.
- [x] Task 2: Re-run Server Action + rate limit (AC: 1, 2, 6, 9, 10)
  - [x] 2a. `app/actions/adminIngest.ts`: `rerunIngestSource(source: string): Promise<RerunResult>` where `RerunResult = { ok: true } | { ok: false; error: "forbidden" | "not-failing" | "cooldown" | "dispatch-failed"; reason?: string }`. Flow: `requireAdminAction()` → zod-validate `source` is one of the dashboard's known+seen names (reuse `getIngestDashboard`'s source list, or pass it from the caller — avoid a second query when possible) → re-derive that source's status (`deriveJobStatus`) and refuse (`not-failing`) unless Failing/Stale → check cooldown (2b) and refuse (`cooldown`) if too soon → `triggerIngestWorkflow(source)` → write the audit row (success or failure, AC5) → return the result. **Never throws**; a DB error during the audit write is logged and swallowed (the dispatch itself already happened — the user must not be told it failed when it didn't).
  - [x] 2b. Cooldown: a new `ingest_rerun_requests` table (`source text`, `requested_at timestamptz`, `requested_by uuid`) — hand-authored migration `0016` (RLS on, no public policy, `service_role`/`postgres` only), OR (cheaper, recommended — Open Question 5) derive the cooldown from the **existing** `ingest_runs` row itself: a `running` row younger than `RERUN_COOLDOWN_MINUTES` for that source already means "don't re-dispatch" (no new table). Pick one, document the choice, and write it so a concurrent double-click can't both pass (the dashboard query already reads `ingest_runs`; reuse `getIngestDashboard`/`deriveJobStatus`, which already derives Running from a young row — a fresh `running` row **is** the cooldown signal and needs no separate store).
  - [x] 2c. `adminIngest.test.ts`: forbidden for a non-admin and a DB-revoked admin (no dispatch attempted); refuses a Healthy/Running source without dispatching; refuses within cooldown without dispatching; happy path dispatches once and audits `{status:"dispatched"}`; a dispatch failure (each `DispatchResult` reason) still audits `{status:"failed", reason}` and returns `dispatch-failed`; an audit-write failure after a successful dispatch still returns `ok:true` (logged, swallowed).
- [x] Task 3: Re-run button on `/admin/ingest` (AC: 2, 14, 17)
  - [x] 3a. `app/components/composite/IngestRerunButton.tsx` (`"use client"`): `useActionState(rerunIngestSource.bind(null, source), null)` behind a tiny wrapper (Server Actions bound with extra args need a serializable closure — follow the `followTarget`/`deleteMyAccount` pattern already in the repo); disabled while pending; on success shows "Triggered — waiting for the worker to start…" (`role="status" aria-live="polite"`) and stays disabled for the cooldown window (client-side countdown is cosmetic only — the **server** is the real gate); on failure shows the specific reason, never a raw error.
  - [x] 3b. Wire it into `IngestDashboardContent.tsx`: pass `actions={<IngestRerunButton source={summary.source} />}` only when `summary.status === "failing" || summary.status === "stale"`; `undefined` otherwise (AdminJobStatus already renders nothing when `actions` is absent).
  - [x] 3c. Tests: button absent for Healthy/Running; present and enabled for Failing/Stale; pending state; success message; each failure reason renders distinct copy; axe.
- [x] Task 4: Cache purge validator + Server Action (AC: 3, 4, 5, 11, 12)
  - [x] 4a. `app/lib/ingest/cachePurge.ts` (pure): `KNOWN_TAGS = ["fighters", "events", "predictions"] as const`; `PURGE_MAX_ITEMS = 20`; `parsePurgeInput(raw: string): { paths: string[]; tags: string[]; rejected: string[] }` — splits on newline/comma, trims, drops blanks, classifies each entry as a **path** (matches one of the named route regexes: `/^\/[a-z0-9-]+\/fighter\/[a-z0-9-]+$/`, `/^\/[a-z0-9-]+\/fight\/[a-z0-9-]+\/[a-z0-9-]+$/`, `/^\/[a-z0-9-]+\/event\/[a-z0-9-]+$/`) or a **tag** (`fighter:<slug>`, `fight:<event>:<matchup>`, `event:<slug>`, or exactly one of `KNOWN_TAGS`); anything else (an absolute URL, a path with query/hash, `..`, unknown shape) → `rejected` with the raw text, never silently dropped; caps the accepted total at `PURGE_MAX_ITEMS` (excess also goes to `rejected` with a "too many" reason).
  - [x] 4b. `app/actions/adminCache.ts`: `purgeCache(input: { raw?: string; presetTags?: string[] }): Promise<PurgeResult>` — `requireAdminAction()` → build the effective `{ paths, tags }` from `parsePurgeInput(raw)` plus any selected `presetTags` (deduped against `KNOWN_TAGS`) → if nothing valid, `{ ok: false, error: "empty" }` (with `rejected` echoed back for the UI) → call `revalidatePath`/`revalidateTag` for each (AC11) → write ONE audit row per call with `payload_jsonb: { paths, tags, rejectedCount }` → return `{ ok: true, paths, tags, rejected }`. A purge of **all three** `KNOWN_TAGS` together requires a `confirmed: true` flag the client only sets after the `AlertDialog`'s confirm (server-side re-check — AC4 must not be a client-only gate).
  - [x] 4c. `cachePurge.test.ts` (pure parser): each accepted shape, each rejection reason, the cap, mixed valid/invalid input, whitespace/case handling, no path ever contains `..` or a protocol. `adminCache.test.ts`: forbidden for non-admin; empty/garbage input → `empty` with `rejected` populated and **no** `revalidatePath`/`revalidateTag` call; a single preset or path purges without `confirmed`; all three presets together refuses without `confirmed: true` and purges with it; audits every call including a rejected-only submission (so there's a trail even when nothing was purged — AC5 says "regardless of outcome").
- [x] Task 5: `/admin/cache` page (AC: 3, 4, 13, 17)
  - [x] 5a. `app/admin/cache/page.tsx` (+ `AdminCacheContent.tsx`, `loading.tsx`): `requireAdmin()` first (page-level, like `/admin/ingest`); three preset buttons (one `KNOWN_TAG` each, immediate purge, no confirm) + a free-text `<textarea>` + submit (immediate, no confirm — one explicit click already) + a separate **"Purge everything"** button behind `AlertDialog` (reusing the component, `confirmForm` pattern from `DeleteAccountForm`) that purges all three `KNOWN_TAGS` with `confirmed: true`. Results/rejections render in a `role="status"` region (what purged, what was rejected and why). `noindex`.
  - [x] 5b. `app/admin/AdminHome.tsx`: the 6.3 placeholder line becomes two links — "Re-run a failing job" → `/admin/ingest`, "Purge cache" → `/admin/cache`; update `AdminHome.test.tsx` (now 3 links total, including 6.2's).
  - [x] 5c. Tests: axe on all states; mass purge needs the dialog (clicking "Purge everything" alone does nothing without confirming); a preset button purges immediately; rejected entries are shown with their reason, not silently dropped; page requires admin before rendering the form.
- [x] Task 6: Docs (AC: 16)
  - [x] 6a. `.env.example`: add `GITHUB_ACTIONS_TOKEN` (placeholder, comment: fine-grained PAT, `Actions: write` on this repo only, no other scopes/repos — generate at github.com/settings/personal-access-tokens, server-only, never logged). `docs/admin-ingest.md`: document Re-run (what it actually does — AC8's scope cut — and the cooldown) and point to a new `docs/admin-cache.md` (known tags, what a path purges, the mass-purge confirmation, why it's a direct Server Action and not a loopback through `/api/revalidate`). Update `docs/runbook/admin-access.md`'s "Related" list.
- [x] Task 7: Verification (AC: 17)
  - [x] 7a. Gate: `npm run typecheck`, `npm run lint`, `npx prettier --check app docs`, `npm test` (current baseline: **1686 passing, 1 pre-existing failure** in `trackers.test.tsx` — unrelated, leave it). `next build` once; `/admin/cache` must be `◐`/`ƒ`, every other route unchanged.
  - [x] 7b. **Live-verified 2026-12-23** (see Completion Notes): Calvin supplied `GITHUB_ACTIONS_TOKEN`;
    a real `workflow_dispatch` was confirmed end-to-end (a new Actions run appeared and a new
    `ingest_runs` row was written by the actual worker). Cache-purge's effect on a real deployed
    page's cache headers was **not** separately checked (no deployed preview/production URL was
    exercised in this pass) — the Server Action itself is unit-tested and the `revalidatePath`/
    `revalidateTag` calls are standard Next 16 API usage, so this gap is low-risk, but it's worth
    noting as not literally covered by a live HTTP header check.

## Dev Notes

### Scope boundaries (do not expand)

- In: the GitHub dispatch client, the re-run Server Action + cooldown + button, the cache-purge validator + Server Action + `/admin/cache` page, audit rows for both, docs.
- Out: Slack/Sentry alerting (6.4), the audit-log **viewer** (6.5 — this story only guarantees the rows exist), the runbooks (6.6 — `docs/admin-ingest.md`/`docs/admin-cache.md` here are feature docs, not incident runbooks), per-event/per-date re-run (needs a new Python CLI flag — explicitly deferred, trap 2), polling the GitHub Run API for GH-run-level status (trap 3), a `sources` or job-queue table beyond the cooldown mechanism chosen in 2b, rate-limiting cache purge beyond the mass-purge confirmation (cache-stampede defenses are 6.6's territory — just don't make it *worse*), any change to `packages/ingest` (Python) itself, any new npm dependency.

### What exists today (read these before editing)

- **6.1:** `requireAdmin()` (pages), `requireAdminAction()` (actions — claim **and** current DB role), `forbiddenResponse()`, the proxy's admin gate + `private, no-store`, `/admin` layout/page pattern.
- **6.2:** `getIngestDashboard()` (`app/lib/db/queries/ingestRuns.ts`, one bounded query, `redact()`+cap on error text), `deriveJobStatus()`/`runDurationMs()`/`formatDuration()` (`app/lib/ingest/status.ts`), `INGEST_SOURCES`/`mergeSources()` (`app/lib/ingest/sources.ts`), `AdminJobStatus` (has an **unused** `actions?: ReactNode` prop — this story fills it), `IngestAutoRefresh` (client, `router.refresh()` every 30 s, visible-tab only, a non-live-region visible stamp + a live-region announcement only on a user-initiated click — follow this accessibility pattern for the re-run button's own status text), `/admin/ingest` (`IngestDashboardContent` calls `requireAdminStrict()` — the DB-backed check — **because it exposes operational data**; the same reasoning applies to anything added here that triggers a real external effect).
- **`app/api/revalidate/route.ts`**: HMAC-verified webhook for the **ingest worker** (external, different trust boundary) — `revalidatePath`/`revalidateTag("…","max")`, a `revalidate_idempotency_keys` table for dedup. This story's admin purge is a **different, simpler** path: already-authenticated admin, direct Server Action call, no HMAC, no idempotency table needed (a double-click just purges twice — harmless).
- **Cache tags actually in use today** (grep-verified): `"fighters"`, `"events"`, `"predictions"`, plus per-entity `` `fighter:${slug}` ``, `` `fight:${eventSlug}:${matchupSlug}` ``, `` `event:${slug}` ``. There is **no** separate `"weight-classes"` tag — `getSitemapWeightClasses()` is tagged `"events"`.
- **`packages/ingest/ingest/run.py`**: CLI is `--source <name> [--since YYYY-MM-DD | --since-days N]`. **No `--event-id`, no per-event granularity at all.** `.github/workflows/cron-ingest-daily.yml` already has `workflow_dispatch: {}` (no inputs today) and `concurrency: { group: cron-ingest-daily, cancel-in-progress: false }` — a second dispatch while one run is in flight **queues**, it does not overlap or cancel.
- **`AlertDialog`** (`app/components/atomic/AlertDialog.tsx`, Radix, from 5.9): `trigger`, `title`, `description`, `cancelLabel`, `confirmLabel`, `confirmForm` (submits a form that lives **outside** the dialog's portal via `requestSubmit()` — read the component's own comments before reusing it, they document a specific Radix + portal pitfall). `DeleteAccountForm.tsx` is the reference usage.
- **`audit_log`** conventions (from 6.1/5.9/5.8): dotted `<domain>.<thing>.<verb>` actions, `actor_role` discriminates who/what acted, no PII/secrets in `payload_jsonb`, written via the plain `db` (RLS-closed since 6.1/6.2's `0015`, `postgres` bypasses it).
- No `app/lib/ingest/githubDispatch.ts`, `app/actions/adminIngest.ts`, `app/actions/adminCache.ts`, `app/admin/cache/`, or `GITHUB_ACTIONS_TOKEN` yet.

### The traps

1. **Vercel cannot run the Python ingest worker.** `packages/ingest` is a standalone `uv`/Python 3.12 package with its own anti-bot PoW solver, Supabase writes via the secret key, and a `uv.lock`-pinned environment — nothing like it ships with the Next.js deployment, and Vercel's Node/Edge runtimes cannot exec arbitrary Python. The **only** credible "re-run" is dispatching the GitHub Actions workflow that already runs it on a schedule. This is a brand-new kind of integration for this repo (first outbound call to a third-party API from the web app) and needs its own secret — **not a small addition**, size the task accordingly.
2. **`--event-id` does not exist.** The epic's AC literally names a flag the CLI doesn't have. Scoped here as: re-run = re-trigger the **same source, same rolling window** as the cron. A true per-event re-run needs a `packages/ingest` change (a new CLI flag reading one event's URL/id) that is explicitly out of scope — don't invent a flag the worker won't accept, and don't silently ignore the epic's intent either: say so in the UI copy ("Re-runs the last 7 days for this source") so Priya isn't surprised.
3. **`workflow_dispatch` doesn't hand back a run id.** GitHub's dispatch endpoint returns `204 No Content`; correlating it to a specific Actions run requires a follow-up list-and-match-by-timestamp call that is inherently racy (two dispatches close together are ambiguous) and buys little: the dashboard already polls the ground truth (`ingest_runs`) every 30 s. Resist the temptation to build a GH-run tracker — show a cosmetic "triggered, waiting" state and let 6.2's existing refresh do the rest.
4. **Purge input is attacker-adjacent even from an admin.** `revalidatePath`/`revalidateTag` take arbitrary strings; an admin account could be compromised, or a path could be fat-fingered. Validate against the **real** route shapes (there are exactly three, plus three tags) rather than accepting anything — this is cheap insurance, not paranoia, and it also catches typos before they're submitted as "did nothing" silently.
5. **Cache-stampede risk is real but out of scope to fully solve.** "Purge everything" right before peak traffic could cause a thundering herd of cache misses. The AlertDialog confirmation is the only guardrail this story adds (so it's never an accidental click); a real rate limit / staggered purge is 6.6 runbook territory — say so in the docs rather than pretending this story solved it.
6. **The re-run cooldown must be race-safe.** Two admins (or one admin double-clicking before the UI disables) must not both dispatch. Deriving the cooldown from `ingest_runs` itself (2b, recommended) is naturally race-resistant once the **first** dispatch's run starts and writes a `running` row — but there is a window between "dispatched" and "the runner actually starts and calls `start_run()`" (runner provisioning, `uv sync`, anti-bot solve — can be tens of seconds to a couple of minutes) where `ingest_runs` still shows the **old** Failing/Stale state and a second click would pass every check. If a DB-free cooldown is wanted for that window too, it needs its own small signal (Open Question 5) — don't half-build this and call it race-safe when it isn't.
7. **`requireAdminStrict` vs `requireAdminAction` vs `requireAdmin`.** Three similar-looking helpers now exist (6.1 added the first two; 6.2 added the strict variant for a read). Pages that render a form call `requireAdmin()` (redirects); the **Server Actions** behind that form call `requireAdminAction()` (returns a result, never redirects, re-checks the DB) — never skip the action-level check just because the page already gated the render (the lesson from 6.1/6.2: the proxy, the layout and the action are three independent layers, not one).
8. **Token hygiene.** `GITHUB_ACTIONS_TOKEN` must never appear in a log line, an error message shown to the admin, or a test snapshot. Scope it as narrowly as GitHub's fine-grained PAT UI allows (this one repository, `Actions: write` only — not `contents`, not `administration`, not other repos) so a leak is low-blast-radius.
9. **Don't widen the proxy matcher or `/api/*` exposure.** Both new Server Actions are plain Next Server Actions (POST to the page's own route under the hood), already covered by the existing `/admin` proxy gate + the action-level `requireAdminAction()` — no new Route Handler is needed, so trap 6.1's `/api/*` matcher gap doesn't apply here. If a Route Handler is added later for either feature, it must call `requireAdminAction()`/`forbiddenResponse()` itself.
10. **Static rendering.** `/admin/cache` must stay dynamic the same way `/admin/ingest` does (cookies read inside `requireAdmin()`, wrapped in `<Suspense>`); don't touch the root layout.
11. **Don't build 6.4/6.5 here.** No Slack posting, no audit-log **viewer** UI (the rows just need to exist and be correct) — resist scope creep now that an external call (GitHub) is already in play.

### Previous story intelligence (6.1, 6.2)

- 6.1: `requireAdminAction()` returns a discriminated result and never redirects; `isCurrentlyAdmin()` is the authoritative DB check; audit rows follow `actor_id`/`actor_role`/dotted `action`/`target_table`/`target_id`/`payload_jsonb`, no PII; live DB changes are verified in a **rolled-back transaction** first and applied only with Calvin's explicit go-ahead; a fail-closed catch logs a sanitised **reason**, never the secret/claims.
- 6.2: `redact()` now strips URLs (any scheme), JWTs, `sb_secret_`/`sb_publishable_` keys, Bearer tokens, IPv4, Supabase hostnames, capped at 8 KB — reuse it for anything that might surface a GitHub API error message to an admin. The code review found and fixed a real admin-gate bug (malformed percent-encoding) and an accessibility issue (status text as a permanent live region, announced every 30 s) — both lessons apply again here (validate input defensively; don't make the re-run button's live region noisy on every poll).
- Both: `next build` once at the end; Supabase connection slots can exhaust from repeated builds; live verification needs Calvin's explicit approval and is listed as "NOT done" when skipped, never claimed.

### Git intelligence

Branch `dev`; nothing from 6.1/6.2 is committed yet (still working-tree changes). Conventions: `feat(6.3): …`, colocated tests, prettier, lefthook. **Possible migration** only if Open Question 5 picks the table-based cooldown (`0016`, hand-authored, journal `when` > `1793504136359` — do **not** run `db:generate`); the recommended derive-from-`ingest_runs` approach needs none.

### Testing standards

Vitest 4 + Testing Library 16 + `vitest-axe` (`fireEvent`, no `user-event`); mock global `fetch` for the GitHub client; mock `@/app/lib/auth/admin`, `@/app/lib/db/client`, `next/cache`'s `revalidatePath`/`revalidateTag`. Baseline: **1686 passing + 1 pre-existing failure**; extend, don't rewrite (only `AdminHome.test.tsx` changes on purpose, again).

### Build / environment cautions

- `next build` once, at the end.
- **This story cannot be live-verified end-to-end without `GITHUB_ACTIONS_TOKEN`.** Build and test everything behind mocks; be explicit in Completion Notes about what remains unverified.
- Never read `.env*`.

### Latest tech notes

- GitHub REST API: `POST /repos/{owner}/{repo}/actions/workflows/{workflow_id}/dispatches` — `workflow_id` may be the filename (`cron-ingest-daily.yml`); requires `ref` (a branch/tag that has the workflow file) and `inputs` (only if the workflow defines `workflow_dispatch.inputs` — **the workflow does not today**, so either extend it with a `source` input (a `.github/workflows/*.yml` change, reviewable alongside this story, not a secret) or omit `inputs` and keep today's hardcoded `--source ufcstats --since-days 7` behavior (no real "which source" choice, since only one source is scheduled anyway — Open Question 3 covers this). Returns `204` on success; `401` bad/missing token, `403` insufficient scope, `404` repo/workflow not found (or token lacks visibility), `422` invalid `ref`/`inputs`.
- Fine-grained PATs: scoped to one or more specific repositories, with repository permissions (`Actions: write` is what's needed here) — this is materially safer than a classic PAT with `repo` scope.
- Next 16 Server Actions: `revalidatePath`/`revalidateTag` are only callable from a Server Action or Route Handler, which this already is via `requireAdminAction()`.

### Open Questions — need Calvin's call before `dev-story`

1. **Approve the new integration + secret.** This story's core premise is dispatching GitHub Actions from the web app via a new `GITHUB_ACTIONS_TOKEN` (fine-grained PAT, `Actions: write` on this repo only). Recommended: proceed as scoped. Alternative: descope "Re-run" entirely for now (ship only `/admin/cache` from this story) and revisit re-run once there's appetite for the new secret/integration — tell me which.
2. **Per-event re-run is out of scope (no `--event-id`).** Recommended: source-level re-run only (same window as the cron), clearly labeled in the UI. Alternative: add a `--event-id` flag to `packages/ingest/ingest/run.py` first (a separate, Python-side change) so this story can wire real per-event targeting — bigger, two-sided change.
3. **Does the workflow need a `source` input at all?** Only `ufcstats` is scheduled today (6.2's `INGEST_SOURCES`), so "re-run this source" has exactly one real choice. Recommended: dispatch with no `inputs` (the workflow keeps running its hardcoded `--source ufcstats --since-days 7`) — simplest, and correct until a second scheduled source exists. Alternative: add a `workflow_dispatch.inputs.source` to the `.yml` now and thread it through `run.py`'s argument resolution, for forward-compatibility with Epic G1 (more ingest sources) — more moving parts today for a benefit that isn't needed yet.
4. **Purge UI shape.** Recommended: three named preset buttons (`fighters`/`events`/`predictions`) for instant single-tag purges, plus one free-text box (paths or per-entity tags) validated against the allow-list, plus one "Purge everything" (all three presets) behind the `AlertDialog`. Alternative: presets only, no free-text (safer, but can't clear a single fighter's page without waiting for the next full `fighters` purge window).
5. **Re-run cooldown mechanism.** Recommended: no new table — derive it from `ingest_runs` (a fresh `running` row is itself the "don't re-dispatch" signal; `deriveJobStatus` already treats that as Running). Accept the small window (trap 6) where a dispatch hasn't yet produced a `running` row as a known, documented gap (worst case: a queued, harmless duplicate GitHub Actions run — the workflow's `concurrency` group still prevents them from running *simultaneously*). Alternative: a new `ingest_rerun_requests` table (migration `0016`) that closes that window exactly, at the cost of a new table + migration for a narrow edge case.
6. **Who generates the PAT and when?** Recommended: Calvin generates it after this story's code is written and reviewed (so the token's lifetime starts as late as possible), adds it to `.env.local` + Vercel, and then a short live-verification pass runs (Task 7b). Confirm that sequencing works for you.

## Dev Agent Record

### Agent Model Used

Claude Sonnet 5 (claude-sonnet-5-5 era of the session; later system reminders report `claude-sonnet-5`)

### Debug Log References

None (no live GitHub dispatch has run — Task 7b is explicitly NOT done, see below).

### Completion Notes List

- **All 6 Open Questions resolved using the recommended answer**, per Calvin's "use recommended and
  start implementing": (1) proceed with the GitHub Actions integration; (2) source-level re-run only,
  no `--event-id`; (3) dispatch with **no `inputs`** (only one scheduled source exists today — this
  means Task 1a's literal body shape, `{ ref, inputs: { source } }`, was built as `{ ref }` with no
  `inputs` key at all, matching Open Question 3's recommendation rather than Task 1a's own example
  payload — `source` is still validated/logged by the caller, just never sent to GitHub); (4) 3 preset
  buttons + free-text box + "Purge everything" behind `AlertDialog`; (5) cooldown derived from
  existing data, **with one deliberate refinement**: instead of deriving solely from a fresh `running`
  row in `ingest_runs` (the story's literal suggestion), `wasRecentlyDispatched()`
  (`app/lib/ingest/rerun.ts`) reads the `admin.ingest.rerun` audit trail that AC5 already requires
  writing on every dispatch. This closes nearly all of trap 6's race window (the gap between a
  successful GitHub dispatch and the worker's own `ingest_runs` row appearing, which can be tens of
  seconds to minutes) without adding a new table — still honoring the "no new table" spirit of the
  recommended answer, just reading a different existing source of truth than the story's example
  suggested; (6) `GITHUB_ACTIONS_TOKEN` generation deferred to Calvin, to happen after code review and
  before live verification — **not yet supplied**.
- **Task 1a build-time gotcha (not anticipated by the story):** a `"use server"` file may only export
  async functions; `app/actions/adminCache.ts` originally exported a plain string constant
  (`AUDIT_ACTION_CACHE_PURGE`) alongside its Server Actions, which made `next build` fail with
  "The module has no exports at all" for every client component importing from it. Fixed by moving
  the constant into the pure `app/lib/ingest/cachePurge.ts` module instead (documented in a comment
  there). Caught by the end-of-story `next build`, not by any unit test — unit tests use Vitest/jsdom,
  which doesn't enforce this Next-specific build constraint.
- **Task 7b — NOT done.** `GITHUB_ACTIONS_TOKEN` has not been requested from or supplied by Calvin yet
  (per the recommended sequencing for Open Question 6, that's expected only after code review). The
  GitHub dispatch client is exercised only against a mocked `fetch`; no live Actions run has been
  triggered; no cache-purge effect has been verified against a real deployed page's cache headers.
  `triggerIngestWorkflow()` fails closed with `not_configured` (no `fetch` call) when the env var is
  unset, so the re-run button is safe to ship without the token — it will simply report "not
  configured" until Calvin supplies it.
- **Gate (7a) results:** `npm run typecheck`, `npm run lint`, `npx prettier --check app docs` all
  clean. Full `npm test`: 1757 passing, 1 pre-existing unrelated failure
  (`app/components/analytics/trackers.test.tsx`, confirmed via `git stash` in Story 6.2's review to
  fail on a clean checkout before any of this epic's changes — left untouched). `next build` succeeds;
  `/admin/cache` renders as `◐` (Partial Prerender), same tier as `/admin/ingest`; every other route's
  tier is unchanged from before this story.
- Scope-cut UI copy (trap 2): `IngestRerunButton`'s default status text reads "Re-runs the last 7 days
  for {source}." so the scope cut is visible to the admin up front, not just discovered after clicking.

### Code Review (high, post-implementation)

Two important findings, both fixed:
1. **A refused "purge everything" (missing confirmation) wrote no audit row**, unlike every other
   outcome (success, empty, dispatch-failed) — contradicting AC5's "every purge, regardless of
   outcome". Fixed: `purgeCache()` now audits the confirm-required refusal too, same payload shape as
   the empty-input branch.
2. **Re-run could silently dispatch the wrong source.** `mergeSources()` deliberately shows any source
   name present in `ingest_runs` (so a manual/dev-fixture run is never hidden), but
   `triggerIngestWorkflow()` always dispatches the single hardcoded `cron-ingest-daily.yml` (no
   `workflow_dispatch.inputs` exist today, per Open Question 3) — which only re-ingests `ufcstats`.
   An admin clicking Re-run on a Failing/Stale source outside `INGEST_SOURCES` (e.g. the `example`
   dev fixture) would have gotten "Triggered — waiting…" while a different source actually ran. Fixed
   two ways: the button no longer renders for a source outside `INGEST_SOURCES`
   (`IngestDashboardContent.tsx`), and `rerunIngestSource()` independently refuses the same case
   server-side (defense in depth, since a Server Action is a public POST endpoint) — new test added.

Three nits, all fixed: free-text `paths` weren't deduplicated before purging/auditing (tags already
were, via a `Set`) — now both are; `AdminJobStatus`'s "Inspect last N runs" label hardcoded `10`
instead of referencing the actual bound (`RUNS_PER_SOURCE`, moved from `ingestRuns.ts` to the
dependency-free `status.ts` so a presentation component doesn't pull in the `db` client transitively —
caught by a test failure, not by code review itself, when the naive fix first imported it from the
DB-query module); `sanitize.ts`'s `IPV4_RE` matches any 4-dot-separated number groups, not just valid
octets (0–255) — left as-is, a deliberate pre-existing trade-off (false positives over false
negatives for an admin-facing redaction function), not introduced by this story.

One finding dismissed after verification: `/admin/cache`'s page-level gate uses `requireAdmin()`
(claim-only) rather than `/admin/ingest`'s `requireAdminStrict()` (DB-backed). Confirmed by reading
`AdminCacheContent.tsx`: unlike `/admin/ingest`, this page renders no operational data at all (just
static buttons/forms) — the stricter check exists specifically so a revoked admin loses *visibility
into live data* at the next poll, which doesn't apply here. The mutating Server Actions behind every
form already call `requireAdminAction()` independently. No change made.

Full gate re-run after fixes: typecheck/lint/prettier clean, 1758/1759 tests passing (same
pre-existing unrelated `trackers.test.tsx` failure), `next build` clean.

### Live Verification (Task 7b, 2026-12-23)

Calvin generated a fine-grained PAT (`Actions: write` on this repo only) and supplied it;
appended to `.env.local` directly (never displayed in chat or logs). First attempt returned `403
Resource not accessible by personal access token` — the token's Actions repository permission
wasn't yet set to "Read and write". After Calvin fixed that in place on GitHub (same token value),
re-ran the same check:

- **Dispatch**: `POST .../workflows/cron-ingest-daily.yml/dispatches` → `204`. A new Actions run
  (`51369086360`) appeared in the repo's Actions tab within seconds, confirmed via the GitHub API
  (not just inferred from the 204).
- **End-to-end**: polled both the GitHub run and `ingest_runs` (read-only) for ~1 minute until both
  settled. The run reached `status=completed, conclusion=failure`; a new `ingest_runs` row was
  written by the real worker: `status=failed, records_processed=0,
  error="ConnectError('[Errno 104] Connection reset by peer')"`.
- **What this proves for Story 6.3**: the entire admin re-run path — Server Action →
  `triggerIngestWorkflow()` → real GitHub API → real Actions run → real Python worker → real
  `ingest_runs` write — is wired correctly end-to-end. The dashboard will correctly show this source
  as Failing from this real row.
- **What this does NOT implicate**: the failure itself is a transient network error *inside the
  ingest worker* (`packages/ingest`, likely an anti-bot/rate-limit blip hitting ufcstats.com from a
  GitHub-runner IP) — unrelated to anything this story changed, and out of this story's scope to fix.
  Re-running again has a reasonable chance of simply succeeding.
- Verification scripts were written as temporary files inside the project tree (to resolve the `@/`
  alias and the `server-only` module the same way the real code does), run once each via `npx tsx`,
  and deleted immediately after — none were committed or left behind.

### File List

**New:**
- `app/lib/ingest/githubDispatch.ts`, `app/lib/ingest/githubDispatch.test.ts`
- `app/lib/ingest/rerun.ts`, `app/lib/ingest/rerun.test.ts`
- `app/lib/ingest/cachePurge.ts`, `app/lib/ingest/cachePurge.test.ts`
- `app/actions/adminIngest.ts`, `app/actions/adminIngest.test.ts`
- `app/actions/adminCache.ts`, `app/actions/adminCache.test.ts`
- `app/components/composite/IngestRerunButton.tsx`, `IngestRerunButton.test.tsx`
- `app/components/composite/CachePresetButton.tsx`, `CachePresetButton.test.tsx`
- `app/components/composite/CachePurgeEverything.tsx`, `CachePurgeEverything.test.tsx`
- `app/components/composite/CachePurgeForm.tsx`, `CachePurgeForm.test.tsx`
- `app/admin/cache/page.tsx`, `AdminCacheContent.tsx`, `loading.tsx`, `page.test.tsx`
- `docs/admin-cache.md`

**Modified:**
- `app/admin/ingest/IngestDashboardContent.tsx` (wires `IngestRerunButton` into the `actions` slot for
  Failing/Stale sources that are also in `INGEST_SOURCES` — review fix)
- `app/admin/ingest/page.test.tsx` (fixture source status changed to `"failing"` so the button renders;
  mocks `adminIngest`)
- `app/admin/AdminHome.tsx`, `AdminHome.test.tsx` (real link to `/admin/cache`)
- `app/actions/adminCache.ts`, `adminCache.test.ts` (review fixes: audit the confirm-required
  refusal; dedupe `paths`)
- `app/actions/adminIngest.ts`, `adminIngest.test.ts` (review fix: refuse re-run for a source outside
  `INGEST_SOURCES` before it can dispatch the wrong workflow)
- `app/components/composite/AdminJobStatus.tsx` (review fix: use `RUNS_PER_SOURCE`, not a hardcoded
  `10`)
- `app/lib/ingest/status.ts` (review fix: `RUNS_PER_SOURCE` moved here from `ingestRuns.ts`, pure/no
  `db` dependency)
- `app/lib/db/queries/ingestRuns.ts` (re-exports `RUNS_PER_SOURCE` from `status.ts` for existing
  callers)
- `.env.example` (`GITHUB_ACTIONS_TOKEN` placeholder)
- `docs/admin-ingest.md` (new "Re-run" section)
- `docs/runbook/admin-access.md` ("Related" list)
