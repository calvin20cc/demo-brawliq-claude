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
- **Default post-sign-in path** is `/` until `/home` exists (Story 5.5 flips `DEFAULT_POST_SIGNIN_PATH`).
- **`cacheComponents`:** anything reading cookies or `usePathname()` in the root layout must sit inside `<Suspense>`,
  otherwise every page loses its prerender. Verify with `npm run build` (pages should stay `◐`).

## User data & row-level security (Story 5.3)

- `public.users` (`id` = `auth.users.id`, `email`, `display_name`) is filled by the `on_auth_user_created`
  trigger the first time someone signs in; `public.follows` holds their follows
  (`target_type` = fighter | fight | event, polymorphic `target_id`, unique per user + target).
- RLS limits both tables to the owning user (`(select auth.uid()) = id` / `= user_id`); `anon` has no access and
  the service role bypasses RLS.
- **The plain `db` Drizzle client connects as `postgres` and bypasses RLS.** For user-domain tables always go
  through `withUserContext(userId, (tx) => …)` (`app/lib/db/with-user-context.ts`), with the id from
  `getCurrentUserId()` (`app/lib/auth/user.ts`, verified JWT `sub`). It runs the callback in a transaction as the
  `authenticated` role with that user's claims, so the policies apply. Still scope queries by the same user id —
  RLS is the backstop, not the only check.
- `follows.target_id` has no foreign key; a deleted fighter/fight/event leaves an orphan row, so readers must
  INNER JOIN to the target table.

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
