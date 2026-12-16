"use client";

import { useConsent } from "@/app/lib/consent/useConsent";

// Reopens the CookieConsent sheet (Story 5.7, AC6). Focus returns here when the sheet closes.
export function ManageCookiesButton() {
  const { openPreferences } = useConsent();
  return (
    <button
      type="button"
      data-manage-cookies
      onClick={(event) => openPreferences(event.currentTarget)}
      className="text-text-muted hover:text-text text-body-sm min-h-[44px] px-1 underline-offset-2 transition-colors hover:underline"
    >
      Manage cookies
    </button>
  );
}
