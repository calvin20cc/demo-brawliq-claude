# Story 5.2: Implement Sign-In/Sign-Out Flow and Middleware

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

**Epic:** 5 — User Accounts, Follows & Account Self-Service
**Story Key:** 5-2-implement-sign-in-sign-out-flow-and-middleware

## Story

As a **visitor**,
I want **to sign in via Google with one click and sign out from anywhere**,
so that **I can authenticate without friction** (FR28, FR29).

## Acceptance Criteria

Source: `epics.md` Story 5.2, adjusted for Next.js 16 (see Dev Notes → "Corrections to the epic AC").

1. **Sign-in initiation.** Given Supabase Auth + Google OAuth is configured (Story 5.1, done), when I click "Sign in" in the TopNav, then I'm redirected to Google's consent screen via Supabase (`signInWithOAuth`, PKCE flow), with the callback set to `/auth/callback?next=<originPath>`.
2. **Callback.** Given Google returns me to `/auth/callback?code=…&next=…`, when the Route Handler runs, then it exchanges the code for a session (`exchangeCodeForSession`), the session cookies are set on the response, and I'm redirected to `next` (validated — see AC6) or the default post-sign-in path.
3. **Cookie security (NFR-S3).** Session cookies are `HttpOnly`, `Secure` (in production), and `SameSite=Lax` — see Open Question 1 for why not `Strict`.
4. **Session proxy.** Given a request to any page route, when `proxy.ts` runs, then it refreshes the Supabase session (validating via `getClaims()`/`getUser()`, never trusting `getSession()` alone on the server), writes refreshed cookies to **both** the request and the response, and applies the `headers` argument that `setAll` receives (cache-control) to the response.
5. **Protected routes.** Given an unauthenticated request to a protected path (`/home`, `/account/*`), then `proxy.ts` redirects to `/auth/signin?next=<path>`. No protected pages exist yet (5.5, 5.8, 5.9) — the matcher/guard list must exist and be unit-tested, and must not affect any current public route.
6. **Open-redirect safety.** `next` is accepted only if it is a same-origin relative path (starts with a single `/`, not `//`, no backslashes, no scheme). Anything else falls back to the default post-sign-in path. Unit-tested with hostile inputs.
7. **Sign-out.** Given I'm signed in, when I click "Sign out", then a **Server Action** calls `supabase.auth.signOut()`, the session cookies are cleared, and I'm redirected to `/`.
8. **TopNav auth state (UX-DR36).** The TopNav's right side shows "Sign in" when signed out and an account control with "Sign out" when signed in, and updates immediately after sign-in/out (no stale state after the redirect).
9. **Errors.** A failed/cancelled code exchange (missing `code`, provider `error`, exchange failure) redirects to `/` with a non-blocking error signal (e.g. `?auth_error=1` consumed by a toast) rather than a 500 or a blank page.
10. **Regression.** All existing pages still prerender/stream as before — the auth UI in the root layout must not turn the whole site dynamic (see Dev Notes → "cacheComponents").

## Tasks / Subtasks

- [x] **Task 1 — `proxy.ts` + session-refresh helper (AC: 4, 5)**
  - [x] 1a. Create `app/lib/auth/proxy.ts` exporting `updateSession(request)`: builds a `createServerClient` bound to `request`/`response` cookies, calls `getClaims()` (or `getUser()`), returns `{ response, user }`. Implement `setAll(cookiesToSet, headers)` per the installed `@supabase/ssr@0.12.7` types: set cookies on the request, rebuild `NextResponse.next({ request })`, set cookies **and every entry of `headers`** on the response. (Closes deferred item "setAll ignores headers" from the 5.1 review.)
  - [x] 1b. Create root `proxy.ts` (**not** `middleware.ts`) exporting `proxy(request)` + `config.matcher` excluding `_next/static`, `_next/image`, `favicon.ico`, static assets, and `/api/*` (webhook/ingest/revalidate routes must not pay session-refresh latency or be redirected).
  - [x] 1c. Add the protected-path guard: `PROTECTED_PREFIXES = ["/home", "/account"]` in `app/lib/auth/paths.ts`; unauthenticated → redirect `/auth/signin?next=<encoded path+search>`. (`/admin/*` gating is Story 6.1 — do not add.)
  - [x] 1d. Tests: `app/lib/auth/proxy.test.ts` — refreshed cookies land on request+response, `headers` applied, protected vs public path behavior, unauthenticated redirect target. Mock `@supabase/ssr`.
