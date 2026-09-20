# Story 3.5: Build ShareableLinkCopy Component

Status: review

## Story

As a **fan finding a useful comparison**,
I want **a one-tap action that copies the comparison URL with toast confirmation**,
So that **I can share what I'm looking at without manually copying the address bar**.

## Acceptance Criteria

[Source: epics.md#Story-3.5]

1. **Given** the comparison page renders, **when** I tap the "Share" button (Secondary tier per UX-DR41), **then** the canonical comparison URL (including active filter params) is copied to the clipboard via `navigator.clipboard.writeText`.
2. **And** a Toast confirms "Comparison copied" using Sonner (UX-DR42) — non-blocking, `position="bottom-center"`, sentence-case, no exclamation point.
3. **And** if clipboard access fails (e.g., older browser, HTTP context), a fallback renders the URL in a `<input type="text" readOnly>` field that is auto-selected so the user can copy manually.
4. **And** the button renders in three UI states: Default ("Share"), Copied ("Copied" with a checkmark — resets to Default after 2 s), Error (shows the fallback text field; button is hidden).
5. **And** the "Share" button is rendered on the compare route — above the comparison view, right-aligned, via `CompareFilterController`.

## Scope Guardrails (read before coding)

**In scope (files to create or update):**
- `app/components/atomic/Button.tsx` — NEW (full UX-DR41 hierarchy: Primary / Secondary / Tertiary / Destructive variants; Default / Loading / Copied / Disabled states; no external library)
- `app/components/atomic/Button.test.tsx` — NEW
- `app/components/atomic/ShareableLinkCopy.tsx` — NEW (`"use client"`; clipboard + toast + fallback; uses `Button`)
- `app/components/atomic/ShareableLinkCopy.test.tsx` — NEW
- `app/layout.tsx` — UPDATE: add `<Toaster>` provider after `<TopNav />`
- `app/compare/[league]/[fighterA]/[fighterB]/CompareFilterController.tsx` — UPDATE: add `useSearchParams`, construct `shareUrl`, render `<ShareableLinkCopy url={shareUrl} />`
- `app/compare/[league]/[fighterA]/[fighterB]/CompareFilterController.test.tsx` — UPDATE: cover ShareableLinkCopy presence and URL construction
- `package.json` / `package-lock.json` — UPDATE: install `sonner` via `npm install sonner`

**Out of scope for 3.5:**
- "Compare with…" cross-link on fighter pages — Story 3.6
- Wiring SituationalSplits to real filtered data — Story 3.7
- Any other page (fighter page, event page) getting a share button — future stories
- `ShareableLinkCopy` used in the `"shared-link"` (read-only) variant of `ComparisonView` — not needed; the compare route always renders `"interactive"` variant

## Tasks / Subtasks

- [x] **Task 0: Install sonner**
  - [x] 0.1 Run `npm install sonner` and verify `sonner` appears in `package.json` dependencies. → sonner@2.0.7 installed.

- [x] **Task 1: Read required code before writing any code** (all ACs)
  - [x] 1.1 Read `app/layout.tsx` in full.
  - [x] 1.2 Read `app/components/atomic/` directory — confirmed `cn`, Tailwind v4 class names, test patterns.
  - [x] 1.3 Read `app/compare/[league]/[fighterA]/[fighterB]/CompareFilterController.tsx` in full.
  - [x] 1.4 Read `app/compare/[league]/[fighterA]/[fighterB]/CompareFilterController.test.tsx` in full.
  - [x] 1.5 Decision: use props instead of `useSearchParams` — avoids Suspense boundary concern entirely.

- [x] **Task 2: Build `Button` component** (AC 4 — button states)
  - [x] 2.1 Created `app/components/atomic/Button.tsx`. Full UX-DR41 hierarchy with Tailwind v4 class names.
  - [x] 2.2 Created `app/components/atomic/Button.test.tsx`. 13 tests pass.

- [x] **Task 3: Build `ShareableLinkCopy` component** (ACs 1–4)
  - [x] 3.1 Created `app/components/atomic/ShareableLinkCopy.tsx`. idle/copying/copied/error state machine.
  - [x] 3.2 Created `app/components/atomic/ShareableLinkCopy.test.tsx`. 11 tests pass.

- [x] **Task 4: Add Toaster to layout** (AC 2)
  - [x] 4.1 Updated `app/layout.tsx`: added `<Toaster position="bottom-center" theme="dark" />` after `<TopNav />`.
  - [x] 4.2 `theme="dark"` set — matches brand default (dark is the primary mode).

- [x] **Task 5: Wire `ShareableLinkCopy` into the compare route** (AC 5)
  - [x] 5.1 Updated `CompareFilterController.tsx`: shareUrl constructed from props (no `useSearchParams`); `<ShareableLinkCopy url={shareUrl} />` rendered above template, right-aligned.
  - [x] 5.2 Updated `CompareFilterController.test.tsx`: added 2 new tests (share button presence, filter params in URL); fixed "all buttons aria-pressed" assertion to exclude non-chip buttons.

- [x] **Task 6: Validate** (all ACs)
  - [x] 6.1 `npm test` — 482/482 tests pass (38 test files; +26 new tests).
  - [x] 6.2 `npm run lint` — 0 warnings, 0 errors.
  - [x] 6.3 `npm run typecheck` — 0 errors.
  - [x] 6.4 `npm run build` — green. Compare route: `◐ /compare/[league]/[fighterA]/[fighterB]` (Partial Prerender — correct).

## Dev Notes

### Button Component (`app/components/atomic/Button.tsx`)

No `"use client"` directive — Button is a pure-CSS wrapper; hooks live in the parent.

```tsx
import { cn } from "@/app/lib/utils/cn";
import type { ButtonHTMLAttributes, ReactNode } from "react";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "tertiary" | "destructive";
  isLoading?: boolean;
  children: ReactNode;
}

export function Button({
  variant = "primary",
  isLoading = false,
  disabled,
  className,
  children,
  ...rest
}: ButtonProps) {
  const isDisabled = disabled || isLoading;
  return (
    <button
      disabled={isDisabled}
      aria-disabled={isDisabled}
      aria-busy={isLoading}
      className={cn(
        // Base
        "inline-flex items-center justify-center gap-2 rounded-md text-sm font-medium",
        "min-h-[44px] min-w-[44px] px-4 py-2 transition-colors",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--gold)]",
        "disabled:pointer-events-none disabled:opacity-50",
        // Variants
        variant === "primary" && "bg-[var(--gold)] text-[var(--ink)] hover:bg-[var(--gold)]/90",
        variant === "secondary" &&
          "border border-[var(--gold)] text-[var(--gold)] bg-transparent hover:bg-[var(--gold)]/10",
        variant === "tertiary" &&
          "text-[var(--gold)] bg-transparent underline-offset-2 hover:underline",
        variant === "destructive" &&
          "border border-[var(--danger)] text-[var(--danger)] bg-transparent hover:bg-[var(--danger)]/10",
        className,
      )}
      {...rest}
    >
      {isLoading ? (
        <>
          <span
            aria-hidden="true"
            className="motion-safe:animate-spin h-4 w-4 rounded-full border-2 border-current border-t-transparent"
          />
          <span className="sr-only">Loading</span>
        </>
      ) : (
        children
      )}
    </button>
  );
}
```

**CSS token check:** Look at `app/globals.css` or `tailwind.config.*` to confirm the actual token names for gold, ink, danger, and bg before writing — they may differ slightly (e.g. `--color-gold`, `--brand-gold`). Read the file; don't guess.

### Button Tests (`app/components/atomic/Button.test.tsx`)

Cover: default renders children, `isLoading` shows spinner + hides children from AT (sr-only), `disabled` sets `aria-disabled`, variant class names applied, `onClick` fires when not disabled, does not fire when disabled.

Use `screen.getByRole("button")` as the query. Do not snapshot-test class strings — assert on `aria-*` attributes and visible text.

### ShareableLinkCopy Implementation (`app/components/atomic/ShareableLinkCopy.tsx`)

```tsx
"use client";

import { useState, useRef } from "react";
import { toast } from "sonner";
import { Button } from "@/app/components/atomic/Button";

export interface ShareableLinkCopyProps {
  /** Full URL to copy (including origin + pathname + search params). */
  url: string;
  /** Button label. Defaults to "Share". */
  label?: string;
}

type CopyState = "idle" | "copying" | "copied" | "error";

export function ShareableLinkCopy({ url, label = "Share" }: ShareableLinkCopyProps) {
  const [state, setCopyState] = useState<CopyState>("idle");
  const inputRef = useRef<HTMLInputElement>(null);

  async function handleCopy() {
    if (state === "copying") return;
    setCopyState("copying");
    try {
      await navigator.clipboard.writeText(url);
      setCopyState("copied");
      toast("Comparison copied");
      setTimeout(() => setCopyState("idle"), 2000);
    } catch {
      setCopyState("error");
      // Auto-select the fallback input for instant copy
      setTimeout(() => {
        inputRef.current?.select();
      }, 0);
    }
  }

  if (state === "error") {
    return (
      <div className="flex flex-col gap-1">
        <p className="text-xs text-[var(--text-muted)]">Copy this link:</p>
        <input
          ref={inputRef}
          type="text"
          readOnly
          value={url}
          aria-label="Shareable comparison URL"
          className="w-full rounded border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-xs text-[var(--text)] focus:outline-none focus:ring-1 focus:ring-[var(--gold)]"
          onFocus={(e) => e.target.select()}
        />
      </div>
    );
  }

  return (
    <Button
      variant="secondary"
      isLoading={state === "copying"}
      onClick={handleCopy}
      aria-label={state === "copied" ? "Link copied" : label}
    >
      {state === "copied" ? (
        <>
          {/* Checkmark icon — inline SVG, no library dependency */}
          <svg
            aria-hidden="true"
            width="14"
            height="14"
            viewBox="0 0 14 14"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <polyline points="2,7 6,11 12,3" />
          </svg>
          Copied
        </>
      ) : (
        <>
          {/* Link icon — inline SVG */}
          <svg
            aria-hidden="true"
            width="14"
            height="14"
            viewBox="0 0 14 14"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M5.5 8.5a3.5 3.5 0 0 0 5 0l2-2a3.5 3.5 0 0 0-5-5L6 3" />
            <path d="M8.5 5.5a3.5 3.5 0 0 0-5 0l-2 2a3.5 3.5 0 0 0 5 5L8 11" />
          </svg>
          {label}
        </>
      )}
    </Button>
  );
}
```

**Token check:** Confirm actual CSS variable names for `--text-muted`, `--border`, `--surface`, `--text` before writing — read `app/globals.css` first.

### ShareableLinkCopy Tests (`app/components/atomic/ShareableLinkCopy.test.tsx`)

Mocking strategy:
```typescript
// Must appear before any component imports (hoisting)
vi.mock("sonner", () => ({ toast: vi.fn() }));

// Mock clipboard API — JSDOM does not implement navigator.clipboard
Object.defineProperty(navigator, "clipboard", {
  value: { writeText: vi.fn() },
  configurable: true,
});
```

Test cases to cover:
1. Renders "Share" button in idle state.
2. Calls `navigator.clipboard.writeText(url)` with the correct URL on click.
3. Transitions to "Copied" state and fires `toast("Comparison copied")` on success.
4. "Copied" label resets to "Share" after 2 s (use `vi.useFakeTimers()` + `vi.advanceTimersByTime(2000)`).
5. Shows fallback text input (not button) when clipboard throws.
6. Fallback input has `readOnly` and displays the URL.
7. Does not fire a second copy while `state === "copying"` (rapid double-click guard).

Use `await userEvent.click(...)` for click events that trigger async handlers. Wrap `act(...)` around timer advances.

```typescript
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi, describe, it, expect, beforeEach, afterEach } from "vitest";
import { toast } from "sonner";
import { ShareableLinkCopy } from "./ShareableLinkCopy";

vi.mock("sonner", () => ({ toast: vi.fn() }));
```

### CompareFilterController Update (`app/compare/[league]/[fighterA]/[fighterB]/CompareFilterController.tsx`)

**What to add:**
1. Import `useSearchParams` from `"next/navigation"` (already imports `useRouter`, `usePathname`).
2. Construct `shareUrl`:
   ```tsx
   const searchParams = useSearchParams();
   const qs = searchParams.toString();
   const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "";
   const shareUrl = `${siteUrl}${pathname}${qs ? `?${qs}` : ""}`;
   ```
3. Import and render `ShareableLinkCopy`:
   ```tsx
   import { ShareableLinkCopy } from "@/app/components/atomic/ShareableLinkCopy";
   ```
4. Render above `<ComparisonViewTemplate>`:
   ```tsx
   return (
     <>
       <div className="mx-auto w-full max-w-4xl px-4 pt-6 flex justify-end">
         <ShareableLinkCopy url={shareUrl} />
       </div>
       <ComparisonViewTemplate ... />
     </>
   );
   ```

**`useSearchParams` and Suspense:** `useSearchParams()` requires a `<Suspense>` boundary around the component that calls it when that component is not itself wrapped in a Suspense-compatible boundary. In the current architecture, `CompareFilterController` is already rendered inside `page.tsx` which is a Server Component — the page itself provides the Suspense boundary via the `loading.tsx` fallback. However, to be safe and correct per Next.js docs: if the build warns about missing Suspense boundary, wrap the `<CompareFilterController>` usage in `page.tsx` with `<Suspense fallback={...}>`. Check the build output carefully.

**Mock for tests:**
```typescript
const mockSearchParams = new URLSearchParams();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn() }),
  usePathname: () => "/compare/ufc/ilia-topuria/max-holloway",
  useSearchParams: () => mockSearchParams,
}));
```

### Sonner: Dark Mode Integration

Sonner's `<Toaster>` accepts a `theme` prop. Since BrawlIQ defaults to dark and uses `next-themes`:

```tsx
// app/layout.tsx — inside ThemeProvider, after TopNav
<Toaster position="bottom-center" theme="dark" />
```

If `next-themes` is later set up to toggle theme, update to `theme="system"` at that point. For now, hardcode `"dark"` to match the project default.

**Toaster position inside ThemeProvider:** `ThemeProvider` wraps the entire body. `Toaster` must be a descendant (or sibling) of it to pick up CSS variables. Placing it inside `ThemeProvider` is correct.

### Previous Story Learnings (3.3 + 3.4)

- `vi.mock(...)` must appear **before** component imports — JS module hoisting requires it.
- All skeleton/pulse elements: `aria-hidden="true"` on root, `motion-safe:animate-pulse` (NFR-A5).
- `cn` import path: `import { cn } from "@/app/lib/utils/cn"`.
- ESLint `no-unused-vars` fires on underscore-prefixed callback params — drop them entirely.
- `import type { ... }` from client modules is safe in server modules (erased at compile time).
- Module-level `new Date()` is forbidden in server components — never put it outside a function body.
- `useTransition` isPending should be passed as `isLoading` to child components (existing pattern — follow it).
- `useSearchParams` was not previously used in `CompareFilterController` — verify it doesn't need an additional Suspense wrapper after adding it.

### State Machine Diagram

```
idle  ──[click]──►  copying  ──[writeText resolves]──►  copied  ──[2 s]──►  idle
                          │
                          └──[writeText rejects]──►  error
                                                      (static — user must reload or manually use input)
```

No way to exit `error` state within the component. User can refresh the page to reset.

### CSS Token Verification Checklist

Before using any CSS variable, verify it exists in `app/globals.css`:
- `--gold` (or confirm the exact name)
- `--ink` (dark text color)
- `--danger` (rust/error color)
- `--text-muted`
- `--border`
- `--surface`

Read the file — do not guess token names.

## Dev Agent Record

### Agent Model

claude-sonnet-4-6

### Debug Log

| # | Issue | Resolution |
|---|-------|------------|
| 1 | `vi.useFakeTimers()` in `beforeEach` caused `waitFor` timeouts — fake timers intercept `setTimeout` used internally by `waitFor` | Moved fake timers to only the specific test that needs them, using `shouldAdvanceTime: true` option |
| 2 | ESLint warning: unused `jsx-a11y/no-autofocus` disable comment (rule not triggered by `autoFocus` on `<input>`) | Removed the eslint-disable comment; `autoFocus` on the fallback input is not flagged by the project's ESLint config |
| 3 | `useSearchParams()` in `CompareFilterController` would require a `<Suspense>` boundary | Avoided `useSearchParams` entirely — constructed `shareUrl` from already-available props (`initialStance`, `initialRound`, `preservedParams`, `pathname`) |

### Completion Notes

Implemented all 8 files across 6 tasks. Key decisions:
- **No `useSearchParams`**: share URL constructed from props already passed by `page.tsx` — zero Suspense complexity added.
- **`Button` component**: no `"use client"` directive; purely CSS-driven; aria-busy on loading state; native `disabled` attribute for accessibility.
- **`ShareableLinkCopy` state machine**: idle → copying → copied → idle (2 s reset); idle → copying → error (static). `toast("Comparison copied")` fires only on success.
- **Double-click guard**: `if (state === "copying") return` prevents double-submission.
- **Toaster**: `theme="dark"` hardcoded — matches brand default. Can be made dynamic when `next-themes` toggle is wired (future story).
- **Controller test fix**: "no chips active" assertion now filters to buttons with `aria-pressed` attribute, excluding the new Share button.
- Gates: 482/482 tests / lint clean / typecheck clean / build green (`◐` compare route preserved).

## File List

- `app/components/atomic/Button.tsx` — NEW
- `app/components/atomic/Button.test.tsx` — NEW
- `app/components/atomic/ShareableLinkCopy.tsx` — NEW
- `app/components/atomic/ShareableLinkCopy.test.tsx` — NEW
- `app/layout.tsx` — UPDATE: add `<Toaster>`
- `app/compare/[league]/[fighterA]/[fighterB]/CompareFilterController.tsx` — UPDATE: add `useSearchParams`, `shareUrl`, `<ShareableLinkCopy>`
- `app/compare/[league]/[fighterA]/[fighterB]/CompareFilterController.test.tsx` — UPDATE: cover share button presence

## Change Log

| Date | Change |
|------|--------|
| 2026-07-16 | Story created (backlog → ready-for-dev) |
| 2026-07-16 | Story implemented (ready-for-dev → review) — 8 files, 482/482 tests green |
