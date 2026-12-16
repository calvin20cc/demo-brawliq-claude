// Single place for auth-related path rules, shared by proxy.ts, the sign-in/callback
// Route Handlers and the TopNav. Pure functions — no Next/Supabase imports.

// Where a user lands after signing in when no (valid) `next` was given — the personalized home
// view (Story 5.5; it was "/" until /home existed).
export const DEFAULT_POST_SIGNIN_PATH = "/home";

// Pages that require a signed-in user. /admin/* gating is Story 6.1, not here.
export const PROTECTED_PREFIXES = ["/home", "/follows", "/account"] as const;

const MAX_NEXT_LENGTH = 2048;

function hasBackslashOrControlChar(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code === 0x5c || code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

// Next decodes the path when routing, so `/%68ome` reaches /home — match on the decoded form, with
// repeated slashes collapsed and a trailing slash dropped. Shared by the proxy's protected-path
// check and the nav's active-tab rule so the two can never disagree.
export function normalizePathname(pathname: string): string {
  const path = safeDecode(pathname).replace(/\/{2,}/g, "/");
  return path.length > 1 ? path.replace(/\/+$/, "") : path;
}

export function isProtectedPath(pathname: string): boolean {
  const path = normalizePathname(pathname);
  return PROTECTED_PREFIXES.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));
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
