import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getAuthCookieOptions } from "./cookieOptions";
import { isProtectedPath } from "./paths";

// Refreshes the Supabase session for a request and applies the auth redirect for protected
// pages. Called from the root proxy.ts (Next 16's renamed middleware).
export async function updateSession(request: NextRequest): Promise<NextResponse> {
  let response = NextResponse.next({ request });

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
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          );
          // Cache-Control etc. — stops a CDN caching a response that carries refreshed auth cookies.
          Object.entries(headers).forEach(([key, value]) => response.headers.set(key, value));
        },
      },
    }
  );

  // Nothing may run between createServerClient and this call. getClaims() verifies the JWT
  // (never trust getSession() alone on the server) and refreshes an expiring session.
  const { data } = await supabase.auth.getClaims();
  const signedIn = Boolean(data?.claims);

  const { pathname, search } = request.nextUrl;
  if (!signedIn && isProtectedPath(pathname)) {
    const signInUrl = request.nextUrl.clone();
    signInUrl.pathname = "/auth/signin";
    signInUrl.search = "";
    signInUrl.searchParams.set("next", `${pathname}${search}`);
    const redirect = NextResponse.redirect(signInUrl);
    // Carry over any cookies/headers the refresh attempt set (e.g. cleared stale tokens).
    response.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
    response.headers.forEach((value, key) => {
      if (key.toLowerCase() === "cache-control") redirect.headers.set(key, value);
    });
    return redirect;
  }

  return response;
}
