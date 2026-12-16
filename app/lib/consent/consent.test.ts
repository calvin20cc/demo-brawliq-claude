import { describe, expect, it } from "vitest";

import {
  CONSENT_COOKIE,
  CONSENT_MAX_AGE_SECONDS,
  consentCookieString,
  createConsentRecord,
  parseConsentCookie,
  readCookieValue,
  readCookieValues,
  serializeConsent,
} from "./consent";

const NOW = new Date("2026-12-15T10:00:00.000Z");
const encode = (v: unknown) => encodeURIComponent(JSON.stringify(v));

describe("parseConsentCookie", () => {
  it("round-trips a record", () => {
    const record = createConsentRecord({ analytics: true, marketing: false }, NOW);
    expect(parseConsentCookie(serializeConsent(record))).toEqual(record);
    expect(record).toEqual({ v: 1, analytics: true, marketing: false, ts: NOW.toISOString() });
  });

  it("ignores extra fields", () => {
    const raw = encode({ v: 1, analytics: false, marketing: true, ts: NOW.toISOString(), x: 1 });
    expect(parseConsentCookie(raw)).toEqual({
      v: 1,
      analytics: false,
      marketing: true,
      ts: NOW.toISOString(),
    });
  });

  it.each([
    ["undefined", undefined],
    ["null", null],
    ["empty", ""],
    ["not JSON", "hello"],
    ["bad percent-encoding", "%E0%A4%A"],
    ["JSON null", encode(null)],
    ["JSON array", encode([1, 2])],
    ["JSON string", encode("x")],
    ["unknown version", encode({ v: 2, analytics: true, marketing: true, ts: NOW.toISOString() })],
    ["missing version", encode({ analytics: true, marketing: true, ts: NOW.toISOString() })],
    [
      "non-boolean analytics",
      encode({ v: 1, analytics: "yes", marketing: true, ts: NOW.toISOString() }),
    ],
    [
      "non-boolean marketing",
      encode({ v: 1, analytics: true, marketing: 1, ts: NOW.toISOString() }),
    ],
    ["missing marketing", encode({ v: 1, analytics: true, ts: NOW.toISOString() })],
    ["missing ts", encode({ v: 1, analytics: true, marketing: true })],
    ["invalid ts", encode({ v: 1, analytics: true, marketing: true, ts: "not a date" })],
    ["non-string ts", encode({ v: 1, analytics: true, marketing: true, ts: 123 })],
    ["over-long", "a".repeat(600)],
  ])("returns null (never throws) for %s", (_n, raw) => {
    expect(parseConsentCookie(raw as string | undefined | null)).toBeNull();
  });
});

describe("consentCookieString", () => {
  const record = createConsentRecord({ analytics: true, marketing: true }, NOW);

  it("sets Path=/, a 12-month Max-Age and SameSite=Lax", () => {
    const cookie = consentCookieString(record, { secure: false });
    expect(cookie.startsWith(`${CONSENT_COOKIE}=`)).toBe(true);
    expect(cookie).toContain("Path=/");
    expect(cookie).toContain(`Max-Age=${CONSENT_MAX_AGE_SECONDS}`);
    expect(CONSENT_MAX_AGE_SECONDS).toBe(365 * 24 * 60 * 60);
    expect(cookie).toContain("SameSite=Lax");
  });

  it("adds Secure only when asked", () => {
    expect(consentCookieString(record, { secure: true })).toContain("Secure");
    expect(consentCookieString(record, { secure: false })).not.toContain("Secure");
  });

  it("is never HttpOnly (the client reads it) and never sets a Domain", () => {
    const cookie = consentCookieString(record, { secure: true });
    expect(cookie).not.toMatch(/HttpOnly/i);
    expect(cookie).not.toMatch(/Domain/i);
  });

  it("encodes a value that parses back", () => {
    const cookie = consentCookieString(record, { secure: false });
    const value = cookie.split(";")[0].slice(CONSENT_COOKIE.length + 1);
    expect(parseConsentCookie(value)).toEqual(record);
  });
});

describe("readCookieValues", () => {
  it("returns every same-named cookie in order", () => {
    expect(readCookieValues("brawliq_consent=a; x=1; brawliq_consent=b")).toEqual(["a", "b"]);
  });
  it("returns an empty array when absent", () => {
    expect(readCookieValues("x=1")).toEqual([]);
  });
});

describe("readCookieValue", () => {
  it("finds our cookie among others", () => {
    expect(readCookieValue("a=1; brawliq_consent=xyz; b=2")).toBe("xyz");
  });
  it("returns undefined when absent or when only a prefix-lookalike exists", () => {
    expect(readCookieValue("a=1; b=2")).toBeUndefined();
    expect(readCookieValue("not_brawliq_consent=1")).toBeUndefined();
    expect(readCookieValue("")).toBeUndefined();
  });
  it("keeps '=' characters inside the value", () => {
    expect(readCookieValue("brawliq_consent=a=b")).toBe("a=b");
  });
});
