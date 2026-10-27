// Single place for auth-related path rules, shared by proxy.ts, the sign-in/callback
// Route Handlers and the TopNav. Pure functions — no Next/Supabase imports.

// Story 5.5 builds /home; until then it would 404, so land on the homepage. Flip to "/home" in 5.5.
export const DEFAULT_POST_SIGNIN_PATH = "/";

// Pages that require a signed-in user. /admin/* gating is Story 6.1, not here.
export const PROTECTED_PREFIXES = ["/home", "/account"] as const;

const MAX_NEXT_LENGTH = 2048;

function hasBackslashOrControlChar(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code === 0x5c || code <= 0x1f) return true;
  }
  return false;
}

export function isProtectedPath(pathname: string): boolean {
  return PROTECTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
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
// site URL (so it matches the Supabase redirect allow-list); fall back to the request origin.
export function siteOrigin(requestUrl: string): string {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/$/, "");
  return configured || new URL(requestUrl).origin;
}