- [x] **Task 2 — Safe `next` helper (AC: 6)**
  - [x] 2a. `app/lib/auth/paths.ts`: `DEFAULT_POST_SIGNIN_PATH`, `PROTECTED_PREFIXES`, `isProtectedPath()`, `safeNextPath(raw, fallback)`.
  - [x] 2b. Tests with hostile inputs: `//evil.com`, `/\evil.com`, `https://evil.com`, `javascript:alert(1)`, `/%2F%2Fevil.com`, empty/undefined, over-long, valid `/fighter/x?y=1`.
- [x] **Task 3 — Sign-in route (AC: 1, 6)**
  - [x] 3a. `app/auth/signin/route.ts` (GET): `createClient()` (server helper from 5.1) → `signInWithOAuth({ provider: "google", options: { redirectTo: <origin>/auth/callback?next=<safeNext> } })` → redirect to the returned `data.url`. Origin from `NEXT_PUBLIC_SITE_URL` (already in `.env.example`), falling back to the request origin in dev.
  - [x] 3b. On `error`/missing `data.url`, redirect `/?auth_error=1`.
  - [x] 3c. Tests (mock supabase + `next/navigation` redirect): redirectTo shape, `next` sanitized, error path.
- [x] **Task 4 — Callback route (AC: 2, 3, 6, 9)**
  - [x] 4a. `app/auth/callback/route.ts` (GET): read `code` + `next`; if `error`/no `code` → `/?auth_error=1`; else `exchangeCodeForSession(code)`; on failure → `/?auth_error=1`; on success redirect to `safeNextPath(next)`.
  - [x] 4b. Cookie options: pass `cookieOptions: { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/" }` through the server client factory (extend `app/lib/auth/server.ts` — see Task 6). The PKCE `code-verifier` cookie must remain readable at callback (Lax is required for this — see Open Question 1).
  - [x] 4c. Tests: success, missing code, exchange failure, hostile `next`.
  - [x] 4d. Do **not** create the `users` row here — that is Story 5.3 (its AC says "by a Supabase Auth trigger or a Server Action in the callback"; leave a clearly marked extension point only if trivial, otherwise nothing).
