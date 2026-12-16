// Client-side consent store (Story 5.7). The consent cookie is only knowable in the browser, so
// this is read via useSyncExternalStore with a server snapshot of "unknown" — the layout never
// calls `cookies()` and stays static. Every `document`/`location` access is guarded.

import {
  consentCookieString,
  createConsentRecord,
  parseConsentCookie,
  readCookieValues,
  type ConsentCategory,
  type ConsentChoices,
  type ConsentRecord,
} from "./consent";

export type ConsentSnapshot =
  | { status: "unknown" } // server / first render: nothing is known yet
  | { status: "none" } // client, no valid decision: ask
  | { status: "decided"; analytics: boolean; marketing: boolean };

export const UNKNOWN_SNAPSHOT: ConsentSnapshot = { status: "unknown" };
const NONE_SNAPSHOT: ConsentSnapshot = { status: "none" };

const listeners = new Set<() => void>();

// Only set when the browser did NOT persist the cookie we just wrote (blocked / unwritable): the
// choice is then honoured in memory for this session. When the cookie round-trips it is the single
// source of truth, so a cookie that later expires or is cleared elsewhere really revokes consent.
let memoryRecord: ConsentRecord | null = null;

// useSyncExternalStore needs a referentially stable snapshot while nothing changed.
let cacheKey: string | null = null;
let cacheValue: ConsentSnapshot = UNKNOWN_SNAPSHOT;

function readCookieHeader(): string | null {
  try {
    return typeof document === "undefined" ? null : document.cookie;
  } catch {
    return null;
  }
}

// The first value (of possibly several same-named cookies — different Path, older deploy) that
// parses wins, so a stale or garbage duplicate can't shadow the fresh one.
function recordFromHeader(header: string): ConsentRecord | null {
  for (const raw of readCookieValues(header)) {
    const record = parseConsentCookie(raw);
    if (record) return record;
  }
  return null;
}

function toSnapshot(record: ConsentRecord | null): ConsentSnapshot {
  if (!record) return NONE_SNAPSHOT;
  return { status: "decided", analytics: record.analytics, marketing: record.marketing };
}

function stable(key: string, make: () => ConsentSnapshot): ConsentSnapshot {
  if (key !== cacheKey) {
    cacheKey = key;
    cacheValue = make();
  }
  return cacheValue;
}

export function getConsentSnapshot(): ConsentSnapshot {
  const header = readCookieHeader();
  if (header === null) {
    // Server, or a browser that won't let us read cookies: honour an in-memory choice if we have one.
    return memoryRecord
      ? stable(`m|${memoryRecord.ts}`, () => toSnapshot(memoryRecord))
      : UNKNOWN_SNAPSHOT;
  }

  const record = recordFromHeader(header) ?? memoryRecord;
  const key = record ? `${record.ts}|${record.analytics}|${record.marketing}` : "none";
  return stable(key, () => toSnapshot(record));
}

// Alias used by the public API in the story (AC12).
export const getConsent = getConsentSnapshot;

function notify() {
  // One throwing listener must not stop the others (AnalyticsGate has to hear about a withdrawal).
  for (const listener of [...listeners]) {
    try {
      listener();
    } catch (err) {
      console.error("[consent] listener failed:", err);
    }
  }
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  // Cookies fire no change event. Re-read when the tab regains attention so a decision made in
  // another tab (or an expired cookie) is picked up; identity caching makes this a no-op otherwise.
  const refresh = () => listener();
  if (typeof window !== "undefined") {
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
  }
  return () => {
    listeners.delete(listener);
    if (typeof window !== "undefined") {
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    }
  };
}

export function setConsent(choices: ConsentChoices): void {
  const record = createConsentRecord(choices);
  let persisted = false;
  try {
    if (typeof document !== "undefined") {
      const secure = typeof location !== "undefined" && location.protocol === "https:";
      document.cookie = consentCookieString(record, { secure });
      // Read it back: browsers can silently drop a cookie write.
      persisted = recordFromHeader(document.cookie)?.ts === record.ts;
    }
  } catch {
    // Cookies blocked: fall through to the in-memory record below.
  }
  memoryRecord = persisted ? null : record;
  notify();
}

// Non-React callers (e.g. Story 5.10's funnel events): "may I run this category right now?"
export function hasConsent(category: ConsentCategory): boolean {
  const snapshot = getConsentSnapshot();
  return snapshot.status === "decided" && snapshot[category];
}

// Test helper: forget in-memory state between tests.
export function __resetConsentStoreForTests(): void {
  memoryRecord = null;
  cacheKey = null;
  cacheValue = UNKNOWN_SNAPSHOT;
  listeners.clear();
}
