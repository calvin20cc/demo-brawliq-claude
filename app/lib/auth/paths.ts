// Single place for auth-related path rules, shared by proxy.ts, the sign-in/callback
// Route Handlers and the TopNav. Pure functions — no Next/Supabase imports.

// Where a user lands after signing in when no (valid) `next` was given — the personalized home
// view (Story 5.5; it was "/" until /home existed).
export const DEFAULT_POST_SIGNIN_PATH = "/home";

// Pages that require a signed-in user. /admin is deliberately NOT here: a protected path sends
// signed-out visitors to /auth/signin?next=…, which would reveal that /admin exists. Admin gating
// is its own rule (isAdminPath + isAdminClaims in the proxy, Story 6.1): everyone who is not an
// admin gets the same redirect to "/".
export const PROTECTED_PREFIXES = ["/home", "/follows", "/account"] as const;

export const ADMIN_PREFIX = "/admin";

const MAX_NEXT_LENGTH = 2048;

function hasBackslashOrControlChar(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code === 0x5c || code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

// Decode what can be decoded. A fully valid value decodes normally; if the value has a malformed
// escape (`%61dmin%`), the valid ASCII escapes are still decoded one by one (`admin%`) so a stray
// `%` can never keep a protected segment looking different from what Next would route.
function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value.replace(/%([0-7][0-9a-f])/gi, (_m, hex: string) =>
      String.fromCharCode(parseInt(hex, 16))
    );
  }
}

// Next decodes the path when routing, so `/%68ome` reaches /home — match on the decoded form, with
// repeated slashes collapsed and a trailing slash dropped. Shared by the proxy's protected-path
// check and the nav's active-tab rule so the two can never disagree.
//
// Decoded SEGMENT BY SEGMENT: one malformed escape (`/%61dmin/x%`) must not leave the whole path
// undecoded — that would let `/%61dmin` slip past the admin/protected checks. A segment that fails
// to decode keeps its raw text; the rest of the path is still normalised.
export function normalizePathname(pathname: string): string {
  const decoded = pathname.split("/").map(safeDecode).join("/");
  const path = decoded.replace(/\/{2,}/g, "/");
  return path.length > 1 ? path.replace(/\/+$/, "") : path;
}

export function isProtectedPath(pathname: string): boolean {
  const path = normalizePathname(pathname);
  return PROTECTED_PREFIXES.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));
}

// True for /admin and anything under it, on the decoded/normalised path (so `/%61dmin`, `//admin`
// and `/admin/` are all caught). `/administrator` is NOT an admin path.
export function isAdminPath(pathname: string): boolean {
  const path = normalizePathname(pathname);
  return path === ADMIN_PREFIX || path.startsWith(`${ADMIN_PREFIX}/`);
}

// `next` round-trips through the OAuth flow as a query param, so it is attacker-controlled.
// Accept only a same-origin relative path; anything else falls back (open-redirect guard).
export function safeNextPath(
  raw: string | null | undefined,
  fallback: string = DEFAULT_POST_SIGNIN_PATH
): string {
  if (!raw || raw.length > MAX_NEXT_LENGTH) return fallback;
  if (!raw.startsWith("/")) return fallback;
  // "//host" and "/\host" are protocol-relative / backslash-normalised by browsers.
  if (raw.startsWith("//") || raw.startsWith("/\\")) return fallback;
  if (hasBackslashOrControlChar(raw)) return fallback;
  // Never bounce back into the auth routes (would restart OAuth in a loop).
  if (raw === "/auth" || raw.startsWith("/auth/") || raw.startsWith("/auth?")) return fallback;
  // Decoded form must not become protocol-relative either (e.g. "/%2F%2Fevil.com").
  let decoded: string;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    return fallback;
  }
  if (decoded.startsWith("//") || hasBackslashOrControlChar(decoded)) return fallback;
  return raw;
}

// Origin used to build the OAuth `redirectTo` and post-auth redirects. Prefer the configured
// site URL (so it matches the Supabase redirect allow-list); fall back to the request origin
// when it is unset or not a valid http(s) URL.
export function siteOrigin(requestUrl: string): string {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (configured) {
    try {
      const url = new URL(configured);
      if (url.protocol === "http:" || url.protocol === "https:") return url.origin;
    } catch {
      // fall through to the request origin
    }
  }
  return new URL(requestUrl).origin;
}
