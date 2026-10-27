# Story 5.1: Configure Supabase Auth with Google OAuth Provider

**Status:** done
**Epic:** 5 — User Accounts, Follows & Account Self-Service
**Story Key:** 5-1-configure-supabase-auth-with-google-oauth-provider

---

## User Story

As a **developer**,
I want **Supabase Auth wired up with Google as a configured OAuth provider**,
So that **visitors can create accounts and sign in via Google in subsequent stories**.

---

## Scope Note — read before starting

**This story is fundamentally an external-service configuration task, not a code task.** Its actual acceptance criteria (AC1-AC3 below, taken directly from `epics.md`) describe configuring a Google Cloud Console OAuth app and the Supabase Auth Dashboard's Google provider — neither of which is reachable from this repo or from an AI coding agent's tools. There is no `supabase/config.toml` in this repo (confirmed by search — Auth is Dashboard-managed, not config-as-code), so this cannot be done via a migration or checked-in config file either.

**Per Calvin's decision (2026-09-30):** this story is split into two parts:
1. **Code scaffolding (AC4, this story's own addition — fully dev-agent-executable):** Supabase SSR client helpers in `app/lib/auth/` that Story 5.2 (sign-in/sign-out flow) will consume. This is groundwork the epics-level AC doesn't literally require, but is the concrete "so that... in subsequent stories" payoff — and was explicitly the scope the user chose ("code scaffolding + runbook") over "manual only."
2. **A written runbook (`docs/runbook/google-oauth-setup.md`) for Calvin to execute manually** — this story's Task 2 is **not completable by the dev agent**. When the dev agent reaches it, it must stop, hand Calvin the runbook, and wait for confirmation rather than guessing or marking it done. Do not mark AC1-AC3 satisfied without Calvin explicitly confirming each manual step — there is no way to verify a Google Cloud Console project or a Supabase Dashboard toggle from inside this repo.

**No existing auth code exists anywhere in this repo** (confirmed by exhaustive search: no `app/lib/auth/`, no `middleware.ts`, no `@supabase/ssr`/`@supabase/supabase-js` import anywhere). This story is a true greenfield start for Epic 5.

**New dependency required:** `@supabase/ssr` (its `@supabase/supabase-js` peer will be installed alongside it). Per this project's `dev-story` workflow rules, adding a new dependency requires an explicit HALT for user approval before running `npm install` — do not skip that gate just because this story names the package.

---

## Acceptance Criteria

**AC1 — Google OAuth app configured (manual, Calvin-executed)**
Given a Google Cloud Console project
When Calvin creates an OAuth 2.0 Client ID (Web application type) with the OAuth consent screen configured, following `docs/runbook/google-oauth-setup.md`
Then a Google Client ID and Client Secret exist, ready to paste into Supabase's Dashboard

**AC2 — Supabase Auth Google provider configured (manual, Calvin-executed)**
Given the Google Client ID/Secret from AC1
When Calvin enables the Google provider in Supabase Dashboard → Authentication → Providers and pastes the credentials, and sets Supabase's Site URL / Additional Redirect URLs to cover both `http://localhost:3000` (dev) and `https://brawliq.com` (prod)
Then visiting `<supabase-project-url>/auth/v1/authorize?provider=google` redirects to Google's OAuth consent screen
And sessions issued by Supabase Auth return as JWTs with Supabase's standard claims (`sub`, `email`, `role`, etc.)
And no service-role/secret key is ever exposed client-side — `SUPABASE_SECRET_KEY` is not touched by this story at all; Google's Client Secret lives only in the Supabase Dashboard, never in this repo's env vars or code

**AC3 — Manual verification, not automated**
Given AC1 and AC2 are complete
Then Calvin confirms (outside this repo — a browser test against the Supabase project) that the redirect works before this story can be marked `done`
And the dev agent does **not** mark AC1/AC2/AC3 as satisfied on its own — it presents the runbook and waits for Calvin's explicit confirmation

**AC4 — Supabase SSR client helpers scaffolded (code, dev-agent-executable)**
Given `@supabase/ssr` is approved and installed
When `app/lib/auth/server.ts` and `app/lib/auth/client.ts` are created
Then `app/lib/auth/server.ts` exports an async `createClient()` returning a `createServerClient` instance wired to Next.js `cookies()` (the standard `@supabase/ssr` App Router cookie-adapter pattern: `getAll()`/`setAll()`, with `setAll` wrapped in try/catch since Server Components can't set cookies)
And `app/lib/auth/client.ts` exports a `createClient()` returning a `createBrowserClient` instance, for `"use client"` components
And both read `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` — both already exist in `.env.example` since Story 1.3; **no new env vars are needed for the code side of this story**
And `app/lib/auth/server.ts` begins with `import "server-only"` (it touches cookies in a server context; `client.ts` does not, since it's meant for `"use client"` components)
And unit tests cover the cookie-adapter glue (the one piece of actual logic this story writes) by mocking `@supabase/ssr` and `next/headers`

---

## Tasks / Subtasks

- [x] **Task 1 (AC4):** Add `@supabase/ssr` and scaffold the client helpers
  - [x] 1a. **HALTed for dependency approval** — confirmed with Calvin before installing. Approved; ran `npm install @supabase/ssr` then explicitly also `npm install @supabase/supabase-js` (its peer dependency, so it's declared directly in `package.json` rather than relying on npm's implicit peer auto-install).
  - [x] 1b. Create `app/lib/auth/server.ts`:
    ```ts
    import "server-only";
    import { createServerClient } from "@supabase/ssr";
    import { cookies } from "next/headers";

    export async function createClient() {
      const cookieStore = await cookies();
      return createServerClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
        {
          cookies: {
            getAll() {
              return cookieStore.getAll();
            },
            setAll(cookiesToSet) {
              try {
                cookiesToSet.forEach(({ name, value, options }) =>
                  cookieStore.set(name, value, options)
                );
              } catch {
                // Called from a Server Component — middleware (Story 5.2) refreshes
                // the session instead. Safe to ignore here.
              }
            },
          },
        }
      );
    }
    ```
  - [x] 1c. Create `app/lib/auth/client.ts`:
    ```ts
    import { createBrowserClient } from "@supabase/ssr";

    export function createClient() {
      return createBrowserClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!
      );
    }
    ```
  - [x] 1d. Tests (`app/lib/auth/server.test.ts`, `app/lib/auth/client.test.ts`): mock `@supabase/ssr`'s `createServerClient`/`createBrowserClient` and (for the server test) `next/headers`'s `cookies()`. 7 tests total, covering all four assertions specified plus the returned client value. All pass.
  - [x] 1e. `npm run typecheck && npm run lint` — clean.

- [x] **Task 2 (AC1, AC2, AC3):** Write the manual runbook — **do not attempt to perform these steps yourself; you cannot reach Google Cloud Console or the Supabase Dashboard**
  - [x] 2a. Created `docs/runbook/google-oauth-setup.md` — numbered checklist covering Google Cloud Console OAuth consent screen + Client ID creation, the exact authorized redirect URI, Supabase Dashboard provider config, URL Configuration, and a manual verification step.
  - [x] 2b. Presented the runbook to Calvin. **Calvin confirmed 2026-10-27** that he completed it and that `<project-ref>.supabase.co/auth/v1/authorize?provider=google` redirects to Google (AC1/AC2/AC3 satisfied by his manual verification). Note: a stray Client ID value (`demo-brawliq-claude`, browser autofill) was found in the Supabase Google provider and replaced with the real Google Client ID before the redirect worked.

- [x] **Task 3:** Once Calvin confirms Task 2 is complete, finalize the story: run the full regression suite (`npm test && npm run lint && npm run typecheck && npm run format:check`), update the Dev Agent Record noting Calvin's manual confirmation (with date), and only then move Status to `review`.

### Review Findings

- [x] [Review][Decision] **Resolved 2026-10-27: keep wildcards (dismissed, Calvin's call).** Redirect URL wildcards vs explicit `/auth/callback` — runbook step 2 allows `http://localhost:3000/**` and `https://brawliq.com/**`; Supabase recommends the narrowest paths (open-redirect surface), but Story 5.2's exact callback path isn't built yet. Options: keep wildcards (current), or switch to explicit `/auth/callback` entries now (needs re-editing if 5.2 picks another path).
- [x] [Review][Patch] Runbook omits adding test users — External consent screens start in Testing mode and block every Google account not listed under Audience → Test users [docs/runbook/google-oauth-setup.md:26]
- [x] [Review][Patch] Runbook has no note on preview-deploy URLs (e.g. Vercel previews) in Additional Redirect URLs [docs/runbook/google-oauth-setup.md:56]
- [x] [Review][Patch] Runbook "Report back" section is stale now that the story is confirmed (reads as still waiting) [docs/runbook/google-oauth-setup.md:86]
- [x] [Review][Defer] No validation of `NEXT_PUBLIC_SUPABASE_*` env vars (non-null assertions) [app/lib/auth/server.ts:7, app/lib/auth/client.ts:5] — deferred, matches spec's reference code and the official @supabase/ssr pattern
- [x] [Review][Defer] `setAll` bare catch swallows all errors and `forEach` aborts on a mid-list throw [app/lib/auth/server.ts:15] — deferred, spec-mandated try/catch; revisit with real middleware in 5.2
- [x] [Review][Defer] `setAll` ignores its second `headers` argument (cache-control headers must be set on the response alongside refreshed cookies; verified in installed @supabase/ssr types) [app/lib/auth/server.ts:13] — deferred to 5.2's middleware/callback, where a response object exists
- [x] [Review][Defer] Verify the "middleware" naming against this repo's Next.js version docs before 5.2 [app/lib/auth/server.ts:20] — deferred, 5.2's scope (AGENTS.md warns of breaking changes)

---

## Dev Notes

### Current State of Files Being Modified/Created

**Nothing pre-exists to modify** — this story is 100% new files. Confirmed by exhaustive search: no `app/lib/auth/`, no `middleware.ts` anywhere in the repo, no `@supabase/ssr`/`@supabase/supabase-js` import anywhere, no `supabase/config.toml`.

**`app/lib/db/client.ts`** (existing, 17 lines, untouched by this story) — the Drizzle/`postgres-js` client over `DATABASE_URL`. This story's Supabase Auth client is a **separate, parallel path** — per `core-architectural-decisions.md`'s "Web ↔ DB" row: "Next.js Server Components read directly via Supabase JS client + Drizzle" — both coexist. Do not route auth through Drizzle, and do not route fighter/fight/event data through the new Supabase Auth client.

**`.env.example`** — already has `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (added in Story 1.3, documented then but unconsumed until now — see that story's Dev Notes: *"The Supabase Auth browser client... is an Epic 5 concern — do not build them here... does not consume `SUPABASE_URL`/`ANON_KEY` in code yet"*). This story is that story's forward pointer, finally consumed. **No `.env.example` edit needed** — reuse the existing names verbatim. **Do not reintroduce legacy `SUPABASE_ANON_KEY`/`SUPABASE_SERVICE_ROLE_KEY` names** — those predate this project's 2026-06-04 key-naming decision and appear only in the original, now-stale `epics.md` prose; `CONTRIBUTING.md`'s "Environment & Secrets" section is the authoritative current naming.

**`CONTRIBUTING.md` lines 38-45** — authoritative env var reference: `NEXT_PUBLIC_SUPABASE_URL`/`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (client-safe), `SUPABASE_SECRET_KEY`/`DATABASE_URL` (server-only, require `import "server-only"`). This story's `server.ts` needs `import "server-only"` per that rule (it's the first Epic-5 file to need it) — `client.ts` must **not** have it (it's consumed by `"use client"` components, which can't import `server-only` modules).

### Key Implementation Decisions

**Decision 1 — Split manual vs. code scope, per Calvin's explicit choice.** See Scope Note. The epics-level AC (AC1-AC3) is unverifiable by any tool available to a coding agent — there is no API call, file, or test that can confirm "a Google Cloud Console OAuth app exists" or "the Supabase Dashboard's Google toggle is on." Treating those as agent-completable would be exactly the "lying about completion" failure mode this project's workflows are designed to prevent. AC4 (code scaffolding) is this story's own addition, chosen by Calvin over a manual-only or skip-Epic-5 alternative.

**Decision 2 — File names/exports mirror Supabase's own official `@supabase/ssr` Next.js App Router pattern exactly** (`createClient()` in both `server.ts` and `client.ts`, differentiated by import path, not by name) — this is the documented, current (non-deprecated) pattern for this library as of this story's writing. `AGENTS.md`'s "read the docs, this isn't the Next.js you know" warning is about Next.js's own APIs (cache/caching primitives, etc.); `cookies()` being `async` (used here via `await cookies()`) is the one Next.js 15+ breaking change relevant to this pattern, and it's already accounted for.

**Decision 3 — No middleware.ts in this story.** Session-refresh middleware is explicitly Story 5.2's deliverable ("Next.js `middleware.ts` checks the session on protected routes and refreshes the JWT before expiry"). Do not add one here even though it's a natural-feeling next step — stay inside this story's AC.

**Decision 4 — Google Client ID/Secret are Supabase Dashboard secrets, not this repo's env vars.** The epics AC's phrase "configure Supabase Auth with the Google client ID + secret as env vars" is interpreted as: those values are entered as configuration *in Supabase's own system* (which happens to store them like env vars on its side), not added to this repo's `.env.example`/`.env.local`/Vercel env. No `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET` env var is added anywhere in this repo. If a future story needs the Next.js app itself to know about Google OAuth (unlikely — Supabase Auth handles the whole handshake server-side), that would be a new, separately-justified decision.

### Runbook Content Required (Task 2a)

`docs/runbook/google-oauth-setup.md` must be a numbered, copy-pasteable checklist (mirror the tone/format of the existing `docs/runbook/model-retraining.md` precedent) covering at minimum:
1. Google Cloud Console: create/select a project → APIs & Services → OAuth consent screen (External, app name "BrawlIQ", support email) → Credentials → Create OAuth Client ID (Web application).
2. Authorized redirect URI to register in Google Cloud Console: `https://<project-ref>.supabase.co/auth/v1/callback` (get `<project-ref>` from the Supabase project's Dashboard URL or Settings → API).
3. Copy the generated Client ID and Client Secret.
4. Supabase Dashboard → Authentication → Providers → Google: toggle on, paste Client ID + Client Secret, Save.
5. Supabase Dashboard → Authentication → URL Configuration: Site URL and Additional Redirect URLs covering both `http://localhost:3000` and `https://brawliq.com` (per AC2).
6. Manual verification: visit `https://<project-ref>.supabase.co/auth/v1/authorize?provider=google` in a browser and confirm a redirect to Google's consent screen.
7. A line instructing Calvin to report back once done, so the story can proceed to Task 3.

### Scope Guardrails — OUT OF SCOPE for 5.1

- `middleware.ts`, the `/auth/callback` Route Handler, any "Sign in with Google" UI, TopNav auth-state — all Story 5.2.
- `users`/`follows` tables, RLS policies — Story 5.3.
- Any `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET` env var in this repo (Decision 4).
- Actually performing the Google Cloud Console / Supabase Dashboard steps (Task 2) — Calvin only.

---

## References

- [Source: _bmad-output/planning-artifacts/epics.md#Story-5.1] Story AC (AC1-AC3's basis)
- [Source: _bmad-output/planning-artifacts/epics.md#Story-5.2] Next consumer — confirms this story's client helpers are what 5.2 builds `middleware.ts`/the callback handler on top of
- [Source: _bmad-output/planning-artifacts/architecture/core-architectural-decisions.md] "Authentication & Security" table (Auth provider, Session storage, Secrets management rows); "Web ↔ DB" row (Supabase JS client + Drizzle coexist)
- [Source: CONTRIBUTING.md#Environment-Secrets] Authoritative current env var names and `server-only` rule
- [Source: _bmad-output/implementation-artifacts/1-3-set-up-supabase-project-and-database-connection.md] Where `NEXT_PUBLIC_SUPABASE_URL`/`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` were first documented, with an explicit forward-pointer to Epic 5
- [Source: app/lib/db/client.ts] Existing Drizzle/postgres client — parallel path, not to be touched
- [Source: docs/runbook/model-retraining.md] Precedent for this project's runbook format/tone
- [Memory: supabase-new-api-keys] Confirms the new-key-naming decision and explicitly flags it as relevant when authoring Epic 5 stories

---

## Dev Agent Record

### Agent Model Used

Claude Sonnet 5 (claude-sonnet-5)

### Debug Log References

- Test typing: `mockCreateServerClient.mock.calls[0]![2]` needed an explicit cast/helper (`getCookieAdapterOptions()`) since the mock's inferred call-tuple type was `[]` (zero-length) — `vi.fn(() => ({...}))` has no declared parameter types, so TS couldn't infer the third argument's shape without help.
- `vi.mock` factory variables needed `vi.hoisted(...)` in both new test files (same requirement as every other query test in this codebase) — caught immediately by a clear Vitest hoisting error, no real debugging needed.

### Completion Notes List

- Task 1 complete: `@supabase/ssr` + `@supabase/supabase-js` installed (approved by Calvin); `app/lib/auth/server.ts` + `client.ts` scaffolded per the official `@supabase/ssr` Next.js App Router pattern; 7 new tests covering the cookie-adapter glue (the only real logic this story writes); 698/698 tests pass (691 + 7 new); lint/typecheck clean.
- Task 2 complete for its code-adjacent part (the runbook itself is written) but **halted as designed** at 2b: this story's AC1-AC3 require Calvin to manually configure a Google Cloud Console OAuth app and the Supabase Dashboard's Google provider — steps no AI agent can perform or verify from inside this repo. Presented `docs/runbook/google-oauth-setup.md` and stopped, per the story's own explicit instruction not to guess or self-certify these steps.
- Task 2b/AC1-AC3 confirmed manually by Calvin on 2026-10-27 (redirect to Google works).
- Task 3 complete: 698/698 tests, lint, typecheck clean; `format:check` warns only on untracked `.venv`/`.pytest_cache` tooling folders (pre-existing, not story files). Status moved to `review`.

### File List

- `package.json` / `package-lock.json` (modified — added `@supabase/ssr`, `@supabase/supabase-js`)
- `app/lib/auth/server.ts` (new)
- `app/lib/auth/server.test.ts` (new)
- `app/lib/auth/client.ts` (new)
- `app/lib/auth/client.test.ts` (new)
- `docs/runbook/google-oauth-setup.md` (new)

---

## Change Log

| Date | Change |
|------|--------|
| 2026-09-30 | Story created — scoped to code-scaffolding + manual runbook per Calvin's explicit choice (AC1-AC3 require Google Cloud Console / Supabase Dashboard access this agent cannot perform) |
| 2026-09-30 | Task 1 complete (client helpers + tests, `@supabase/ssr`/`@supabase/supabase-js` installed with approval); Task 2's runbook written. Halted at 2b awaiting Calvin's manual confirmation — status stays `in-progress`. |
| 2026-10-27 | Calvin confirmed manual OAuth setup (Google redirect works). Regression suite green. Status → review. |
| 2026-10-27 | Code review: 3-layer; 1 decision (keep wildcards), 3 runbook patches applied, 4 deferred, 15 dismissed. Status → done. |
