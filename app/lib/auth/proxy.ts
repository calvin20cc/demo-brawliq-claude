import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getAuthCookieOptions } from "./cookieOptions";
import { isProtectedPath } from "./paths";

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
    const { data } = await supabase.auth.getClaims();
    signedIn = Boolean(data?.claims);
  } catch (err) {
    // A Supabase outage or missing env must not take the whole site down: treat the visitor as
    // signed-out. Public pages still render; protected pages redirect to sign-in (fail closed).
    console.error("[auth] session refresh failed in proxy:", err);
  }

  const { pathname, search } = request.nextUrl;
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

  return response;
}
