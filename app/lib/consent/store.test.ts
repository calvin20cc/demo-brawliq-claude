import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CONSENT_COOKIE, createConsentRecord, serializeConsent } from "./consent";
import {
  __resetConsentStoreForTests,
  getConsent,
  getConsentSnapshot,
  hasConsent,
  setConsent,
  subscribe,
} from "./store";

function clearCookie() {
  document.cookie = `${CONSENT_COOKIE}=; Path=/; Max-Age=0`;
}

beforeEach(() => {
  clearCookie();
  __resetConsentStoreForTests();
});

afterEach(() => {
  vi.restoreAllMocks();
  clearCookie();
});

describe("consent store", () => {
  it("is 'none' on the client with no cookie, then 'decided' after setConsent", () => {
    expect(getConsentSnapshot()).toEqual({ status: "none" });
    setConsent({ analytics: true, marketing: false });
    expect(getConsentSnapshot()).toEqual({ status: "decided", analytics: true, marketing: false });
  });

  it("returns a referentially stable snapshot while nothing changed (useSyncExternalStore contract)", () => {
    expect(getConsentSnapshot()).toBe(getConsentSnapshot());
    setConsent({ analytics: false, marketing: false });
    expect(getConsentSnapshot()).toBe(getConsentSnapshot());
  });

  it("notifies every subscriber on setConsent and stops after unsubscribe", () => {
    const a = vi.fn();
    const b = vi.fn();
    const offA = subscribe(a);
    subscribe(b);
    setConsent({ analytics: true, marketing: true });
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(1);
    offA();
    setConsent({ analytics: false, marketing: false });
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(2);
  });

  it("re-reads on window focus (a decision made in another tab)", () => {
    const listener = vi.fn();
    subscribe(listener);
    window.dispatchEvent(new Event("focus"));
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("picks up a cookie that was set elsewhere", () => {
    const record = createConsentRecord({ analytics: true, marketing: true });
    document.cookie = `${CONSENT_COOKIE}=${serializeConsent(record)}; Path=/`;
    expect(getConsentSnapshot()).toEqual({ status: "decided", analytics: true, marketing: true });
  });

  it("treats a malformed cookie as 'no decision'", () => {
    document.cookie = `${CONSENT_COOKIE}=garbage; Path=/`;
    expect(getConsentSnapshot()).toEqual({ status: "none" });
  });

  it("writes a first-party cookie the parser accepts (no Secure on http://localhost)", () => {
    setConsent({ analytics: true, marketing: false });
    expect(document.cookie).toContain(`${CONSENT_COOKIE}=`);
  });

  it("does not throw when the browser blocks cookies, and keeps the choice in memory", () => {
    const setter = vi.spyOn(document, "cookie", "set").mockImplementation(() => {
      throw new Error("cookies blocked");
    });
    expect(() => setConsent({ analytics: true, marketing: false })).not.toThrow();
    expect(getConsentSnapshot()).toEqual({ status: "decided", analytics: true, marketing: false });
    expect(setter).toHaveBeenCalled();
  });

  it("keeps the choice in memory when the cookie silently isn't persisted", () => {
    vi.spyOn(document, "cookie", "set").mockImplementation(() => {});
    setConsent({ analytics: false, marketing: true });
    expect(getConsentSnapshot()).toEqual({ status: "decided", analytics: false, marketing: true });
  });

  it("is 'unknown' when document.cookie can't even be read", () => {
    vi.spyOn(document, "cookie", "get").mockImplementation(() => {
      throw new Error("denied");
    });
    expect(getConsentSnapshot()).toEqual({ status: "unknown" });
  });
});

describe("consent store — review hardening", () => {
  it("a cookie cleared after a persisted decision really revokes consent (no stale in-memory resurrection)", () => {
    setConsent({ analytics: true, marketing: true });
    expect(hasConsent("analytics")).toBe(true);
    clearCookie(); // expired / cleared elsewhere
    expect(getConsentSnapshot()).toEqual({ status: "none" });
    expect(hasConsent("analytics")).toBe(false);
  });

  it("falls back to the in-memory choice when document.cookie can't be read", () => {
    vi.spyOn(document, "cookie", "set").mockImplementation(() => {});
    setConsent({ analytics: true, marketing: false }); // not persisted -> kept in memory
    vi.spyOn(document, "cookie", "get").mockImplementation(() => {
      throw new Error("denied");
    });
    expect(getConsentSnapshot()).toEqual({ status: "decided", analytics: true, marketing: false });
  });

  it("uses the first duplicate cookie that parses, so a stale or garbage one can't shadow it", () => {
    const fresh = createConsentRecord({ analytics: true, marketing: false });
    // jsdom only exposes same-path cookies, so simulate the browser sending both.
    vi.spyOn(document, "cookie", "get").mockReturnValue(
      `${CONSENT_COOKIE}=garbage; other=1; ${CONSENT_COOKIE}=${serializeConsent(fresh)}`
    );
    expect(getConsentSnapshot()).toEqual({ status: "decided", analytics: true, marketing: false });
  });

  it("one throwing listener does not stop the others (a withdrawal must reach AnalyticsGate)", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const bad = vi.fn(() => {
      throw new Error("boom");
    });
    const good = vi.fn();
    subscribe(bad);
    subscribe(good);
    expect(() => setConsent({ analytics: false, marketing: false })).not.toThrow();
    expect(good).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenCalled();
  });

  it("exposes getConsent() as the public snapshot reader (AC12)", () => {
    expect(getConsent()).toBe(getConsentSnapshot());
  });
});

describe("hasConsent", () => {
  it("is false for every category until a decision exists", () => {
    expect(hasConsent("analytics")).toBe(false);
    expect(hasConsent("marketing")).toBe(false);
  });

  it("reflects each category independently after a decision", () => {
    setConsent({ analytics: true, marketing: false });
    expect(hasConsent("analytics")).toBe(true);
    expect(hasConsent("marketing")).toBe(false);
  });

  it("flips to false immediately on withdrawal", () => {
    setConsent({ analytics: true, marketing: true });
    setConsent({ analytics: false, marketing: true });
    expect(hasConsent("analytics")).toBe(false);
  });
});
