import type { CookieOptionsWithName } from "@supabase/ssr";

// Session cookie flags (NFR-S3). SameSite is "lax", not "strict", on purpose: the PKCE
// code-verifier cookie set when sign-in starts must be sent when Google → Supabase →
// /auth/callback arrives as a cross-site top-level navigation, and a strict session cookie
// would look signed-out to anyone landing from an external link. Lax still blocks cross-site
// POSTs/subresources. HttpOnly means the browser client can't read the session — all auth
// state flows server → client (see Story 5.2 Open Questions 1–2).
export function getAuthCookieOptions(): CookieOptionsWithName {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
  };
}
