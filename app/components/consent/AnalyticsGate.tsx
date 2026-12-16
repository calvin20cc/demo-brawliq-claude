"use client";

import { useEffect } from "react";
import dynamic from "next/dynamic";

import { clearFunnelEvents, flushFunnelEvents } from "@/app/lib/analytics/events";
import { closeSentryClient, initSentryClient } from "@/app/lib/analytics/sentryClient";
import { hasConsent, useConsent } from "@/app/lib/consent/useConsent";

const FLUSH_INTERVAL_MS = 250;
const FLUSH_MAX_ATTEMPTS = 80; // ~20s, then give up (script blocked/offline)

// Loaded on demand (`ssr: false`): nothing from @vercel/analytics is even imported until the visitor
// has granted analytics consent and this component first renders it.
const Analytics = dynamic(() => import("@vercel/analytics/next").then((m) => m.Analytics), {
  ssr: false,
});

// AnalyticsGate (Story 5.7) — the single place third-party analytics start. Until the visitor has
// DECIDED and granted analytics, nothing here renders, imports a script or initialises an SDK:
// `<Analytics />` injects its script on mount (so it must not be mounted "disabled"), and Sentry's
// browser SDK is only initialised from this effect.
//
// Withdrawal: `<Analytics />` unmounts, Sentry is closed, and `beforeSend` drops anything still in
// flight. An already-fetched script can't be unloaded, so the choice takes full effect on the next
// page load (documented in docs/consent.md).
export function AnalyticsGate() {
  const { analytics } = useConsent();

  useEffect(() => {
    if (!analytics) return;
    void initSentryClient();
    return () => {
      void closeSentryClient();
    };
  }, [analytics]);

  // Funnel events (Story 5.10): Vercel's track() drops events until the Analytics script has
  // installed window.va, so events sent earlier wait in a queue. Poll until the script is live,
  // flush, and stop. Withdrawal empties the queue.
  useEffect(() => {
    if (!analytics) {
      clearFunnelEvents();
      return;
    }
    let attempts = 0;
    const timer = setInterval(() => {
      attempts += 1;
      if (flushFunnelEvents() || attempts >= FLUSH_MAX_ATTEMPTS) {
        // Flushed (window.va now exists, so later events send directly) or gave up.
        clearInterval(timer);
      }
    }, FLUSH_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [analytics]);

  if (!analytics) return null;
  return <Analytics beforeSend={(event) => (hasConsent("analytics") ? event : null)} />;
}
