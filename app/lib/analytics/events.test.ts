import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ track: vi.fn() }));
vi.mock("@vercel/analytics", () => ({ track: m.track }));

import { CONSENT_COOKIE } from "@/app/lib/consent/consent";
import { __resetConsentStoreForTests, setConsent } from "@/app/lib/consent/store";

import {
  FUNNEL_EVENTS,
  __queuedFunnelEventsForTests,
  clearFunnelEvents,
  flushFunnelEvents,
  sanitizeProps,
  trackFunnelEvent,
} from "./events";

type Win = { va?: unknown };

function installAnalytics() {
  (window as unknown as Win).va = vi.fn();
}

beforeEach(() => {
  vi.clearAllMocks();
  document.cookie = `${CONSENT_COOKIE}=; Path=/; Max-Age=0`;
  __resetConsentStoreForTests();
  clearFunnelEvents();
  delete (window as unknown as Win).va;
});

afterEach(() => {
  delete (window as unknown as Win).va;
});

describe("trackFunnelEvent — consent gating (nothing without analytics consent)", () => {
  it("does NOTHING when the visitor hasn't decided: not sent, not queued", () => {
    installAnalytics();
    trackFunnelEvent("first_follow");
    expect(m.track).not.toHaveBeenCalled();
    expect(__queuedFunnelEventsForTests()).toBe(0);
  });

  it("does nothing after Reject non-essential", () => {
    setConsent({ analytics: false, marketing: false });
    installAnalytics();
    trackFunnelEvent("account_created");
    expect(m.track).not.toHaveBeenCalled();
    expect(__queuedFunnelEventsForTests()).toBe(0);
  });

  it("marketing-only consent is not analytics consent", () => {
    setConsent({ analytics: false, marketing: true });
    installAnalytics();
    trackFunnelEvent("account_created");
    expect(m.track).not.toHaveBeenCalled();
  });

  it("sends immediately when consent is granted and the analytics script is installed", () => {
    setConsent({ analytics: true, marketing: false });
    installAnalytics();
    trackFunnelEvent("landing", { section: "fight" });
    expect(m.track).toHaveBeenCalledTimes(1);
    expect(m.track).toHaveBeenCalledWith("landing", { section: "fight" });
  });

  it("stops immediately when consent is withdrawn", () => {
    setConsent({ analytics: true, marketing: false });
    installAnalytics();
    trackFunnelEvent("first_follow");
    setConsent({ analytics: false, marketing: false });
    trackFunnelEvent("first_follow");
    expect(m.track).toHaveBeenCalledTimes(1);
  });
});

describe("queue + flush (track() drops events until window.va exists)", () => {
  it("queues while the script isn't installed, then flushes IN ORDER once it is", () => {
    setConsent({ analytics: true, marketing: false });
    trackFunnelEvent("landing", { section: "home" });
    trackFunnelEvent("prediction_view", { confident: true });
    expect(m.track).not.toHaveBeenCalled();
    expect(__queuedFunnelEventsForTests()).toBe(2);

    expect(flushFunnelEvents()).toBe(false); // script still not there → nothing sent, keep waiting
    expect(m.track).not.toHaveBeenCalled();

    installAnalytics();
    expect(flushFunnelEvents()).toBe(true);
    expect(m.track.mock.calls).toEqual([
      ["landing", { section: "home" }],
      ["prediction_view", { confident: true }],
    ]);
    expect(__queuedFunnelEventsForTests()).toBe(0);
  });

  it("a direct send first drains anything still queued, keeping order (poller gave up earlier)", () => {
    setConsent({ analytics: true, marketing: false });
    trackFunnelEvent("landing", { section: "home" }); // queued: script not installed yet
    installAnalytics(); // script appears late; no flush happened
    trackFunnelEvent("first_follow");
    expect(m.track.mock.calls).toEqual([
      ["landing", { section: "home" }],
      ["first_follow", undefined],
    ]);
    expect(__queuedFunnelEventsForTests()).toBe(0);
  });

  it("consent withdrawn before the flush: nothing is sent and the queue is cleared", () => {
    setConsent({ analytics: true, marketing: false });
    trackFunnelEvent("first_follow");
    setConsent({ analytics: false, marketing: false });
    installAnalytics();
    expect(flushFunnelEvents()).toBe(true);
    expect(m.track).not.toHaveBeenCalled();
    expect(__queuedFunnelEventsForTests()).toBe(0);
  });

  it("clearFunnelEvents empties the queue", () => {
    setConsent({ analytics: true, marketing: false });
    trackFunnelEvent("first_follow");
    clearFunnelEvents();
    installAnalytics();
    flushFunnelEvents();
    expect(m.track).not.toHaveBeenCalled();
  });

  it("caps the queue at 20, keeping the most recent", () => {
    setConsent({ analytics: true, marketing: false });
    for (let i = 0; i < 25; i++) trackFunnelEvent("first_follow");
    expect(__queuedFunnelEventsForTests()).toBe(20);
  });

  it("a throwing track() never propagates", () => {
    setConsent({ analytics: true, marketing: false });
    installAnalytics();
    m.track.mockImplementation(() => {
      throw new Error("boom");
    });
    expect(() => trackFunnelEvent("first_follow")).not.toThrow();
    trackFunnelEvent("first_follow");
    m.track.mockImplementation(() => {
      throw new Error("boom");
    });
    expect(() => flushFunnelEvents()).not.toThrow();
  });
});

