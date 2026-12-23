"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";

import { Button } from "@/app/components/atomic/Button";

// Keeps the server-rendered ingest dashboard fresh (Story 6.2): `router.refresh()` every 30 s while
// the tab is visible, plus a manual Refresh button. No ingest data crosses this client boundary —
// it only re-requests the server component. The interval is cleared on unmount (React Strict Mode
// double-invokes effects in dev) and paused while the tab is hidden.

export const REFRESH_INTERVAL_MS = 30_000;

export function IngestAutoRefresh({ generatedAt }: { generatedAt: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const lastRefresh = useRef(0);
  // `generatedAt` at the moment the user clicked Refresh, or null. Only a USER-initiated refresh is
  // announced to screen readers; the 30 s background ticks must not interrupt them.
  const [announceFrom, setAnnounceFrom] = useState<string | null>(null);

  useEffect(() => {
    lastRefresh.current = Date.now();
    const refresh = () => {
      lastRefresh.current = Date.now();
      startTransition(() => router.refresh());
    };
    const tick = () => {
      if (document.visibilityState === "visible") refresh();
    };
    const onVisibility = () => {
      if (
        document.visibilityState === "visible" &&
        Date.now() - lastRefresh.current >= REFRESH_INTERVAL_MS
      ) {
        refresh();
      }
    };
    const id = setInterval(tick, REFRESH_INTERVAL_MS);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [router]);

  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button
        type="button"
        variant="secondary"
        onClick={() => {
          lastRefresh.current = Date.now();
          setAnnounceFrom(generatedAt);
          startTransition(() => router.refresh());
        }}
      >
        Refresh
      </Button>
      {/* Visible status: deliberately NOT a live region (it changes every 30 s). */}
      <p className="text-text-muted font-mono text-xs">
        {pending ? "Refreshing…" : `Updated ${generatedAt.slice(11, 19)} UTC · refreshes every 30s`}
      </p>
      {/* Announced only after the user clicked Refresh: "Refreshing…" then "Updated …". */}
      <span role="status" aria-live="polite" className="sr-only">
        {announceFrom === null
          ? ""
          : announceFrom === generatedAt
            ? "Refreshing…"
            : `Updated ${generatedAt.slice(11, 19)} UTC`}
      </span>
    </div>
  );
}
