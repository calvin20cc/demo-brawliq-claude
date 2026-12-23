# Auth Flow (Supabase Auth + Google)

Setup of the Google/Supabase consoles is in [runbook/google-oauth-setup.md](runbook/google-oauth-setup.md).
This page describes how the app uses it (Story 5.2).

## Flow

```
TopNav "Sign in"  ──►  GET /auth/signin?next=<path>
                         signInWithOAuth(google, redirectTo=/auth/callback?next=<path>)
                         sets PKCE code-verifier cookie, 307 → Supabase → Google
Google consent    ──►  Supabase  ──►  GET /auth/callback?code=…&next=<path>
                         exchangeCodeForSession(code) → session cookies set
                         307 → safeNextPath(next)   (failure → /?auth_error=1 → toast)
Every page request ──►  proxy.ts → updateSession(): getClaims() refreshes an expiring session,
                         writes refreshed cookies + cache headers; protected paths redirect
                         signed-out users to /auth/signin?next=<path>
TopNav "Sign out"  ──►  Server Action signOut() → auth.signOut(), revalidatePath("/", "layout"), redirect("/")
```

## Where things live

| Concern                                                               | File                                                                          |
| --------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Proxy entry + matcher                                                 | `proxy.ts` (Next 16's renamed `middleware`)                                   |
| Session refresh + protected redirect                                  | `app/lib/auth/proxy.ts`                                                       |
| Path rules (`safeNextPath`, protected prefixes, default landing path) | `app/lib/auth/paths.ts`                                                       |
| Cookie flags                                                          | `app/lib/auth/cookieOptions.ts`                                               |
| Server Supabase client (RSC/routes)                                   | `app/lib/auth/server.ts`                                                      |
| Sign-in / callback routes                                             | `app/auth/signin/route.ts`, `app/auth/callback/route.ts`                      |
| Sign-out Server Action                                                | `app/actions/auth.ts`                                                         |
| TopNav auth UI (Suspense slot)                                        | `app/components/nav/AuthControls.tsx`, `SignInLink.tsx`, `AuthErrorToast.tsx` |

## Decisions worth knowing

- **Cookies are `HttpOnly; Secure (prod); SameSite=Lax`**, not Strict: a Strict PKCE verifier cookie is not sent on
  the cross-site return from Google, and a Strict session cookie looks signed-out to anyone arriving from an
  external link. Lax still blocks cross-site POSTs/subresources.
- **`HttpOnly` means the browser Supabase client (`app/lib/auth/client.ts`) cannot read the session.** All auth
  state flows server → client (RSC / props / Server Actions). Do not add client-side `supabase.auth.*` session reads.
- **`next` is attacker-controlled** (it round-trips through OAuth). Always pass it through `safeNextPath()`.
- **Protected routes** are listed in `PROTECTED_PREFIXES` (`/home`, `/account`). `/admin/*` gating is Story 6.1.
- **Default post-sign-in path** is `/home` (`DEFAULT_POST_SIGNIN_PATH`, flipped in Story 5.5) — used when no valid
  `next` was given. A sign-in started from a page still returns to that page via `next`.
- **`cacheComponents`:** anything reading cookies or `usePathname()` in the root layout must sit inside `<Suspense>`,
  otherwise every page loses its prerender. Verify with `npm run build` (pages should stay `◐`).

## User data & row-level security (Story 5.3)

- `public.users` (`id` = `auth.users.id`, `email`, `display_name`) is filled by the `on_auth_user_created`
  trigger the first time someone signs in; `public.follows` holds their follows
  (`target_type` = fighter | fight | event, polymorphic `target_id`, unique per user + target).
- RLS limits both tables to the owning user (`(select auth.uid()) = id` / `= user_id`). `anon` has no policy, so
  RLS denies it every row (it still holds the table GRANTs — the protection is RLS, not missing privileges); the
  service role bypasses RLS.
- **The plain `db` Drizzle client connects as `postgres` and bypasses RLS.** For user-domain tables always go
  through `withUserContext(userId, (tx) => …)` (`app/lib/db/with-user-context.ts`), with the id from
  `getCurrentUserId()` (`app/lib/auth/user.ts`, verified JWT `sub`). It runs the callback in a transaction as the
  `authenticated` role with that user's claims, so the policies apply. Still scope queries by the same user id —
  RLS is the backstop, not the only check.
- **Inside the callback use only `tx`.** Using the module-level `db`, issuing `RESET ROLE`, or nesting another
  `withUserContext` escapes the role switch — RLS is a backstop for trusted code, not a sandbox.
- `withUserContext` also upserts the caller's `public.users` row (from `auth.users`, as `postgres`, before the role
  switch). The `on_auth_user_created` trigger swallows its own failures so it can never block sign-up; this
  self-heals the row so a missed trigger doesn't break every later `follows` insert on its FK.
- `follows.target_id` has no foreign key; a deleted fighter/fight/event leaves an orphan row, so readers must
  INNER JOIN to the target table.

