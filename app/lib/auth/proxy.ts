import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getAuthCookieOptions } from "./cookieOptions";
import { isAdminClaims } from "./adminClaims";
import { isAdminPath, isProtectedPath } from "./paths";

type CookieJarEntry = {
  name: string;
  value: string;
  options: Parameters<NextResponse["cookies"]["set"]>[2];
};

// Refreshes the Supabase session for a request and applies the auth redirect for protected
// pages. Called from the root proxy.ts (Next 16's renamed middleware).
export async function updateSession(request: NextRequest): Promise<NextResponse> {
  // setAll can fire more than once per request; accumulate so a later call can't drop the
  // cookies/headers written by an earlier one.
  const cookieJar = new Map<string, CookieJarEntry>();
  const headerJar = new Map<string, string>();
  let response = NextResponse.next({ request });

  let signedIn = false;
  let isAdmin = false;
  let claimsError = false;
  try {
    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
      {
        cookieOptions: getAuthCookieOptions(),
        cookies: {
          getAll() {
            return request.cookies.getAll();
          },
          // Unlike the Server Component helper in server.ts, failures here must not be swallowed:
          // the proxy owns the response, so a dropped cookie would silently log the user out.
          setAll(cookiesToSet, headers) {
            cookiesToSet.forEach(({ name, value, options }) => {
              request.cookies.set(name, value);
              cookieJar.set(name, { name, value, options });
            });
            Object.entries(headers).forEach(([key, value]) => headerJar.set(key, value));
            response = NextResponse.next({ request });
            cookieJar.forEach(({ name, value, options }) =>
              response.cookies.set(name, value, options)
            );
            // Cache-Control etc. — stops a CDN caching a response that carries refreshed auth cookies.
            headerJar.forEach((value, key) => response.headers.set(key, value));
          },
        },
      }
    );

    // Nothing may run between createServerClient and this call. getClaims() verifies the JWT
    // (never trust getSession() alone on the server) and refreshes an expiring session.
    const { data, error } = await supabase.auth.getClaims();
    claimsError = Boolean(error);
    signedIn = Boolean(data?.claims);
    isAdmin = isAdminClaims(data?.claims);
  } catch (err) {
    // A Supabase outage or missing env must not take the whole site down: treat the visitor as
    // signed-out. Public pages still render; protected pages redirect to sign-in (fail closed).
    console.error("[auth] session refresh failed in proxy:", err);
  }

  const { pathname, search } = request.nextUrl;

  // Admin gate (Story 6.1, NFR-S5). Decided here, before routing, so EVERY /admin/** request gets the
  // identical answer whether or not the sub-path exists — no 404-vs-redirect oracle. Signed-out and
  // non-admin visitors are treated the same (never /auth/signin, never a `next` param) so nothing
  // reveals that /admin exists. Fail closed: a getClaims failure leaves isAdmin false.
  // NOTE: the matcher in proxy.ts excludes /api/* AND any path ending in a static-looking extension
  // (.json, .txt, .xml, .pdf, .css, .js, …), so admin Route Handlers — and any /admin/**/*.ext file
  // route — are NOT covered here. They must call requireAdminAction() (app/lib/auth/admin.ts).
  if (isAdminPath(pathname) && !isAdmin) {
    // A signed-in user bounced from /admin is usually a token that predates the admin grant (the
    // claim only arrives on sign-in/refresh). Say why — never log the claims themselves.
    if (signedIn || claimsError) {
      console.warn(
        claimsError
          ? "[auth] /admin denied: getClaims returned an error"
          : "[auth] /admin denied: signed-in user has no admin claim (a token issued before the grant needs a fresh sign-in)"
      );
    }
    const home = new URL("/", request.url);
    const redirect = NextResponse.redirect(
      home,
      request.method === "GET" || request.method === "HEAD" ? 307 : 303
    );
    redirect.headers.set("Cache-Control", "private, no-store");
    cookieJar.forEach(({ name, value, options }) => redirect.cookies.set(name, value, options));
    headerJar.forEach((value, key) => redirect.headers.set(key, value));
    return redirect;
  }
  if (!signedIn && isProtectedPath(pathname)) {
    const signInUrl = request.nextUrl.clone();
    signInUrl.pathname = "/auth/signin";
    signInUrl.search = "";
    signInUrl.searchParams.set("next", `${pathname}${search}`);
    // 303 so a non-GET (e.g. a Server Action POST) is retried as GET — /auth/signin is GET-only.
    const redirect = NextResponse.redirect(
      signInUrl,
      request.method === "GET" || request.method === "HEAD" ? 307 : 303
    );
    // Carry over any cookies/headers the refresh attempt set (e.g. cleared stale tokens).
    cookieJar.forEach(({ name, value, options }) => redirect.cookies.set(name, value, options));
    headerJar.forEach((value, key) => redirect.headers.set(key, value));
    return redirect;
  }

  // Admin pages are per-user and sensitive: never store them in a shared cache or the bfcache.
  if (isAdminPath(pathname)) response.headers.set("Cache-Control", "private, no-store");
  return response;
}