describe("no PII: closed event set + allow-listed properties", () => {
  it("only the four funnel events exist", () => {
    expect([...FUNNEL_EVENTS]).toEqual([
      "landing",
      "prediction_view",
      "account_created",
      "first_follow",
    ]);
  });

  it("ignores an unknown event name", () => {
    setConsent({ analytics: true, marketing: false });
    installAnalytics();
    trackFunnelEvent("purchase" as never);
    expect(m.track).not.toHaveBeenCalled();
  });

  it("drops extra keys, ids, emails and wrong-typed values", () => {
    expect(
      sanitizeProps("landing", {
        section: "fight",
        path: "/ufc/fight/ufc-300/a-vs-b",
        userId: "123e4567-e89b-12d3-a456-426614174000",
        email: "fan@example.com",
      })
    ).toEqual({ section: "fight" });
    expect(sanitizeProps("landing", { section: "/ufc/fighter/jon-jones" })).toBeUndefined();
    expect(sanitizeProps("landing", { section: 7 })).toBeUndefined();
    expect(sanitizeProps("prediction_view", { confident: "yes" })).toBeUndefined();
    expect(sanitizeProps("prediction_view", { confident: false })).toEqual({ confident: false });
    expect(sanitizeProps("first_follow", { anything: "x", id: "y" })).toBeUndefined();
    expect(sanitizeProps("account_created", null)).toBeUndefined();
  });

  it("what reaches track() is the sanitised payload, never the raw props", () => {
    setConsent({ analytics: true, marketing: false });
    installAnalytics();
    trackFunnelEvent("landing", {
      section: "home",
      slug: "jon-jones",
      email: "fan@example.com",
    } as never);
    expect(m.track).toHaveBeenCalledWith("landing", { section: "home" });
  });
});

describe("single wrapper rule", () => {
  // Walks the source tree: no file other than events.ts may import Vercel's track().
  function walk(dir: string, out: string[] = []): string[] {
    for (const name of readdirSync(dir)) {
      if (name === "node_modules" || name === ".next") continue;
      const full = path.join(dir, name);
      if (statSync(full).isDirectory()) walk(full, out);
      else if (/\.(ts|tsx)$/.test(name)) out.push(full);
    }
    return out;
  }

  it("events.ts is the ONLY importer of `track` from @vercel/analytics", () => {
    const root = path.resolve(__dirname, "../..");
    const offenders = walk(root).filter((file) => {
      if (file.endsWith("events.ts") && file.includes(`${path.sep}analytics${path.sep}`))
        return false;
      if (/\.test\.tsx?$/.test(file)) return false;
      const source = readFileSync(file, "utf8");
      // static import / export-from, dynamic import(), require() — any form of the bare package.
      return /(?:from\s*|import\s*\(\s*|require\s*\(\s*)["']@vercel\/analytics["']/.test(source);
    });
    expect(offenders).toEqual([]);
  });
});