- [x] **Task 5 — Sign-out Server Action (AC: 7)**
  - [x] 5a. `app/actions/auth.ts` (`"use server"`): `signOut()` → `createClient()` → `auth.signOut()` → `revalidatePath("/", "layout")` → `redirect("/")`. Create `app/actions/` (does not exist yet; architecture's canonical location).
  - [x] 5b. Tests: calls signOut, revalidates, redirects `/`; signOut error still redirects (fail-safe) and logs.
- [x] **Task 6 — TopNav auth state (AC: 1, 7, 8, 10)**
  - [x] 6a. Create async server component `app/components/nav/AuthControls.tsx` (reads user via the server client `getUser()`), rendering either the Sign-in link or the account menu/"Sign out" `<form action={signOut}>`.
  - [x] 6b. Wire it into `TopNav` as a **slot**: `TopNav` is a `"use client"` component, so `RootLayout` renders `<TopNav authSlot={<Suspense fallback={<SignInLink/>}><AuthControls/></Suspense>} />`. Do not call `cookies()` in a client component or at the top of the layout outside Suspense (see cacheComponents note).
  - [x] 6c. The Sign-in link href must carry the current path: `/auth/signin?next=<usePathname()+search>`; keep the existing `href="/auth/signin"` fallback in the Suspense fallback.
  - [x] 6d. Toast for `?auth_error=1` using the existing `sonner` `<Toaster/>` (small client component reading `useSearchParams` inside Suspense; clear the param after showing).
  - [x] 6e. Update `TopNav.test.tsx` (it currently asserts a static "Sign in" link) + add `AuthControls` tests (signed-out, signed-in, axe a11y). Keep keyboard/focus-ring behavior from Story 1.13.
- [x] **Task 7 — Docs & gate (AC: all)**
  - [x] 7a. Add a short "Auth flow" section to `docs/runbook/google-oauth-setup.md` or a new `docs/auth.md`: flow diagram, cookie flags, where proxy lives, the Supabase **Redirect URLs** requirement that `/auth/callback` is covered (the wildcards from 5.1 already do).
  - [x] 7b. Write the manual browser verification checklist for Calvin (in `docs/auth.md`): sign in → lands on origin page signed in; refresh keeps session; sign out → `/` signed out; hostile `next` ignored; cookie flags visible in DevTools. **Calvin executed it 2026-10-27 — passed.**
  - [x] 7c. `npm test && npm run lint && npm run typecheck && npm run format:check`, plus `npm run build` if the sandbox can reach Supabase (a prior story noted it couldn't — record honestly if skipped).

### Review Findings

- [x] [Review][Decision] **Resolved 2026-10-27: option 1 — `scope: "local"` (becomes a patch, below).** `signOut()` scope — Supabase's default `signOut()` is **global** (revokes the user's sessions on every device) and, if the API call fails, the user is redirected home still signed in with no message. Options: (1) `scope: "local"` — sign out this browser only (conventional expectation; works offline); (2) keep global (stronger security, surprises users); (3) global but fall back to clearing local cookies on failure.
- [x] [Review][Patch] `updateSession`: a `getClaims()` throw (network/JWKS/missing env) 500s every page, public ones included — catch and treat as signed-out (public pages pass, protected pages redirect) [app/lib/auth/proxy.ts:37]
- [x] [Review][Patch] Protected redirect uses 307, which re-POSTs a Server Action to GET-only `/auth/signin` (405) — use 303 for non-GET/HEAD [app/lib/auth/proxy.ts:41]
- [x] [Review][Patch] `setAll` rebuilds `response` on every call, dropping cookies/headers from earlier calls — accumulate into one jar and apply once [app/lib/auth/proxy.ts:22]
- [x] [Review][Patch] `isProtectedPath` misses percent-encoded paths (`/%68ome`) that Next decodes at routing — decode (safely) before matching [app/lib/auth/paths.ts:20]
- [x] [Review][Patch] `safeNextPath` accepts `/auth/*` — `next=/auth/signin` loops OAuth after sign-in; also reject DEL (0x7f) [app/lib/auth/paths.ts:28]
- [x] [Review][Patch] `siteOrigin` trusts `NEXT_PUBLIC_SITE_URL` unvalidated (no scheme / has a path → bad redirects) — parse with `new URL()`, fall back to request origin [app/lib/auth/paths.ts:50]
- [x] [Review][Patch] `/auth/signin` and `/auth/callback` 500 when `createClient`/`signInWithOAuth`/`exchangeCodeForSession` *throw* (AC9) and log nothing on failure — wrap in try/catch → `/?auth_error=1` + `console.error`; add tests [app/auth/signin/route.ts:10, app/auth/callback/route.ts:19]
- [x] [Review][Patch] Redirects from `/auth/signin` and `/auth/callback` carry session/verifier `Set-Cookie` without `Cache-Control: private, no-store` [app/auth/*/route.ts]
- [x] [Review][Patch] `signOut()` should use `signOut({ scope: "local" })` (this browser only — Calvin's call), and failure/throw leaves the session cookies in place — clear `sb-*` cookies as a fail-safe [app/actions/auth.ts:13]
- [x] [Review][Patch] `proxy.ts` matcher is untested (AC5) and excludes only a few static extensions (fonts/css/js/json/webmanifest/txt/xml under `public/` pay a Supabase round-trip) [proxy.ts:11]
- [x] [Review][Patch] `docs/auth.md` lacks the Supabase Redirect URLs note required by Task 7a [docs/auth.md]
- [x] [Review][Patch] `AuthErrorToast` can double-fire in React Strict Mode (dev) — give the toast a stable `id` [app/components/nav/AuthErrorToast.tsx:16]
- [x] [Review][Defer] Sign-in link drops the query string (Task 6c asked for path+search) [app/components/nav/SignInLink.tsx:13] — deferred, needs `useSearchParams` (prerender bailout / Suspense) or a click-time `window.location` read; path-only is a safe degradation
- [x] [Review][Defer] Auth fallback skeleton is a fixed 34×76px (nav shifts at `lg` when the email label streams in) and below `lg` the signed-in state shows no account indicator [app/components/nav/SignInLink.tsx:30, AuthControls.tsx] — deferred, cosmetic; revisit with the 5.6 BottomTabBar / account menu
- [x] [Review][Defer] `server.ts` `setAll` still swallows errors and ignores `headers` when used from Route Handlers/Actions (only `updateSession` honours them) [app/lib/auth/server.ts:15] — deferred, Route Handler cookie writes don't throw; no-store is set manually on the auth routes
- [x] [Review][Defer] A replayed/refreshed `?code=` while already signed in shows a false "couldn't sign you in" toast [app/auth/callback/route.ts:19] — deferred, rare; could check `getClaims()` before failing

## Dev Notes

### Corrections to the epic AC (read first)

1. **`middleware.ts` → `proxy.ts`.** This repo is on **Next.js 16.2.6**. `node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/proxy.md` states the `middleware` convention is deprecated and renamed `proxy` (file `proxy.ts` at the project root, next to `app/`, exporting `proxy` or a default function, optional `config.matcher`). The epic AC and architecture docs (`project-structure-boundaries.md` line 45/301) still say `middleware.ts` — they predate this. Use `proxy.ts`. (This resolves the 5.1 review's deferred "verify middleware naming" item.)
2. **Default post-sign-in path.** Epic AC says `/home`, but `/home` is built in Story 5.5 — until then it 404s. Use a single constant `DEFAULT_POST_SIGNIN_PATH = "/"` in `app/lib/auth/paths.ts` and have Story 5.5 flip it to `/home`. Note this deviation in the Dev Agent Record. (Normal flow always has a `next`, so the default only matters for direct visits to `/auth/signin`.)
3. **"HTTP-only/Secure/SameSite-strict" (NFR-S3).** See Open Question 1 — implement `HttpOnly; Secure; SameSite=Lax` unless Calvin decides otherwise.

### Open questions for Calvin (answer before or during dev-story)

1. **SameSite=Strict vs Lax.** Strict breaks the PKCE round-trip: the `code-verifier` cookie set when sign-in starts is **not sent** when Google → Supabase → `/auth/callback` arrives as a cross-site top-level navigation, so `exchangeCodeForSession` would fail. Strict on the *session* cookie would also make a user arriving from an external link (search result, shared compare URL) look signed-out until their next same-site navigation. **Recommended: `Lax` + `HttpOnly` + `Secure`**, which still blocks cross-site POST/subresource CSRF; Server Actions add Origin checking. Choose: (a) Lax (recommended), (b) Strict session cookie + Lax verifier cookie (complex, worse UX).
2. **HttpOnly means the browser client cannot read the session.** `app/lib/auth/client.ts` (5.1) uses `createBrowserClient`, which reads cookies via `document.cookie`. With `HttpOnly` session cookies, *all* auth state must flow server → client via props/RSC (which this design does). Confirm that no client-side `supabase.auth.*` usage is wanted in Epics 5–6 (follows are Server Actions per 5.4). If it is, `HttpOnly` must be dropped and this deviates from NFR-S3 — raise before building 5.4.
3. **Sign-in as GET route vs Server Action.** The epic specifies a Server Action only for sign-out. This story uses a GET Route Handler (`/auth/signin`) for sign-in because the TopNav already links there and the proxy's unauthenticated redirect needs a plain URL target. Login-CSRF risk is negligible (attacker can only start *your* Google flow). Say so if you prefer a form + Server Action instead.

### Existing code being modified (read before touching)

- **`app/components/nav/TopNav.tsx`** (`"use client"`, Story 1.13): grid `[1fr_auto_1fr]`; right cell holds the mobile search button and a **static** `<Link href="/auth/signin">Sign in</Link>` styled `rounded-md border border-border px-3 py-1.5 text-body-sm …`. This story replaces that link with the `authSlot` prop. **Preserve:** wordmark, desktop search pill, mobile icon, `SearchCommandMenu` portal outside `<header>`, aria labels, `data-testid`s, the `md` breakpoint layout (no layout shift — the Suspense fallback must be the same size as the final control).
- **`app/components/nav/TopNav.test.tsx`**: mocks `next/navigation` (only `useRouter`) and `next/link`. Adding `usePathname`/`useSearchParams` requires extending that mock. It asserts the static Sign-in link today — update, don't delete, that assertion.
- **`app/layout.tsx`**: renders `<TopNav />` inside `ThemeProvider`, with `<Toaster position="bottom-center" theme="dark" />`. This is where the slot gets composed. `next.config.ts` has `cacheComponents: true`.
- **`app/lib/auth/server.ts`** (Story 5.1): `createClient()` using `cookies()` + `getAll/setAll` with try/catch. Extend with the cookie options (Task 4b) without breaking its 5 tests; the signature must stay `async createClient()`.
- **`app/lib/auth/client.ts`**: untouched. Do not use for session reads (Open Question 2).

### cacheComponents / Suspense — the one trap in the layout

`cacheComponents: true` means reading `cookies()` outside a `<Suspense>` boundary in a Server Component fails the build ("blocking route") or forces the whole tree dynamic. `AuthControls` reads cookies, so it **must** sit inside `<Suspense fallback={…}>`, passed into the client `TopNav` as a slot prop. Read `node_modules/next/dist/docs/01-app/` (Cache Components + `cookies` + `Suspense` pages) before writing it, per `AGENTS.md`. Verify with `npm run build` that existing pages (`/[league]/fighter`, event, fight, compare, calibration) keep their prerender/PPR status.

### Supabase SSR specifics (installed: `@supabase/ssr@0.12.7`, `@supabase/supabase-js@2.117.2`)

- `SetAllCookies` is `(cookies, headers) => void`; the second arg carries cache-control headers that **must** be set on the proxy/callback response so a CDN never caches a response carrying refreshed auth cookies. Verified in `node_modules/@supabase/ssr/dist/main/types.d.ts`.
- Prefer `supabase.auth.getClaims()` (present in the installed auth-js) for the proxy's cheap JWT validation; use `getUser()` where a verified user object is needed. Never rely on `getSession()` for authorization on the server.
- Rule of the official pattern: **no code between `createServerClient` and the auth call in the proxy**, and always return the `supabaseResponse` object you built (copy cookies if you create a new response).
- Env: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `NEXT_PUBLIC_SITE_URL` — all already in `.env.example`. No new env vars. `SUPABASE_SECRET_KEY` is not touched. Never reintroduce legacy `ANON_KEY`/`SERVICE_ROLE_KEY` names (see memory/CONTRIBUTING.md).

### Architecture compliance

- Locations: `proxy.ts` (root), `app/auth/callback/route.ts`, `app/auth/signin/route.ts`, `app/actions/auth.ts`, `app/lib/auth/*` (architecture: `project-structure-boundaries.md` lines 100, 300–302).
- Zod at Server Action / Route Handler boundaries (`core-architectural-decisions.md` line 24): validate `code`/`next` query params with Zod (or the `safeNextPath` helper plus a minimal schema).
- CSRF (line 39): Server Actions use Next's Origin checks; Route Handlers rely on SameSite — another reason Lax-not-None is the floor.
- Testing: Vitest + RTL + `vitest-axe`, `vi.hoisted` for mock factories, mock `server-only`/`next/headers` the way `app/lib/auth/server.test.ts` does. Test files colocated.
- Out of scope (do not build): `users`/`follows` tables or RLS (5.3), FollowButton (5.4), `/home` page (5.5), BottomTabBar (5.6), CookieConsent (5.7), account export/delete (5.8/5.9), admin gating (6.1).

### Previous story intelligence (5.1 + its review)

- 5.1 delivered `createClient()` helpers and the Google OAuth setup (confirmed working 2026-10-27). Its review **deferred four items to this story**: `setAll` headers arg (→ AC4), "verify middleware naming" (→ resolved: `proxy.ts`), env validation, and `setAll` swallowing errors. Env validation and the bare-catch are not required here but note `setAll`'s catch is correct only in Server Components; in the proxy and callback, cookie-set failures should **not** be swallowed.
- Runbook gotchas learned live: Supabase's Google provider can hold a wrong Client ID (browser autofill); consent screen "Testing" mode only admits listed test users.
- Pre-commit (lefthook) runs lint + prettier on staged files; a story is "done" only after the code-review workflow.

### Git intelligence

Recent commits: `eea682c` (5.1 review patches), `66ba0b5`, `d908d15` (5.1 scaffolding), `ab6cc13` (4.10/4.11). Convention: one `Implement story X.Y: …` commit per story (+ review-patch commit). Files in `app/lib/auth/` follow the colocated `*.test.ts` pattern.

### Project Structure Notes

New: `proxy.ts`, `app/auth/signin/route.ts`, `app/auth/callback/route.ts`, `app/actions/auth.ts`, `app/lib/auth/{proxy,paths}.ts`, `app/components/nav/AuthControls.tsx`, small auth-error toast client component. Modified: `app/layout.tsx`, `app/components/nav/TopNav.tsx` (+test), `app/lib/auth/server.ts` (+test), docs. `app/actions/` is a new directory by design.

### References

- [Source: _bmad-output/planning-artifacts/epics.md#Story-5.2] AC basis; NFR-S3 (line 131); UX-DR36 (line 307)
- [Source: node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/proxy.md] middleware → proxy rename, matcher, runtime
- [Source: node_modules/@supabase/ssr/dist/main/types.d.ts] `SetAllCookies(cookies, headers)`
- [Source: _bmad-output/planning-artifacts/architecture/core-architectural-decisions.md] lines 24, 39, 46, 63
- [Source: _bmad-output/planning-artifacts/architecture/project-structure-boundaries.md] lines 45, 100, 300–302
- [Source: _bmad-output/implementation-artifacts/5-1-configure-supabase-auth-with-google-oauth-provider.md] review findings + deferred items
- [Source: _bmad-output/implementation-artifacts/deferred-work.md#story-5.1] deferred items now in scope
- [Source: app/components/nav/TopNav.tsx, app/layout.tsx, app/lib/auth/server.ts] existing code being modified
- [Source: docs/runbook/google-oauth-setup.md] Supabase/Google console setup

## Dev Agent Record

### Agent Model Used

Claude Sonnet 5.5 (claude-sonnet-5-5)

### Implementation Plan

- Followed the story's Open-Question defaults agreed with Calvin: `HttpOnly; Secure (prod); SameSite=Lax` cookies, server-only auth state, sign-in as a GET Route Handler.
- Order: paths helper (Task 2) → proxy + `updateSession` (Task 1) → signin/callback routes (Tasks 3–4) → sign-out action (Task 5) → TopNav slot (Task 6) → docs + gate (Task 7).
- `proxy.ts` (Next 16 rename of `middleware.ts`), verified against `node_modules/next/dist/docs`.

### Debug Log References

- Bash heredocs collapse `\` — a backslash test fixture and a regex were silently mangled; fixed by replacing the regex with a `hasBackslashOrControlChar()` char-code helper and editing the fixture via the Edit tool.
- `useSearchParams()` in the root layout logged `BAILOUT_TO_CLIENT_SIDE_RENDERING` during `next build` (noisy, and it de-optimises prerender). Replaced with a `window.location.search` read inside an effect.
- `usePathname()` in a client component in the root layout broke dynamic-route prerender ("Uncached data was accessed outside of <Suspense>", `/[league]/event/[slug]`). Fixed by wrapping `AuthErrorToast` in `<Suspense fallback={null}>`; `SignInLink`/`AuthControls` already sit inside the auth-slot Suspense. Final `next build`: 0 errors, every page still `◐` Partial Prerender, `ƒ Proxy (Middleware)` recognised.

### Completion Notes List

- Tasks 1–7 implemented. 772/772 tests (698 → 772, +74), `lint`, `typecheck`, `prettier --check` clean; `npm run build` succeeds.
- Runtime smoke test against `next start` (curl): `/home` signed-out → 307 `/auth/signin?next=%2Fhome`; `/auth/signin?next=…` → 307 to Supabase `authorize?provider=google&redirect_to=…/auth/callback?next=…` with PKCE verifier cookies carrying `Secure; HttpOnly; SameSite=lax`; `/auth/callback` without a code → 307 `/?auth_error=1`; `/` → 200 and renders "Sign in".
- **Browser verification:** Calvin ran the `docs/auth.md` checklist on 2026-10-27 and confirmed it works end-to-end (Google round-trip, session, sign-out). Found + fixed one issue: `next/link` prefetched `/auth/signin` and failed with an RSC fetch error → `SignInLink` now uses a plain `<a>` (`182f284`). Observed: any Google account can sign in (consent screen is published) — intended for a public app; no allowlist.
- **Deviations from epic AC (documented in story Dev Notes):** `proxy.ts` not `middleware.ts`; `DEFAULT_POST_SIGNIN_PATH = "/"` until `/home` exists (5.5); `SameSite=Lax` not Strict.
- Closes 5.1's deferred items: `setAll` `headers` arg (applied in `updateSession`), middleware naming (`proxy.ts`). Still deferred: env-var validation, swallow-all catch in `server.ts`'s `setAll` (fine for Server Components; the proxy's own `setAll` does not swallow).
- Left for later: `/home` and `/account/*` pages don't exist, so the protected-route guard is only exercised by tests/curl (`/home` redirects signed-out users to sign-in; signed-in users would get a 404 until 5.5).
- `Secure` cookies are issued whenever `NODE_ENV=production` (including `next start` on `http://localhost`); Chrome/Firefox accept this on localhost, Safari may not — use `next dev` for local sign-in testing.

### File List

- `proxy.ts` (new)
- `app/lib/auth/proxy.ts`, `proxy.test.ts` (new)
- `app/lib/auth/paths.ts`, `paths.test.ts` (new)
- `app/lib/auth/cookieOptions.ts` (new)
- `app/lib/auth/server.ts`, `server.test.ts` (modified — cookie options + test)
- `app/auth/signin/route.ts`, `route.test.ts` (new)
- `app/auth/callback/route.ts`, `route.test.ts` (new)
- `app/actions/auth.ts`, `auth.test.ts` (new)
- `app/components/nav/AuthControls.tsx`, `AuthControls.test.tsx` (new)
- `app/components/nav/SignInLink.tsx`, `SignInLink.test.tsx` (new)
- `app/components/nav/AuthErrorToast.tsx`, `AuthErrorToast.test.tsx` (new)
- `app/components/nav/TopNav.tsx`, `TopNav.test.tsx` (modified — `authSlot` prop)
- `app/layout.tsx` (modified — auth slot + error toast in Suspense)
- `docs/auth.md` (new)
- `_bmad-output/implementation-artifacts/5-2-implement-sign-in-sign-out-flow-and-middleware.md`, `sprint-status.yaml` (status tracking)

## Change Log

| Date | Change |
| ---- | ------ |
| 2026-10-27 | Story created (ready-for-dev) |
| 2026-10-27 | Code review (3-layer): 1 decision (signOut scope → local), 12 patches applied, 4 deferred, ~20 dismissed. 820 tests, lint/typecheck clean. Status → done. |
| 2026-10-27 | Calvin's browser verification passed; Sign in link switched to plain `<a>` (182f284). |
| 2026-10-27 | Implemented sign-in/out flow, session proxy, TopNav auth state; 772 tests, build + curl smoke test green. Status → review. Browser end-to-end verification pending (Calvin). |
