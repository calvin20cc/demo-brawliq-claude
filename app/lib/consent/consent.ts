// Cookie-consent model (Story 5.7). Pure — no React/Next/DOM imports, so it is usable from the
// client store, tests and (later) any server code.
//
// Categories: Essential (always on, never gated — Supabase `sb-*` auth cookies, the theme setting
// and this consent cookie itself), Analytics and Marketing (opt-in, off until the visitor says so).

export const CONSENT_COOKIE = "brawliq_consent";
export const CONSENT_VERSION = 1;
// 12 months, then the visitor is asked again.
export const CONSENT_MAX_AGE_SECONDS = 31_536_000;

export type ConsentCategory = "analytics" | "marketing";

export interface ConsentChoices {
  analytics: boolean;
  marketing: boolean;
}

export interface ConsentRecord extends ConsentChoices {
  v: typeof CONSENT_VERSION;
  /** ISO timestamp of when the choice was made. */
  ts: string;
}

// The cookie value is tiny; anything bigger is not ours.
const MAX_RAW_LENGTH = 512;

// Never throws: any malformed value means "no decision" so the visitor is simply asked again.
export function parseConsentCookie(raw: string | undefined | null): ConsentRecord | null {
  if (!raw || raw.length > MAX_RAW_LENGTH) return null;
  try {
    const value: unknown = JSON.parse(decodeURIComponent(raw));
    if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
    const { v, analytics, marketing, ts } = value as Record<string, unknown>;
    if (v !== CONSENT_VERSION) return null;
    if (typeof analytics !== "boolean" || typeof marketing !== "boolean") return null;
    if (typeof ts !== "string" || Number.isNaN(Date.parse(ts))) return null;
    return { v: CONSENT_VERSION, analytics, marketing, ts };
  } catch {
    return null;
  }
}

export function createConsentRecord(
  choices: ConsentChoices,
  now: Date = new Date()
): ConsentRecord {
  return {
    v: CONSENT_VERSION,
    analytics: choices.analytics,
    marketing: choices.marketing,
    ts: now.toISOString(),
  };
}

export function serializeConsent(record: ConsentRecord): string {
  return encodeURIComponent(JSON.stringify(record));
}

// Not `HttpOnly` (the client reads it — it carries no secret), no `Domain` (host-only),
// `SameSite=Lax`, and `Secure` whenever the page is served over https.
export function consentCookieString(record: ConsentRecord, options: { secure: boolean }): string {
  const parts = [
    `${CONSENT_COOKIE}=${serializeConsent(record)}`,
    "Path=/",
    `Max-Age=${CONSENT_MAX_AGE_SECONDS}`,
    "SameSite=Lax",
  ];
  if (options.secure) parts.push("Secure");
  return parts.join("; ");
}

// Every raw value of the named cookie in a `document.cookie`-style header, in order. There can be
// several (same name, different Path/Domain, or left over from an older deploy), so callers pick
// the first one that parses rather than trusting the first match.
export function readCookieValues(cookieHeader: string, name: string = CONSENT_COOKIE): string[] {
  const values: string[] = [];
  for (const part of cookieHeader.split(";")) {
    const eq = part.indexOf("=");
    if (eq === -1) continue;
    if (part.slice(0, eq).trim() === name) values.push(part.slice(eq + 1).trim());
  }
  return values;
}

// First raw value of the named cookie, or undefined.
export function readCookieValue(
  cookieHeader: string,
  name: string = CONSENT_COOKIE
): string | undefined {
  return readCookieValues(cookieHeader, name)[0];
}