## Follows (Story 5.4)

- `FollowButton` (`app/components/atomic`) is on the fighter, fight and event page headers. Signed-in users toggle
  optimistically; an inline **Undo** shows for 5s; failures revert the star and show an error toast. Signed-out
  visitors get a link to `/auth/signin?next=<page>` and land back on the same page.
- Server Actions `followTarget` / `unfollowTarget` (`app/actions/follows.ts`) take `{ targetType, targetId }`, validate
  it with zod, take the user **only** from `getCurrentUserId()`, and run inside `withUserContext` (only `tx`). They return
  `{ ok: true } | { ok: false, error }` (`unauthenticated | invalid | not-found | limit | failed`) and never throw.
  Follow is idempotent; the target must exist (`target_id` has no FK); the cap is `MAX_FOLLOWS_PER_USER` (500).
- **Never put follow state in a `"use cache"` query.** The per-user state comes from `FollowButtonSlot` (async server
  component, reads cookies) rendered inside `<Suspense>` with `FollowButtonFallback`, like `AuthControls`.
- A successful write calls `revalidatePath("/home")` (Story 5.5); the entity pages are not revalidated (their cached
  data has no follow state).
- `followTarget` may return `{ ok: true, firstFollow: true }` (a real insert by a user who currently has no follows; an unfollow-everything → re-follow can repeat it); it only
  feeds the funnel's `first_follow` event. The auth callback likewise appends `?account_created=1` after a sign-in that
  created the account. See `docs/analytics.md`.

### Follow manual checklist

1. Signed out, open a fighter page, tap the star → Google sign-in → you return to the same fighter page.
2. Refresh → the star is filled. Tap it → unfollows; **Undo** appears for ~5s and re-follows.
3. Repeat on a fight page and an event page.
4. Open the same page in two tabs and follow in both → no error (idempotent).
5. Sign in as a second user → the first user's stars are not filled, and following doesn't affect them.
6. Offline (DevTools) → tap the star → it reverts and an error toast appears.

## Home (Story 5.5)

- `/home` (`app/home/page.tsx`) is the signed-in landing view: **upcoming bouts** for fighters you follow (or followed
  fights), **recent results**, then **this week's events** (plus followed events). Zero follows → warm empty state
  with a "Browse fighters" CTA. `HomeViewTemplate` is presentational; the three async sections live in
  `app/home/sections.tsx`, each in its own `<Suspense>` and each failing in isolation.
- Signed-out visitors: the proxy redirects `/home` to `/auth/signin?next=/home` (not to `/`, unlike the epic text — it
  lands them back on `/home` after Google sign-in); `HomeContent` also redirects as a safety net.
- **No `"use cache"` in `app/lib/db/queries/home.ts`** — every result depends on the caller. Follows are read through
  `withUserContext(..., { ensureUser: false })`; the public fight/fighter/event/prediction reads use `db` after that
  callback has returned. Orphan follows (deleted targets) are ignored by the joins.
- The follow/unfollow actions call `revalidatePath("/home")` on success so the client Router Cache doesn't serve a
  stale home. `/home` is `noindex`, disallowed in `robots.txt`, and not in the sitemap.

### Home manual checklist

1. Signed out, open `/home` → you are sent to Google sign-in and, after consenting, land on `/home`.
2. With no follows → the empty state ("You're not following anyone yet…") and a working **Browse fighters** link.
3. Follow a fighter who has an upcoming bout → `/home` shows that bout under "Upcoming for your fighters".
4. Unfollow them → go back to `/home` without a hard refresh → the bout is gone.
5. Follow a fighter with a past fight → it appears under "Recent results".
6. Follow an upcoming event → it appears under "This week" even if it is more than 7 days away.
7. Signing in from the nav (no `next`) lands on `/home`.

## Navigation (Story 5.6)

Four primary destinations, defined once in `app/lib/nav/primaryNav.ts`: **Home** `/home`,
**Explore** `/ufc/fighter`, **Follows** `/follows`, **Account** `/account`.

