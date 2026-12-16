import { track } from "@vercel/analytics";

import { hasConsent } from "@/app/lib/consent/store";

// Funnel events (Story 5.10, NFR-O2): landing → prediction view → account creation → first follow.
//
// THIS MODULE IS THE ONLY PLACE ALLOWED TO CALL Vercel's `track()` (a test enforces it). Rules:
//   1. Consent first: nothing is sent, queued or stored unless the visitor granted ANALYTICS
//      consent (Story 5.7). Withdrawal clears the queue; `AnalyticsGate`'s `beforeSend → null` is the
//      backstop for anything already in flight.
//   2. No PII: the event names are a closed set and the properties an allow-list of coarse enums /
//      booleans — never ids, slugs, emails or free text.
//   3. Timing: Vercel's `track()` silently DROPS events until the Analytics script has installed
//      `window.va`, and that script only loads after consent. So events sent earlier wait in a small
//      in-memory queue (never persisted) and are flushed, in order, once `window.va` exists.

export const FUNNEL_EVENTS = [
  "landing",
  "prediction_view",
  "account_created",
  "first_follow",
] as const;
export type FunnelEventName = (typeof FUNNEL_EVENTS)[number];

export const LANDING_SECTIONS = [
  "home",
  "fighter",
  "fight",
  "event",
  "calibration",
  "compare",
  "search",
  "other",
] as const;
export type LandingSection = (typeof LANDING_SECTIONS)[number];

export type FunnelEventProps = {
  landing: { section: LandingSection };
  prediction_view: { confident: boolean };
  account_created: Record<string, never>;
  first_follow: Record<string, never>;
};

type FlatProps = Record<string, string | boolean>;

// Per event: which property keys are allowed and what values are valid for each.
const ALLOWED: Record<FunnelEventName, Record<string, (value: unknown) => boolean>> = {
  landing: {
    section: (v) => typeof v === "string" && (LANDING_SECTIONS as readonly string[]).includes(v),
  },
  prediction_view: { confident: (v) => typeof v === "boolean" },
  account_created: {},
  first_follow: {},
};

const MAX_QUEUE = 20;
const queue: Array<{ name: FunnelEventName; props: FlatProps | undefined }> = [];

export function isFunnelEvent(name: unknown): name is FunnelEventName {
  return typeof name === "string" && (FUNNEL_EVENTS as readonly string[]).includes(name);
}

// Keep ONLY allow-listed keys with valid values; anything else (extra keys, wrong types, anything
// that looks like an id or email) is dropped.
export function sanitizeProps(name: FunnelEventName, props: unknown): FlatProps | undefined {
  if (typeof props !== "object" || props === null) return undefined;
  const rules = ALLOWED[name];
  const clean: FlatProps = {};
  for (const [key, check] of Object.entries(rules)) {
    const value = (props as Record<string, unknown>)[key];
    if (check(value)) clean[key] = value as string | boolean;
  }
  return Object.keys(clean).length > 0 ? clean : undefined;
}

function analyticsReady(): boolean {
  return typeof window !== "undefined" && typeof (window as { va?: unknown }).va === "function";
}

function send(name: FunnelEventName, props: FlatProps | undefined): void {
  try {
    track(name, props);
  } catch {
    // Analytics must never break the product.
  }
}

export function trackFunnelEvent<N extends FunnelEventName>(
  name: N,
  props?: FunnelEventProps[N]
): void {
  try {
    if (!isFunnelEvent(name)) return;
    if (!hasConsent("analytics")) return;
    const clean = sanitizeProps(name, props);
    if (analyticsReady()) {
      // Anything still queued (e.g. the gate's poller gave up before a slow script appeared) goes
      // out FIRST so events stay in order.
      while (queue.length > 0) {
        const next = queue.shift()!;
        send(next.name, next.props);
      }
      send(name, clean);
      return;
    }
    queue.push({ name, props: clean });
    if (queue.length > MAX_QUEUE) queue.shift(); // keep the most recent
  } catch {
    // Analytics must never break the product.
  }
}

// Sends everything queued, in order — only if consent still holds and the script is installed.
// Returns true once the poller can stop: consent is gone, or the script is installed (so later
// events send directly and the queue is empty). False means "script not installed yet, keep polling".
export function flushFunnelEvents(): boolean {
  if (!hasConsent("analytics")) {
    queue.length = 0;
    return true;
  }
  if (!analyticsReady()) return false;
  while (queue.length > 0) {
    const next = queue.shift()!;
    send(next.name, next.props);
  }
  return true;
}

export function clearFunnelEvents(): void {
  queue.length = 0;
}

// Test helper.
export function __queuedFunnelEventsForTests(): number {
  return queue.length;
}
