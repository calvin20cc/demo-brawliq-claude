"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";

import { Button } from "@/app/components/atomic/Button";
import type { ConsentChoices } from "@/app/lib/consent/consent";
import { useConsent } from "@/app/lib/consent/useConsent";

// CookieConsent (Story 5.7, UX-DR40) — a NON-BLOCKING bottom sheet: no overlay, no focus trap, no
// scroll lock, no autofocus on first visit, `aria-modal="false"`. Nothing renders until the client
// has read the consent cookie ("unknown" on the server and the first render), so returning
// visitors never see a flash and there is no hydration mismatch.
//
// Below `lg` it sits above the mobile BottomTabBar (--bottom-tab-bar-h + safe area, z-50 > the
// bar's z-40); toasts (sonner) still render above it. From `lg` it sits at the bottom edge.

export function CookieConsent() {
  const { status, analytics, marketing, preferencesOpen } = useConsent();
  const visible = status === "none" || preferencesOpen;
  if (!visible) return null;
  // Mounted only while visible, so the toggles re-initialise from the stored choices each time —
  // and keyed on the stored decision, so if it changes underneath us (another tab) the toggles
  // resync instead of letting Save overwrite a newer choice with stale ones.
  return <ConsentSheet key={`${status}-${analytics}-${marketing}`} />;
}

function ConsentSheet() {
  const { analytics, marketing, preferencesOpen, accept, closePreferences } = useConsent();
  const [choices, setChoices] = useState<ConsentChoices>({ analytics, marketing });
  const headingRef = useRef<HTMLHeadingElement>(null);
  const sheetRef = useRef<HTMLElement>(null);

  const id = useId();
  const headingId = `${id}-title`;
  const introId = `${id}-intro`;
  const essentialId = `${id}-essential`;
  const essentialNoteId = `${id}-essential-note`;
  const analyticsId = `${id}-analytics`;
  const marketingId = `${id}-marketing`;

  // Opened by the user ("Manage cookies"): move focus into the sheet. On a first visit we never
  // steal focus from the page. Focus returns to the opener on close (see ConsentProvider).
  useEffect(() => {
    if (preferencesOpen) headingRef.current?.focus();
  }, [preferencesOpen]);

  // The sheet is fixed, so publish its height: the layout adds it to the page padding and the toast
  // offset while it is visible (AC9 — it must never hide the last content or the footer).
  useEffect(() => {
    const el = sheetRef.current;
    if (!el) return;
    const root = document.documentElement;
    const publish = () => root.style.setProperty("--consent-sheet-h", `${el.offsetHeight}px`);
    publish();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(publish);
    observer?.observe(el);
    return () => {
      observer?.disconnect();
      root.style.setProperty("--consent-sheet-h", "0px");
    };
  }, []);

  // Escape closes a reopened sheet WITHOUT saving; on the first-visit sheet it is a no-op
  // (leaving it undecided keeps everything off). It must not hijack an Escape meant for another
  // overlay (cmdk), an IME composition, or one already handled: only act when focus is in the sheet
  // or nowhere in particular (<body>).
  useEffect(() => {
    if (!preferencesOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || event.isComposing) return;
      const active = document.activeElement;
      if (active && active !== document.body && !sheetRef.current?.contains(active)) return;
      closePreferences();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [preferencesOpen, closePreferences]);

  return (
    <section
      ref={sheetRef}
      role="dialog"
      aria-modal="false"
      aria-labelledby={headingId}
      aria-describedby={introId}
      data-testid="cookie-consent"
      className="border-border bg-surface fixed inset-x-0 bottom-[calc(var(--bottom-tab-bar-h)+env(safe-area-inset-bottom))] z-50 border-t shadow-lg lg:bottom-0"
    >
      <div className="mx-auto flex max-h-[calc(100dvh-var(--bottom-tab-bar-h)-5rem)] max-w-screen-xl lg:max-h-[calc(100dvh-5rem)] flex-col gap-4 overflow-y-auto px-4 py-4">
        <div className="flex flex-col gap-1">
          <h2
            id={headingId}
            ref={headingRef}
            tabIndex={-1}
            className="font-display text-h3 text-text outline-offset-4"
          >
            Cookie preferences
          </h2>
          <p id={introId} className="text-text-muted text-body-sm">
            We use cookies to keep you signed in and to understand how BrawlIQ is used. Everything
            except the essentials is off until you choose.{" "}
            <Link
              href="/privacy#cookies"
              className="text-brand-gold underline-offset-2 hover:underline"
            >
              Read our cookie policy
            </Link>
            .
          </p>
        </div>

        <ul role="list" className="flex flex-col gap-1">
          <li>
            <label
              htmlFor={essentialId}
              className="flex min-h-[44px] items-center justify-between gap-4"
            >
              <span className="flex flex-col">
                <span className="text-text text-body font-medium">Essential</span>
                <span id={essentialNoteId} className="text-text-muted text-body-sm">
                  Required for sign-in and security. Always on.
                </span>
              </span>
              <input
                id={essentialId}
                type="checkbox"
                role="switch"
                checked
                disabled
                aria-describedby={essentialNoteId}
                className="h-5 w-5 shrink-0 accent-[var(--color-brand-gold)]"
              />
            </label>
          </li>
          <li>
            <label
              htmlFor={analyticsId}
              className="flex min-h-[44px] cursor-pointer items-center justify-between gap-4"
            >
              <span className="flex flex-col">
                <span className="text-text text-body font-medium">Analytics</span>
                <span className="text-text-muted text-body-sm">
                  Anonymous usage and error reports that help us improve the site.
                </span>
              </span>
              <input
                id={analyticsId}
                type="checkbox"
                role="switch"
                checked={choices.analytics}
                onChange={(e) => setChoices((c) => ({ ...c, analytics: e.target.checked }))}
                className="h-5 w-5 shrink-0 cursor-pointer accent-[var(--color-brand-gold)]"
              />
            </label>
          </li>
          <li>
            <label
              htmlFor={marketingId}
              className="flex min-h-[44px] cursor-pointer items-center justify-between gap-4"
            >
              <span className="flex flex-col">
                <span className="text-text text-body font-medium">Marketing</span>
                <span className="text-text-muted text-body-sm">
                  Personalised promotions. We don&apos;t use any yet.
                </span>
              </span>
              <input
                id={marketingId}
                type="checkbox"
                role="switch"
                checked={choices.marketing}
                onChange={(e) => setChoices((c) => ({ ...c, marketing: e.target.checked }))}
                className="h-5 w-5 shrink-0 cursor-pointer accent-[var(--color-brand-gold)]"
              />
            </label>
          </li>
        </ul>

        {/* Reject and Accept carry equal weight — declining is one click, never buried. */}
        <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
          <Button
            type="button"
            variant="primary"
            onClick={() => accept({ analytics: false, marketing: false })}
          >
            Reject non-essential
          </Button>
          <Button type="button" variant="secondary" onClick={() => accept(choices)}>
            Save choices
          </Button>
          <Button
            type="button"
            variant="primary"
            onClick={() => accept({ analytics: true, marketing: true })}
          >
            Accept all
          </Button>
        </div>
      </div>
    </section>
  );
}