- **Mobile (below `lg`):** `BottomTabBar` is fixed to the bottom of every page (icon + label, gold
  line above the active icon, `aria-current="page"`). **Desktop (`lg` and up):** `SecondaryNav` is a
  row under the TopNav with the same four links. The two swap at `lg` so no width is left without
  navigation (the epic's "below `md`" would have left 768–1023px with none).
- **Active tab** (`getActiveNavKey`): `/home` → Home, `/follows` → Follows, `/account` and
  `/account/*` → Account, and Explore on the public browse pages (`/`, `/{league}/fighter|event|fight|calibration`,
  `/compare/…`, `/search`). **Anything else (`/auth/*`, 404s, error pages) has no active tab**, so screen
  readers never get a false "current page". Matching is exact-or-`prefix/` on the path normalised by
  `normalizePathname` (shared with the proxy), so `/homepage` is not Home.
- **Shown to everyone.** Both bars read no cookies (the layout stays static). A signed-out tap on
  Home/Follows/Account goes through the proxy redirect to `/auth/signin?next=…` and returns to the tab.
- **`usePathname` under `cacheComponents`** needs a `Suspense` boundary on dynamic routes, so each bar
  is wrapped in `<Suspense>` in `app/layout.tsx` with a same-shaped fallback (no layout shift).
- **Layout:** the bar height is one CSS variable, `--bottom-tab-bar-h` in `app/globals.css`. It drives the bar,
  the page wrapper's bottom padding (plus the safe-area inset) below `lg`, the sonner `Toaster` offset and
  `scroll-padding-bottom` (focused elements never land under the bar). From `lg` the bar is hidden and
  `globals.css` restores sonner's default offsets. `app/layout.tsx` exports `viewportFit: "cover"` so
  `env(safe-area-inset-bottom)` is real on notched iPhones.
- **`/follows`** lists everything you follow, grouped by type, each row with the existing
  `FollowButton`. Zero follows (or only orphans) shows the same empty state as `/home`; follows whose
  target no longer exists are counted in a one-line notice, not listed. **`/account`** is minimal:
  your email, a link to the data export (Story 5.8, see `docs/account-data.md`) **Delete account** (Story 5.9, see `docs/account-deletion.md`) and **Sign out**. Both are `noindex`, protected by
  the proxy, disallowed in `robots.txt`, and not in the sitemap. Follow/unfollow revalidate
  `/home` only: `/follows` is dynamic with no `staleTimes`, so it is fresh on every visit, and
  revalidating it from a toggle would drop the row (and FollowButton's Undo) immediately.

### Navigation manual checklist

1. At a phone width (≤ 640px) the four-tab bar is visible on `/`, a fighter page and a fight page;
   at ≥ 1024px it is gone and the secondary row appears under the top bar.
2. Tapping each tab navigates; the gold line and highlight move to the current tab (Explore stays
   active on fighter/event/fight pages).
3. Scroll to the bottom of a long page: the last card/footer is fully visible above the bar.
4. Trigger a toast (e.g. a sign-in error): it appears above the bar, not under it.
5. Signed out, tap **Follows** → Google sign-in → you land on `/follows`.
6. Signed in, `/follows` lists what you follow; unfollowing a row works; with none, the empty state.
7. `/account` shows your email; **Sign out** signs you out.
8. Tab through the bar with a keyboard: each link shows the gold focus ring.

## Admin gating (Story 6.1)

- Admin = verified JWT `app_metadata.role === "admin"` (`isAdminClaims`, `app/lib/auth/adminClaims.ts`). Not the
  top-level `role` claim (reserved Postgres role) and never `user_metadata`.
- `proxy.ts` gates `/admin` and `/admin/**` (`isAdminPath`): signed-out and non-admin visitors alike are redirected to
  `/` (no sign-in redirect, so the route is not revealed). Fails closed if `getClaims()` throws.
- The proxy matcher excludes `/api/*`: admin Route Handlers must call `requireAdminAction()` themselves.
- `requireAdmin()` (pages/layouts, redirects to `/`) and `requireAdminAction()` (Server Actions/Route Handlers; also
  re-reads the role from the DB so a revoked admin is denied immediately) live in `app/lib/auth/admin.ts`.
- Every role grant/revoke is audited by a trigger on `auth.users` (`admin.role.granted` / `admin.role.revoked`).
- How to grant/revoke/verify: `docs/runbook/admin-access.md`.

## Supabase Redirect URLs

`/auth/callback` must be allowed in Supabase Dashboard → Authentication → URL Configuration → **Redirect URLs**,
otherwise Supabase falls back to the Site URL and the code exchange never reaches the app. The wildcards from the
5.1 runbook (`http://localhost:3000/**`, `https://brawliq.com/**`) already cover it; add any preview-deploy pattern
(e.g. `https://*-<team>.vercel.app/**`). `NEXT_PUBLIC_SITE_URL` must match the host you browse (the PKCE verifier
cookie is host-bound); if unset or invalid, the request origin is used.

## Manual verification checklist

1. `npm run dev`, open `http://localhost:3000/ufc/fighter/<any>` → click **Sign in** → Google → you return to the
   same fighter page and the nav shows your email + **Sign out**.
2. Refresh → still signed in. Navigate to another page → still signed in.
3. Click **Sign out** → land on `/`, nav shows **Sign in**.
4. Visit `/home` signed out → redirected to `/auth/signin?next=%2Fhome` (the page itself arrives in Story 5.5).
5. Visit `/auth/callback?code=bad` → redirected to `/?auth_error=1`, toast shown, param removed.
6. Visit `/auth/signin?next=//evil.com` → after consent you land on `/`, never on evil.com.
7. DevTools → Application → Cookies: `sb-*` cookies show `HttpOnly`, `SameSite=Lax` (and `Secure` in production).
