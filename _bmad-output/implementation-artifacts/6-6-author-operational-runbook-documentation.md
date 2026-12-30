# Story 6.6: Author Operational Runbook Documentation

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a **data operations engineer onboarding**,
I want **a runbook covering the most common incidents (ingest failure, ML outage, cache stampede)**,
so that **I can resolve incidents without needing to reverse-engineer the architecture**.

## Acceptance Criteria

AC1 is the epic's. AC2–AC8 are the guardrails this repo needs to make it real. **Read "The traps" before `dev-story` — the sharpest one is that this story is documentation-only: every incident type's *detection* mechanism already exists (or, in one case, was found to have a real gap) from prior stories, and this story's job is to write an accurate, grounded runbook for each, not to add new capture sites, new admin surfaces, or new alerting code.**

1. **The epic's.** Given the admin surfaces exist, when I open `docs/runbook/` in the repo, then I find one markdown file per incident type: `ingest-failure.md`, `ml-outage.md`, `cache-stampede.md`, `auth-incident.md`, and each runbook documents detection, immediate-action steps, the admin UI surfaces involved, and post-incident hygiene (audit log entry, regression test if applicable), and Sentry alert messages link to the relevant runbook URL in the public repo, and the runbook is reviewed against an actual incident at least once (Journey 5: Priya's scenario) and updated.
2. **This story adds no new code by default.** Every incident type's detection mechanism already exists: ingest failures via Sentry (`run.py`, 1.6/1.8) and `/admin/ingest`'s derived status (6.2); the ML-outage proxy signal via `fight.ts`'s non-fatal `captureMessage("ml_prediction_unavailable", ...)` (Story 4.10); cache-stampede has **no** dedicated signal today (6.3's Dev Notes already said so in writing — "a real rate limit/staggered purge is 6.6 runbook territory... just don't make it worse"); auth incidents via the audit trigger + `/admin/audit` (6.5) and `admin-access.md`'s existing revoke/ban procedure. Each runbook documents what's real, including gaps — it does not quietly paper over a gap by inventing a capability.
3. **A real, verified gap exists and must be documented, not silently fixed by default.** `packages/ml-service/ml_service/predict_upcoming.py`'s `main()` (the scheduled `cron-predict-daily.yml` job that actually produces predictions in this project — the "always-on Railway service" documented in `docs/runbook/ml-service-deploy.md` is explicitly the non-default alternative) catches its own top-level exception and only `log.error(...)`s it before returning exit code 1 — it never calls `sentry_sdk.capture_exception`. A real predict-job crash is therefore **invisible to Sentry** and only shows up as a failed GitHub Actions run. `ml-outage.md`'s Detection section must say this plainly (GitHub Actions' own run history is the *primary* signal for this specific failure mode, not Sentry) rather than imply Sentry catches everything. See Open Question 1 for whether to also fix the one-line gap.
4. **No new admin UI surface.** There is no `/admin/ml-service`-style dashboard, no `prediction_runs` table, nothing analogous to `/admin/ingest` for the predict job. `ml-outage.md` says so explicitly and points at what *does* exist today (GitHub Actions' own run history for `cron-predict-daily.yml`, Sentry's `service:ml-service` and `service:web` tagged events, and `/admin/cache`'s `predictions` tag purge for forcing fresh reads once the pipeline recovers) rather than inventing a surface that isn't there.
5. **"Sentry alert messages link to the relevant runbook URL" is Calvin's dashboard configuration, same posture as 6.4's Task 3.** The alert rule(s) already exist (6.4); updating their Slack-visible text/resource link to point at the real runbook URL, now that these files exist, is a Sentry-dashboard edit, not a code change — there is no `SENTRY_AUTH_TOKEN`-scripting path for this any more than there was for creating the rule itself. `docs/alerting.md`'s "Runbook link" section (which currently points at itself, by 6.4's own design, as a placeholder) gets repointed at the real per-incident-type files — that edit **is** code-adjacent (a docs file) and **is** in scope.
6. **Cache-stampede and auth-incident get no Sentry-alert link**, because neither has a Sentry capture point today (AC2) — don't invent one to satisfy this AC's letter; say so in both runbooks instead.
7. **The "reviewed against an actual incident... and updated" clause cannot be satisfied by writing docs alone.** No real incident has occurred in this project yet. This AC is explicitly left **NOT done** by this story — the runbooks ship ready to be used and ready to be corrected the first time reality disagrees with them, exactly as Journey 5's own narrative describes ("she... updates the runbook" *after* living through the incident, not before).
8. **Tests + gate.** No new test files are needed for pure markdown (no existing `docs/*.md` has a colocated test in this repo); if Open Question 1's one-line Sentry fix is taken, it gets the same `monkeypatch.setattr` test pattern Story 6.4 established. `npm run lint`/`prettier --check docs` (markdown is linted for prose/formatting consistency, not by ESLint) green; no `next build` needed unless code changes (Open Question 1).

## Tasks / Subtasks

- [x] Task 1: `docs/runbook/ingest-failure.md` (AC: 1, 2)
  - [x] 1a. Detection: Sentry `capture_exception` from `run.py`'s three capture points (target failure, systemic failure, `finish_run` failure — 1.6/1.8), tagged `service:ingest` (6.4), routed to `#brawliq-alerts`; **or** noticing a source reads Failing/Stale on `/admin/ingest` (6.2's `deriveJobStatus`, thresholds `RUNNING_MAX_MINUTES=45`, `STALE_AFTER_HOURS=36`).
  - [x] 1b. Immediate actions, in order: open `/admin/ingest`, expand "Inspect" on the failing source to read the redacted, capped error text (`ERROR_MAX_CHARS=1000`); distinguish a genuine parser break (HTML structure changed — Journey 5's exact scenario) from a transient network blip (the real precedent found during 6.3's live verification: a `ConnectError`/connection-reset was judged transient and out of scope, not a bug to chase); if a parser break, patch `packages/ingest`, deploy; use the Re-run button (dispatches `cron-ingest-daily.yml` via `GITHUB_ACTIONS_TOKEN`, 6.3) — note its 5-minute cooldown (derived from the `admin.ingest.rerun` audit trail) and that it can only dispatch sources in `INGEST_SOURCES` (today: `ufcstats` only — a source visible on the dashboard only because of a manual/dev-fixture row cannot be re-run this way, 6.3's own guard); confirm success via the dashboard's 30s auto-refresh.
  - [x] 1c. If stale pages are now showing old data after a successful re-run, use `/admin/cache` to purge the **specific** affected `event:<slug>`/`fighter:<slug>`/`fight:<event-slug>:<matchup-slug>` tags — not "Purge everything" (see `cache-stampede.md` for why) — mirroring Journey 5's "targeted cache purge... within five minutes."
  - [x] 1d. Post-incident hygiene: confirm the `admin.ingest.rerun` audit row exists (`/admin/audit`, filter `action = admin.ingest.rerun`); if the root cause was a parser/HTML change, add a regression test against the new HTML pattern in `packages/ingest`'s test suite (Journey 5's own resolution step); update this file if the incident revealed a gap in it.
