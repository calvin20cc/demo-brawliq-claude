"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

import { trackFunnelEvent } from "@/app/lib/analytics/events";
import { sectionForPath } from "@/app/lib/analytics/section";
import { useConsent } from "@/app/lib/consent/useConsent";

export const LANDING_SESSION_KEY = "brawliq_landing_sent";

// Funnel step 1 (Story 5.10): `landing` — the FIRST page view of a browser session that happens with
// analytics consent. Sent once per session (sessionStorage), carrying only a coarse `section`, never
// the path. Nothing is read, written or sent until analytics consent is granted, so a visitor who
// accepts mid-session lands from the page they are on at that moment. Needs a <Suspense> parent in
// the layout (usePathname under cacheComponents).
export function LandingTracker() {
  const pathname = usePathname();
  const { analytics } = useConsent();

  useEffect(() => {
    if (!analytics) return;
    try {
      if (window.sessionStorage.getItem(LANDING_SESSION_KEY)) return;
      window.sessionStorage.setItem(LANDING_SESSION_KEY, "1");
    } catch {
      return; // storage blocked: skip rather than risk firing on every navigation
    }
    trackFunnelEvent("landing", { section: sectionForPath(pathname) });
  }, [analytics, pathname]);

  return null;
}
