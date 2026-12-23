import { hasConsent } from "@/app/lib/consent/store";

// Consent-gated browser Sentry (Story 5.7). Nothing in the app initialises the BROWSER SDK at
// import time any more (the old root `sentry.client.config.ts` did, before any consent, and under
// Turbopack it isn't even loaded) — it starts here, only after the visitor grants analytics
// consent, and stops when they withdraw it. Server-side Sentry (instrumentation.node/edge.ts) is
// unchanged and out of scope for the consent gate.
//
// `@sentry/nextjs` is imported dynamically so its client code isn't evaluated before consent.
//
// init/close are SERIALISED through one promise chain: a quick withdraw → re-consent (or React
// StrictMode's mount → cleanup → mount) therefore always ends in the state of the LAST call, and a
// late close can never shut down a client a newer init just created.

let chain: Promise<void> = Promise.resolve();
let active = false;

function enqueue(label: string, op: () => Promise<void>): Promise<void> {
  chain = chain.then(op).catch((err: unknown) => {
    // A monitoring failure must never break the page.
    console.error(`[consent] Sentry ${label} failed:`, err);
  });
  return chain;
}

// After withdrawal `Sentry.close()` still flushes what was already queued — so every event is also
// checked against the live consent state and dropped if it is gone.
const dropWithoutConsent = <T>(event: T): T | null => (hasConsent("analytics") ? event : null);

// Idempotent: re-renders / repeated consent updates don't double-init.
export function initSentryClient(): Promise<void> {
  return enqueue("init", async () => {
    if (active) return;
    const Sentry = await import("@sentry/nextjs");
    const environment = process.env.NEXT_PUBLIC_BRAWLIQ_ENV ?? "local";
    Sentry.init({
      dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
      environment,
      release: process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA,
      tracesSampleRate: 0.1,
      // Only capture errors in non-local environments to avoid noise during dev.
      enabled: environment !== "local",
      beforeSend: dropWithoutConsent,
      beforeSendTransaction: dropWithoutConsent,
      // Story 6.4: a Slack alert routed from a shared Sentry org must say which service raised it.
      initialScope: { tags: { service: "web" } },
    });
    active = true;
  });
}

export function closeSentryClient(): Promise<void> {
  return enqueue("close", async () => {
    if (!active) return;
    active = false; // a later re-consent starts a fresh init
    const Sentry = await import("@sentry/nextjs");
    await Sentry.close();
  });
}
