import { NextResponse } from "next/server";

// Redirect for the auth Route Handlers. These responses can carry session / PKCE-verifier
// Set-Cookie headers, so they must never be stored by a CDN or shared cache.
export function authRedirect(url: string): NextResponse {
  const response = NextResponse.redirect(url);
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