- [x] Task 2: `docs/runbook/ml-outage.md` (AC: 1, 2, 3, 4)
  - [x] 2a. Explain the architecture fact that shapes this whole runbook: there is **no synchronous web → ml-service call anywhere** (Story 4.10's own scope note, re-confirmed) — predictions are written by `cron-predict-daily.yml` (`python -m ml_service.predict_upcoming`, the actual relied-on path; the always-on Railway service is the non-default alternative, see `docs/runbook/ml-service-deploy.md`) and read later by the web layer via plain Drizzle queries. There is no live health check to fail; every signal here is a downstream proxy.
  - [x] 2b. Detection, two signals, neither of them a dashboard: (i) `cron-predict-daily.yml`'s own GitHub Actions run history/failure notification — **the primary signal**, since `predict_upcoming.py`'s own crash is NOT sent to Sentry (AC3's gap); (ii) the web layer's non-fatal `captureMessage("ml_prediction_unavailable", level: "warning", tags: { fightId, service: "web" })` (`fight.ts`, Story 4.10) — a lagging secondary signal that only fires on a cache miss for a `scheduled`/non-`completed` fight page lacking a prediction, so it can trail the real failure by hours (`cacheLife("days")`).
  - [x] 2c. User-facing symptom during the outage (nothing to "fix" here — it's already engineered in, NFR-R3): affected fighter/fight/comparison pages show `NoConfidentPick` with "Prediction temporarily unavailable" instead of erroring; a page with an existing-but-stale prediction instead shows a "Prediction last updated {time} ago" freshness kicker. The page never breaks; it degrades.
  - [x] 2d. Immediate actions: there is no in-repo dashboard for the predict job (AC4) — check `cron-predict-daily.yml`'s run history directly on GitHub, and Sentry's `service:ml-service` tagged events (`training/*.py`, `api.py` capture points) for the upstream root cause (e.g. no published model, a Supabase write failure). Once the pipeline is confirmed healthy again and has produced fresh predictions, use `/admin/cache`'s **`predictions`** preset to purge that tag immediately — otherwise affected pages only pick up the new predictions whenever their `cacheLife("days")` window would naturally expire anyway.
  - [x] 2e. Post-incident hygiene: no audit row is written for this signal itself (it's Sentry-only, not an admin action); if recovery included an `/admin/cache` purge, **that** is audited (`admin.cache.purge`) — check it the same way as 1d. A regression test, if any, belongs in `packages/ml-service`'s own suite and depends on the actual root cause found; don't invent one generically.
- [x] Task 3: `docs/runbook/cache-stampede.md` (AC: 1, 2, 6)
  - [x] 3a. State plainly, per AC6, that there is no dedicated Sentry/alert signal for this today — 6.3's own Dev Notes already named this gap in writing ("a real rate limit/staggered purge is 6.6 runbook territory"). This runbook is the full extent of today's mitigation; it is procedural, not automatic.
  - [x] 3b. Detection proxies: a spike in Supabase DB load/connection count, or elevated TTFB/latency in Vercel Analytics/Speed Insights (AR23), especially right after an admin cache action.
  - [x] 3c. Immediate actions: check `/admin/audit` for a recent `admin.cache.purge` entry (`payload_jsonb.tags`/`.paths`) around the time the slowdown started — if one coincides, this is self-inflicted, not a recurring server bug: do **not** purge again; let Next's Data Cache repopulate naturally as traffic hits each page (`revalidateTag(tag, "max")`'s stale-while-revalidate semantics, Story 1.9) rather than compounding the miss storm with another mass purge.
  - [x] 3d. Mitigation guidance for next time: avoid "Purge everything" near peak traffic; prefer the entity-scoped tags (`fighter:<slug>`, `event:<slug>`, `fight:<event-slug>:<matchup-slug>`) over the three broad known tags when only specific pages actually changed; if a mass purge is genuinely required, time it for a low-traffic window.
  - [x] 3e. Post-incident hygiene: the purge itself is already audited (`admin.cache.purge`) regardless of outcome (6.3 — even a refused mass purge without confirmation is NOT audited, a confirmed one always is); if this keeps recurring, the real fix (rate-limiting or a staggered purge) is a new, separate story, not something this runbook can paper over — say so explicitly rather than pretending the doc alone solves it.
- [x] Task 4: `docs/runbook/auth-incident.md` (AC: 1, 2)
  - [x] 4a. Scope this runbook explicitly (Open Question 2): a suspected compromised or incorrectly-granted admin account — the one auth-adjacent incident this codebase already has real tooling for (`admin-access.md`'s revoke/ban model, 6.1). Do not invent a broader "Supabase Auth service outage" runbook; nothing in this codebase observes or alerts on that today, and guessing at a procedure for it would be exactly the kind of fabrication this session's stories have avoided throughout.
  - [x] 4b. Detection: an unexpected `admin.role.granted` entry on `/admin/audit` (filter `action = admin.role.granted`, scan `actorId`/`timestamp` for anything unrecognized — recall `actorId` is `auth.uid()`, NULL when the grant happened via the SQL editor/dashboard/service role, per 6.1), or a suspicious sign-in flagged in Supabase's own Auth dashboard.
  - [x] 4c. Immediate actions: `select public.revoke_admin('<user-uuid>');` (per `admin-access.md`); ban the account in the Supabase Auth dashboard if compromise (not just a mis-grant) is suspected. Note the staleness caveat verbatim from `admin-access.md`: an already-issued access token still claims admin for up to ~1h (pages may still render), but `requireAdminAction()` re-reads the database, so a revoked/banned admin is denied on their very next **action** immediately.
  - [x] 4d. Post-incident hygiene: the revoke itself is automatically audited (`audit_admin_role_change()`'s trigger, can't be skipped or forgotten — it sits on `auth.users`, not in app code); review `/admin/audit` filtered by the compromised account's `actorId` to see what they actually did while they had access (an ingest re-run? a cache purge?) and assess impact; rotate the account's credentials; no code regression test applies here — this is a human-process control, not a parser bug.
- [x] Task 5: Wire the runbooks into what already points at them (AC: 1, 5, 6)
  - [x] 5a. `docs/alerting.md`'s "Runbook link" section: replace "point any 'learn more' link at this doc" with the real mapping — ingest's capture points → `ingest-failure.md`; the web/ml-service ML signals → `ml-outage.md`; explicitly note that cache-stampede and auth-incident have no Sentry alert to link (AC6) — a dashboard edit Calvin still has to make (same posture as 6.4's own alert-rule creation), not something this story's code can verify happened.
  - [x] 5b. `docs/runbook/admin-access.md`'s "Related" list: add all four new files.
  - [x] 5c. `packages/ingest/README.md`/`packages/ml-service/README.md`'s "Failure alerting" sections (6.4): update their `docs/alerting.md` references to also mention the now-real runbook files where relevant.
- [x] Task 6: Verification (AC: 8)
  - [x] 6a. `npx prettier --check docs` (markdown formatting); confirm every internal cross-link (`docs/runbook/*.md`, `docs/admin-*.md`, `docs/alerting.md`) resolves to a real file — grep, don't eyeball.
  - [ ] 6b. **N/A — Open Question 1's recommended answer was taken ("document the gap, don't fix it")**, so there is no code change and no test to add here. If a future story closes the gap, it should add a test here using the `monkeypatch.setattr` pattern Story 6.4 established.

## Dev Notes

### Scope boundaries (do not expand)

- In: four new runbook files, cross-links from `docs/alerting.md` and `admin-access.md`, and — only if Open Question 1 is accepted — one line in `predict_upcoming.py` plus its test.
- Out: any new admin UI surface (no `/admin/ml-service`, no `prediction_runs` table — AC4), any new Sentry capture site beyond Open Question 1's single one-line fix, a rate limiter or staggered-purge mechanism for cache-stampede (explicitly named as a future story's job, not this one's, in both 6.3's Dev Notes and this story's Task 3e), a broader "Supabase Auth outage" runbook (Open Question 2 — out unless Calvin says otherwise), actually performing Task 5a's Sentry-dashboard edit (Calvin's manual step, same posture as every prior "Calvin must configure Sentry/Slack by hand" task this epic has had), and the AC's "reviewed against an actual incident" clause (cannot be done by this story at all — no incident has happened yet).

### What exists today (read these before editing)

- **Ingest**: Sentry capture in `run.py` (1.6/1.8), `/admin/ingest` dashboard + derived status (6.2), manual re-run via GitHub dispatch with a 5-minute cooldown and `INGEST_SOURCES`-only scope (6.3), `service:ingest` Sentry tag (6.4), `/admin/audit` (6.5).
- **ML**: no synchronous web→ml-service call anywhere (4.10's scope note); predictions are written by `cron-predict-daily.yml` (`predict_upcoming.py`) on a schedule, the real relied-on path — the always-on Railway service in `docs/runbook/ml-service-deploy.md` is the explicitly non-default alternative; `fight.ts`'s non-fatal `captureMessage("ml_prediction_unavailable", ...)` is the only web-side signal (4.10); `predict_upcoming.py`'s own top-level exception handler does **not** call `sentry_sdk.capture_exception` — confirmed by reading it directly (AC3) — so a crash there is invisible to Sentry today.
- **Cache**: `/admin/cache`'s three known tags (`fighters`, `events`, `predictions`), entity tags (`fighter:<slug>`, `event:<slug>`, `fight:<event-slug>:<matchup-slug>`), "Purge everything" behind an `AlertDialog` (6.3); `revalidateTag(tag, "max")`'s stale-while-revalidate semantics (1.9); 6.3's Dev Notes already named cache-stampede as a known, accepted, undefended-in-code risk and pointed at this exact story to document it.
- **Auth**: `admin-access.md`'s full grant/revoke/ban/verify model (6.1), the `audit_admin_role_change()` trigger that can't be bypassed (6.1), `/admin/audit`'s filter-by-`actorId`/`action` (6.5).
- **Alerting**: `docs/alerting.md` (6.4) — the Sentry→Slack pipeline, the `service` tag, and its own explicit note that its "Runbook link" section is a placeholder pointing at itself until this story exists.

### The traps

1. **Don't write a runbook that implies more automation exists than actually does.** Every file must say plainly what's automatic (Sentry capture, the audit trigger) versus what's a human reading a dashboard and making a judgment call (re-running a source, revoking a role). Journey 5's own narrative is manual end-to-end except the initial Slack alert — match that reality, don't idealize it.
2. **Don't silently fix `predict_upcoming.py`'s missing Sentry capture as part of "just writing docs."** It's a real, verified gap (AC3), but this story's job is to author documentation — fixing it is Open Question 1, not a default. Document the gap honestly either way.
3. **Don't invent an admin UI surface, a Supabase-outage procedure, or a rate limiter to make a runbook feel more complete.** Every one of AC4/Task 3e/Task 4a's "don't invent X" callouts exists because a prior draft of this same investigation reached for exactly that kind of filler before verifying it against real code — verify against real code, same discipline as every 6.x story before this one, or say "this doesn't exist yet."
4. **Cache-stampede's and auth-incident's runbooks will look "incomplete" next to ingest's and ML's** (no Sentry alert to link, per AC6) — that is the correct, honest state of the codebase today, not a drafting mistake to paper over.

### Previous story intelligence (6.1–6.5)

- 6.3's Dev Notes are the single most direct pointer to this story's own territory: "cache-stampede defenses are 6.6's territory — just don't make it worse."
- 6.4's `docs/alerting.md` explicitly deferred its own "Runbook link" section to this story, in writing, and explicitly said 6.6 could repoint it "without touching code" — true for ingest/ML, not true for cache-stampede/auth-incident (AC6).
- 4.10 is the one prior story this session hasn't touched directly before — its own "Scope Note" (no synchronous web→ml-service call, ever) is the load-bearing fact behind the entire `ml-outage.md` file; read the full story file, not just its epic AC, before writing that runbook.
- 6.1's `admin-access.md` is close enough to an "incident runbook" already for the auth case that `auth-incident.md` should mostly **restructure and cross-reference** it (detection/immediate-action/hygiene framing) rather than re-explain the grant/revoke model from scratch.

### Git intelligence

Branch `dev`. Prior commits this epic: `6b933f1` (6.1–6.3), `922e5fc` (6.4), `aac3b76` (6.5). This story's commit (once requested) should follow `feat(6.6): …` or `docs(6.6): …` (arguably more accurate given the near-zero code footprint) — colocated tests only if Open Question 1 is accepted, prettier, lefthook. No migration needed.

### Testing standards

No existing `docs/*.md` file in this repo has a colocated test — markdown content isn't unit-testable in the way code is; `npx prettier --check docs` is the only automated gate that touches these files today. If Open Question 1 is accepted, its one new line follows Story 6.4's `monkeypatch.setattr("ml_service.predict_upcoming.sentry_sdk.capture_exception", mock)` pattern exactly.

### Build / environment cautions

- No `next build` needed unless Open Question 1 is accepted (and even then, it's a Python-only change — no web route is touched).
- `uv` is still not installed locally (confirmed repeatedly this session); if Open Question 1 is accepted, its test cannot be run locally — rely on CI, and say so plainly, exactly as 6.4 did.
- Never read `.env*`. No new env vars.

### Latest tech notes

- GitHub Actions' own run history (and, if configured, its native failure-email notification) is a legitimate, zero-code "detection surface" in its own right — this repo already relies on it as the primary signal for `cron-ingest-daily.yml` failures (nothing new to build), and `ml-outage.md` is the first runbook to say so explicitly as the *primary* signal rather than an implicit afterthought behind Sentry.
- Sentry's Python SDK captures an uncaught exception automatically via its global integration even without an explicit `capture_exception` call — but `predict_upcoming.py`'s `except Exception` block **catches and swallows** it before the process would otherwise let Sentry's global hook see it, which is exactly why Open Question 1 exists: the gap is the catch block, not a missing SDK integration.

### Open Questions — need Calvin's call before `dev-story`

1. **Fix `predict_upcoming.py`'s missing Sentry capture, or only document the gap?** Recommended: **document the gap, don't fix it** — this story is scoped as documentation (its own title), and a behavior change (even a trivial one-line, clearly-justified one) deserves its own explicit go-ahead rather than riding in on a "just writing docs" story. Alternative: fix it now (`except Exception as exc: sentry_sdk.capture_exception(exc); log.error(...); return 1`, tagged consistent with the existing `service:ml-service` tag) — it's small, directly supports FR4/NFR-O4, and makes `ml-outage.md`'s own Detection section strictly more true the moment it ships; take this path if Calvin would rather close the gap than just footnote it.
2. **Does "auth incident" mean "compromised/mis-granted admin account" (this story's assumption, Task 4a) or something broader (a Supabase Auth service outage affecting all sign-ins)?** Recommended: **the narrower, already-tooled scope** — this codebase has a real, complete revoke/ban/audit model for the former and observes nothing at all for the latter (no Supabase-status-page integration, no sign-in-failure-rate alert); writing a runbook for a scenario with zero existing tooling would be pure invention. Alternative: if Calvin wants the broader scope covered too, that likely needs new monitoring (e.g. a Supabase status-page webhook) before a runbook for it would mean anything — a separate story, not a same-session scope bump here.
3. **Is this repository actually public?** The epic's AC literally says "the relevant runbook URL in the public repo," and `cron-predict-daily.yml`'s own comment ("Standard GitHub-hosted runners are free for public repositories") strongly implies it is, but this was not independently re-verified against GitHub itself while writing this story. Recommended: assume public (use `https://github.com/calvin20cc/demo-brawliq-claude/blob/main/docs/runbook/<file>.md` as the literal URL text Calvin pastes into Sentry's alert configuration, Task 5a) and confirm before that dashboard step; if it turns out to be private, the same relative path still works for anyone with repo access clicking through from Slack while signed into GitHub, so nothing here needs to change either way.
4. **Should `docs/runbook/ml-service-deploy.md` and `model-retraining.md` get cross-links added pointing back at the new `ml-outage.md`?** Recommended: **yes, one line each** — they're the two existing docs an on-call engineer would otherwise have to already know about; a cross-link costs nothing and closes an obvious discoverability gap. Alternative: leave them untouched if Calvin considers that out of this story's stated file list (the epic only names the four `docs/runbook/*.md` files plus the alert-link wiring).

## Dev Agent Record

### Agent Model Used

Claude Sonnet 5 (`claude-sonnet-5`)

### Debug Log References

None.

### Completion Notes List

- **All 4 Open Questions resolved using the recommended answer**, per Calvin's "use recommended":
  (1) documented `predict_upcoming.py`'s missing Sentry capture rather than fixing it — zero code
  change, consistent with this story's own title; (2) `auth-incident.md` scoped to the narrower
  compromised/mis-granted-admin case this codebase already has real tooling for, not a broader
  Supabase-outage scenario nothing here observes; (3) assumed the repo is public and used
  `https://github.com/calvin20cc/demo-brawliq-claude/blob/main/docs/runbook/<file>.md` as the literal
  link text in `docs/alerting.md`, flagged for Calvin to confirm; (4) cross-linked
  `ml-service-deploy.md` and `model-retraining.md` to the new `ml-outage.md`, one line each.
- **Zero code changes.** This story's entire footprint is new/edited Markdown: four new runbook
  files (`docs/runbook/{ingest-failure,ml-outage,cache-stampede,auth-incident}.md`), a rewritten
  "Runbook link" section in `docs/alerting.md`, a "Related" list addition in `admin-access.md`, one
  added sentence each in `packages/ingest/README.md` and `packages/ml-service/README.md`'s existing
  "Failure alerting" sections, and one cross-link sentence each in the two pre-existing ml-service
  runbooks. No `app/`, `packages/ingest/ingest/`, or `packages/ml-service/ml_service/` file changed.
- **One real, verified gap found and documented, not fixed**:
  `packages/ml-service/ml_service/predict_upcoming.py`'s `main()` catches its own top-level
  exception and only `log.error(...)`s it (exit code 1) — it never calls
  `sentry_sdk.capture_exception`. `ml-outage.md`'s Detection section names GitHub Actions' own run
  history as the *primary* signal for exactly this reason, not an afterthought behind Sentry.
- **AC7 (the epic's "reviewed against an actual incident... and updated" clause) is explicitly
  left NOT done** — this cannot be satisfied by any amount of writing; it requires a real incident
  to occur and someone to review these files against it afterward, exactly as Journey 5's own
  narrative describes (she updates the runbook *after* living through the incident).
- **AC5/Task 5a (updating the Sentry alert rule's Slack-visible link to point at the real runbook
  files) is also explicitly NOT done** — this is Calvin's manual Sentry-dashboard edit, the same
  posture as every prior "Calvin must configure Sentry/Slack by hand" task this epic has had (6.3's
  Task 7b, 6.4's Task 3). `docs/alerting.md` documents exactly what to set it to.
- **Verification**: `npx prettier --write` then implicit `--check` (clean) on every touched/new
  Markdown file; every internal cross-link across the four new runbooks plus `docs/alerting.md` was
  grepped and confirmed to resolve to a real file (not eyeballed). No `npm test`/`typecheck`/`lint`/
  `next build` needed — no code changed.

### Code Review (medium, post-implementation)

No findings. Pure-documentation commit, zero code changes. Every factual/technical claim
spot-checked against the actual codebase was accurate: `RUNNING_MAX_MINUTES`/`STALE_AFTER_HOURS`
(`app/lib/ingest/status.ts`), `RERUN_COOLDOWN_MINUTES`/`RERUN_ACTION` (`app/lib/ingest/rerun.ts`),
`predict_upcoming.py`'s swallowed-exception gap (the one real gap this story documents), `KNOWN_TAGS`
(`app/lib/ingest/cachePurge.ts`), the `audit_admin_role_change()` trigger and `revoke_admin(uuid)`
signature, `requireAdminAction()`/`requireAdminStrict()`, and every cross-linked doc path all
resolve correctly. No inverted logic, no broken links, no misstated constants.

AC7 (reviewed against a real incident) and AC5/Task 5a (Calvin's manual Sentry-dashboard edit)
remain explicitly not done, as noted above — neither can be satisfied by code review.

### File List

**New:**
- `docs/runbook/ingest-failure.md`
- `docs/runbook/ml-outage.md`
- `docs/runbook/cache-stampede.md`
- `docs/runbook/auth-incident.md`

**Modified:**
- `docs/alerting.md` (rewrote the "Runbook link" section with the real mapping)
- `docs/runbook/admin-access.md` ("Related" list)
- `docs/runbook/ml-service-deploy.md` (cross-link to `ml-outage.md`)
- `docs/runbook/model-retraining.md` (cross-link to `ml-outage.md`)
- `packages/ingest/README.md` ("Failure alerting" section)
- `packages/ml-service/README.md` ("Failure alerting" section)
