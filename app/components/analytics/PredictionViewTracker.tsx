"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";

import { trackFunnelEvent } from "@/app/lib/analytics/events";
import { hasConsent, subscribe } from "@/app/lib/consent/store";

export interface PredictionViewTrackerProps {
  /** Whether the model was confident in this prediction (the only property sent). */
  confident: boolean;
}

// Funnel step 2 (Story 5.10): `prediction_view` — the fight page's prediction was at least half
// visible. Renders a `hidden` marker (display:none: no layout, no SEO/visible output change) and
// observes the element RIGHT BEFORE it, so it is placed immediately after the prediction. Fires once
// per mount. The observer only runs while analytics consent is granted, so a visitor who accepts
// while already looking at the prediction is still counted (the observer starts then); without
// IntersectionObserver or consent it does nothing.
export function PredictionViewTracker({ confident }: PredictionViewTrackerProps) {
  const marker = useRef<HTMLSpanElement>(null);
  // Straight from the consent store (no <ConsentProvider> needed, so the fight template renders anywhere).
  const analytics = useSyncExternalStore(
    subscribe,
    () => hasConsent("analytics"),
    () => false
  );

  useEffect(() => {
    if (!analytics) return;
    const target = marker.current?.previousElementSibling;
    if (!target || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          observer.disconnect();
          trackFunnelEvent("prediction_view", { confident });
        }
      },
      { threshold: 0.5 }
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [analytics, confident]);

  return <span ref={marker} hidden aria-hidden="true" />;
}
