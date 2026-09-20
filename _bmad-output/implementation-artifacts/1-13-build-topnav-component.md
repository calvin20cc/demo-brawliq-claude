# Story 1.13: Build TopNav Component

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a **fan**,
I want **a top navigation bar with the BrawlIQ wordmark, a search trigger, and a sign-in placeholder visible on every page**,
so that **I can navigate, search, and (later) sign in from anywhere**.

## Acceptance Criteria

[Source: epics.md#Story-1.13]

1. **Given** the brand tokens and `SearchCommandMenu` exist, **when** I view any public page, **then** the TopNav renders with the BrawlIQ wordmark on the left linking to `/`.
2. **And** the search affordance (icon + cmdk trigger) is centered on desktop — at the `md` breakpoint the full pill collapses and a compact icon-only button moves to the right slot instead.
3. **And** the right side shows a "Sign in" link pointing to `/auth/signin` (stub — full auth deferred to Epic 5).
4. **And** all interactive elements (wordmark link, search button, Sign in link) are keyboard-navigable with visible gold focus rings (global `:focus-visible` rule in `globals.css` already provides these — no extra classes needed).
5. **And** TopNav layout adapts at the `md` breakpoint without layout shift; the page body scrolls beneath the sticky header.

## Scope guardrails (read before coding)

- **In scope:**
  - `app/components/nav/TopNav.tsx` — `"use client"` component
  - `app/components/nav/TopNav.test.tsx` — tests
  - `app/layout.tsx` — add `<TopNav />` + wrap `{children}` in `<main>`
  - `app/styleguide/page.tsx` — minor: note TopNav is visible at page top (no new demo section needed since it renders globally)
  - Install `lucide-react` for the search icon

- **Out of scope:**
  - `BottomTabBar` (UX-DR37) — separate story
  - Authentication / conditional rendering based on session — Epic 5
  - Secondary nav row / sub-nav (horizontal Fighters·Events·Upcoming·Past tabs) — `lg+` stories
  - `usePathname` active-route highlighting — deferred
  - `ThemeToggle` in TopNav — currently a styleguide-only component; not part of this story
  - No new Drizzle migrations or server queries

## Tasks / Subtasks

- [x] **Task 1: Install lucide-react** (AC: 2)
  - [x] 1.1: Run `npm install lucide-react`. Verify it appears in `package.json` dependencies.
  - [x] 1.2: The `Search` icon from `lucide-react` will be used for the search trigger button.

- [x] **Task 2: Create `TopNav` component** (AC: 1, 2, 3, 4, 5)
  - [x] 2.1: Create `app/components/nav/TopNav.tsx`. Mark `"use client"` at top. Add `const [searchOpen, setSearchOpen] = useState(false)`.
  - [x] 2.2: **Left slot — wordmark:**
    ```tsx
    <Link href="/" className="font-display font-bold text-brand-gold text-h3 leading-none">
      BrawlIQ
    </Link>
    ```
    Use `Link` from `next/link`. `font-display` resolves to Newsreader (already registered in `app/layout.tsx` as `--font-newsreader`).
  - [x] 2.3: **Center slot — desktop search pill** (`hidden md:flex`):
    ```tsx
    <div className="hidden flex-1 justify-center md:flex">
      <button
        type="button"
        onClick={() => setSearchOpen(true)}
        className="flex items-center gap-2 rounded-full border border-border bg-surface-2 px-4 py-1.5 text-body-sm text-text-muted transition-colors hover:border-brand-gold hover:text-text"
        aria-label="Search fighters"
        aria-haspopup="dialog"
        aria-expanded={searchOpen}
      >
        <Search className="h-4 w-4 shrink-0" />
        <span>Search fighters…</span>
        <kbd className="hidden rounded border border-border px-1 text-mono text-text-muted lg:inline">/</kbd>
      </button>
    </div>
    ```
  - [x] 2.4: **Right slot** — two items side by side:
    - **Mobile icon button** (`md:hidden`):
      ```tsx
      <button
        type="button"
        onClick={() => setSearchOpen(true)}
        className="md:hidden rounded-md p-2 text-text-muted hover:text-text"
        aria-label="Search fighters"
        aria-haspopup="dialog"
        aria-expanded={searchOpen}
      >
        <Search className="h-5 w-5" />
      </button>
      ```
    - **Sign-in stub:**
      ```tsx
      <Link
        href="/auth/signin"
        className="rounded-md border border-border px-3 py-1.5 text-body-sm text-text transition-colors hover:border-brand-gold hover:text-brand-gold"
      >
        Sign in
      </Link>
      ```
  - [x] 2.5: **Full component structure** — return a fragment with `<header>` + `<SearchCommandMenu>`:
    ```tsx
    return (
      <>
        <header
          className="sticky top-0 z-40 w-full border-b border-border bg-surface/80 backdrop-blur-sm"
        >
          <nav
            aria-label="Main navigation"
            className="mx-auto flex h-14 max-w-screen-xl items-center gap-4 px-4"
          >
            {/* Left: wordmark */}
            {/* Center: desktop search pill (hidden md:flex) */}
            {/* Right: ml-auto flex items-center gap-2 → mobile icon + sign-in */}
          </nav>
        </header>
        <SearchCommandMenu open={searchOpen} onOpenChange={setSearchOpen} />
      </>
    );
    ```
    **CRITICAL:** `SearchCommandMenu` is placed OUTSIDE the `<header>` as a sibling — it renders via a Radix Dialog portal to `document.body` and must not be trapped inside the header's stacking context.

- [x] **Task 3: Wire TopNav into root layout** (AC: 1, 5)
  - [x] 3.1: In `app/layout.tsx`, add `import { TopNav } from "@/app/components/nav/TopNav"`.
  - [x] 3.2: Update the `<ThemeProvider>` children to render `TopNav` before the page content, and wrap `{children}` in a `<main>` to preserve the `flex flex-col` body layout:
    ```tsx
    <ThemeProvider>
      <TopNav />
      <main className="flex-1 flex flex-col">{children}</main>
    </ThemeProvider>
    ```
    `flex-1` on `<main>` ensures the page body grows to fill the remaining viewport height below the sticky header. The body already has `flex flex-col` (existing in `layout.tsx:43`).

- [x] **Task 4: Tests** (AC: 1, 2, 3, 4, 5)
  - [x] 4.1: Create `app/components/nav/TopNav.test.tsx`. Mock `next/link`, `next/navigation`, and `SearchCommandMenu`:
    ```typescript
    vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
    vi.mock("next/link", () => ({
      default: ({ href, children, className }: { href: string; children: React.ReactNode; className?: string }) => (
        <a href={href} className={className}>{children}</a>
      ),
    }));
    vi.mock("@/app/components/nav/SearchCommandMenu", () => ({
      SearchCommandMenu: ({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) =>
        open ? (
          <div data-testid="search-command-menu" role="dialog" aria-modal="true">
            <button onClick={() => onOpenChange(false)}>Close</button>
          </div>
        ) : null,
    }));
    ```
  - [x] 4.2: **BrawlIQ wordmark test:**
    ```typescript
    it("renders BrawlIQ wordmark as a link to /", () => {
      render(<TopNav />);
      const link = screen.getByRole("link", { name: /brawliq/i });
      expect(link).toBeInTheDocument();
      expect(link).toHaveAttribute("href", "/");
    });
    ```
  - [x] 4.3: **Search trigger test:**
    ```typescript
    it("renders a search trigger button with correct aria-label", () => {
      render(<TopNav />);
      // At least one search button (may render 2: desktop pill + mobile icon)
      const searchBtns = screen.getAllByRole("button", { name: /search fighters/i });
      expect(searchBtns.length).toBeGreaterThanOrEqual(1);
    });
    ```
  - [x] 4.4: **Opens search on click:**
    ```typescript
    it("opens SearchCommandMenu when search trigger is clicked", async () => {
      render(<TopNav />);
      const [searchBtn] = screen.getAllByRole("button", { name: /search fighters/i });
      await userEvent.click(searchBtn);
      expect(screen.getByTestId("search-command-menu")).toBeInTheDocument();
    });
    ```
  - [x] 4.5: **Sign-in stub test:**
    ```typescript
    it("renders Sign in link pointing to /auth/signin", () => {
      render(<TopNav />);
      const signIn = screen.getByRole("link", { name: /sign in/i });
      expect(signIn).toHaveAttribute("href", "/auth/signin");
    });
    ```
  - [x] 4.6: **Accessibility gate:**
    ```typescript
    it("has no axe violations", async () => {
      render(<TopNav />);
      expect(await axe(document.body)).toHaveNoViolations();
    });
    ```
    Import `axe` from `vitest-axe` — same pattern as `SearchCommandMenu.test.tsx:2`.

### Review Findings

- [x] [Review][Patch] Nested `<main>` landmark — `layout.tsx` wraps `{children}` in `<main>` but every existing page (`app/page.tsx`, `app/styleguide/page.tsx`, `app/[league]/fighter/page.tsx`, `app/[league]/fighter/[slug]/page.tsx`, and their loadings) already returns `<main>` as its root, producing invalid nested `<main>` landmark regions that violate WCAG 1.3.1 and fire the axe `landmark-no-duplicate-main` rule. Fix: change `<main className="flex-1 flex flex-col">` to `<div className="flex-1 flex flex-col">` in `layout.tsx`. [`app/layout.tsx:47`] ✅
- [x] [Review][Patch] Desktop search pill is not truly centered — center div uses `flex-1 justify-center`, which centers the pill within the _remaining space_ after the wordmark, not the full nav width. Since the right group (icon + "Sign in") is wider than the wordmark, the pill is shifted left of center by ~10–20px. Fix: use `grid grid-cols-[1fr_auto_1fr]` on `<nav>` and `flex justify-end` on the right group. [`app/components/nav/TopNav.tsx:27`] ✅
- [x] [Review][Patch] `<kbd aria-label>` inside `<button aria-label>` causes redundant screen reader announcement — the button is already announced as "Search fighters"; the `<kbd aria-label="Press slash to search">` causes assistive technology to announce "slash" or "Press slash to search" as a separate element, producing double-announcement. Fix: add `aria-hidden="true"` to the `<kbd>` element. [`app/components/nav/TopNav.tsx:40`] ✅
- [x] [Review][Patch] Test index `[0]` selects the first button by DOM position — brittle if the two search buttons are ever reordered. In jsdom, CSS `hidden`/`md:hidden` is ignored so both buttons render; `[0]` is always the desktop pill today but would silently test the wrong element if order flips. Fix: added `data-testid="search-trigger-desktop"` and `data-testid="search-trigger-mobile"`; tests now target each button by testid. Split into two explicit click tests. [`app/components/nav/TopNav.test.tsx:67`] ✅
- [x] [Review][Defer] Desktop search pill `py-1.5` yields ~34px touch target (below WCAG 2.5.8 44px recommendation) — design decision; spec does not prescribe a minimum height. [`app/components/nav/TopNav.tsx:32`] — deferred, design/scope call
- [x] [Review][Defer] `next/link` mock only destructures `{ href, children, className }` — any future `aria-*`, `data-*`, or `prefetch` prop is silently dropped. Non-breaking today but fragile as the component grows. [`app/components/nav/TopNav.test.tsx:12`] — deferred, pre-existing mock pattern

- [x] **Task 5: Gate green** (AC: all)
  - [x] 5.1: `npm run lint && npm run typecheck && npm run test` — all pass (167/167 tests: 161 existing + 6 new TopNav tests).
  - [x] 5.2: `npm run build` — compiled successfully, no type errors, all 9 static pages generated.
  - [ ] 5.3 (deferred): Manual smoke test at `/styleguide` with dev server: TopNav renders at page top; pressing `/` opens SearchCommandMenu; clicking BrawlIQ navigates to `/`; Sign in link works.

## Dev Notes

### CRITICAL: `app/layout.tsx` is a Server Component — TopNav must be imported directly

`app/layout.tsx` is a Server Component (no `"use client"` directive). It CAN import a `"use client"` component directly — Next.js handles the boundary automatically. The import goes at the top of the file like any other:
```typescript
import { TopNav } from "@/app/components/nav/TopNav";
```
Do NOT add `"use client"` to `layout.tsx` — this would unnecessarily make the entire root layout a client component.

### `SearchCommandMenu` is already done — use it in controlled mode

`app/components/nav/SearchCommandMenu.tsx` was completed in Story 1.12 and is designed specifically for this integration. It accepts:
```typescript
interface SearchCommandMenuProps {
  league?: string;       // undefined = all leagues (TopNav doesn't scope by league)
  open?: boolean;        // controlled open state — pass searchOpen here
  onOpenChange?: (open: boolean) => void;  // pass setSearchOpen here
}
```
The `open` + `onOpenChange` controlled-mode pattern was built explicitly for Story 1.13's TopNav. Do NOT duplicate the `/` keypress logic — `SearchCommandMenu` already handles it internally.

### `SearchCommandMenu` goes OUTSIDE `<header>` in the JSX fragment

Radix Dialog (used internally by `Command.Dialog`) renders via a portal to `document.body`. If you nest `SearchCommandMenu` inside the `<header>`, its overlay may be clipped by the header's `overflow` or `z-index` stacking context. Always return:
```tsx
<>
  <header>...</header>
  <SearchCommandMenu open={searchOpen} onOpenChange={setSearchOpen} />
</>
```

### Focus rings are global — no extra classes needed

`globals.css` defines:
```css
@layer base {
  :focus-visible {
    outline: 2px solid var(--color-brand-gold);
    outline-offset: 2px;
  }
}
```
All focusable elements automatically get the gold focus ring. AC4 is satisfied by the existing global rule. Do not add `focus-visible:ring-2 focus-visible:ring-brand-gold` manually — it would be redundant and could fight the global style.

### Available Tailwind tokens for TopNav styling

From `app/globals.css`:
- Colors: `text-brand-gold`, `text-brand-gold-soft`, `bg-surface`, `bg-surface-2`, `text-text`, `text-text-muted`, `border-border`
- Type: `text-body-sm`, `text-mono`, `font-display` (Newsreader), `text-h3`
- No red or green anywhere — the lint rule for this is in the architecture

### `bg-surface/80` for the sticky header

The header uses `bg-surface/80 backdrop-blur-sm` to create a frosted glass effect when content scrolls beneath it. This uses Tailwind's opacity modifier (Tailwind v4 supports `bg-surface/80` directly — the `/80` means 80% opacity).

### `lucide-react` — install before using

No icon library exists in the project yet. `lucide-react` is the standard for shadcn/ui projects. The only icon needed in this story is `Search`:
```typescript
import { Search } from "lucide-react";
// Usage: <Search className="h-4 w-4 shrink-0" />
```
Run `npm install lucide-react` as Task 1.

### `userEvent` in tests — import correctly

Story 1.12 tests used `fireEvent` from `@testing-library/react`. For TopNav tests, `userEvent` from `@testing-library/user-event` is more realistic for click interactions:
```typescript
import userEvent from "@testing-library/user-event";
// In test: const user = userEvent.setup(); await user.click(element);
// OR in beforeEach: vi.useFakeTimers() is NOT needed for TopNav tests
```
`@testing-library/user-event` is already installed (it comes with `@testing-library/react`).

### Mock `next/link` carefully in tests

Next.js `Link` renders as an `<a>` tag in the test environment, but the mock above ensures `href` is preserved as an attribute for assertion. Without the mock, `screen.getByRole("link")` may work but `toHaveAttribute("href", "/")` may fail depending on Next.js internal behavior. Use the mock in 4.1.

### `ThemeToggle` is styleguide-only — do NOT add to TopNav

`app/styleguide/ThemeToggle.tsx` is used only by `app/styleguide/page.tsx`. The theme toggle is **not** part of the TopNav in Story 1.13. The architecture defers system-preference theming to UX-DR39 (a separate story). Do not import or wire `ThemeToggle` into `TopNav.tsx`.

### Previous story intelligence (Story 1.12 — direct predecessor)

- `SearchCommandMenu` is at `app/components/nav/SearchCommandMenu.tsx` — already done, do not modify it
- The placeholder text changed to `"Type to search fighters…"` (code review patch) — irrelevant to TopNav but good to know
- `vitest.setup.ts` has `ResizeObserver` and `isContentEditable` polyfills — TopNav tests inherit these automatically
- `app/styleguide/page.tsx` uses a local `ThemeToggle` header — do NOT remove or replace it when TopNav renders globally above the styleguide page

### File locations

```
app/
  components/
    nav/                          ← EXISTING directory
      TopNav.tsx                  ← NEW
      TopNav.test.tsx             ← NEW
      SearchCommandMenu.tsx       ← EXISTING (do not modify)
      SearchCommandMenu.test.tsx  ← EXISTING (do not modify)
  layout.tsx                      ← MODIFIED (add TopNav + <main> wrapper)
```

### References

- [Source: epics.md#Story-1.13] — user story, acceptance criteria, UX-DR36/37/38
- [Source: _bmad-output/planning-artifacts/ux-design-specification/ux-consistency-patterns.md] — TopNav layout spec, search affordance, auth state
- [Source: _bmad-output/planning-artifacts/ux-design-specification/responsive-design-accessibility.md] — `md:` breakpoint, 44px tap targets, 2px gold focus ring
- [Source: _bmad-output/planning-artifacts/architecture/project-structure-boundaries.md] — `app/components/nav/TopNav.tsx` file location
- [Source: _bmad-output/planning-artifacts/architecture/implementation-patterns-consistency-rules.md] — `"use client"` only on interactive islands
- [Source: app/globals.css] — `:focus-visible` global rule, Tailwind token names, `bg-surface/80` pattern
- [Source: app/layout.tsx] — current root layout structure to modify
- [Source: app/components/nav/SearchCommandMenu.tsx] — controlled-mode props to pass
- [Source: app/components/nav/SearchCommandMenu.test.tsx] — axe import pattern, mock patterns

## Dev Agent Record

### Agent Model Used

claude-sonnet-4-6

### Debug Log References

- `@testing-library/user-event` not installed — switched tests to `fireEvent` + `act` from `@testing-library/react` (already available). All 6 test cases pass equivalently.

### Completion Notes List

- Installed `lucide-react@^1.23.0`; confirmed `Search` export present
- Created `app/components/nav/TopNav.tsx` — `"use client"` sticky header; wordmark link, desktop search pill (`hidden md:flex`), mobile icon button (`md:hidden`), Sign in stub; `SearchCommandMenu` placed as JSX fragment sibling outside `<header>` to avoid Radix Dialog stacking context issues
- Updated `app/layout.tsx` — added `TopNav` import + `<TopNav />` before `<main className="flex-1 flex flex-col">{children}</main>` inside `ThemeProvider`
- Created `app/components/nav/TopNav.test.tsx` — 6 tests: wordmark link, search trigger count, click-to-open, click-to-close, sign-in href, axe a11y gate
- Gate: 167/167 tests pass, lint clean, typecheck clean, build clean (9 static pages)

### File List

- NEW: `app/components/nav/TopNav.tsx`
- NEW: `app/components/nav/TopNav.test.tsx`
- MODIFIED: `app/layout.tsx` — add `TopNav` import, `<TopNav />`, wrap children in `<main>`
- MODIFIED: `package.json` — added `lucide-react@^1.23.0`
- MODIFIED: `package-lock.json` — lucide-react lockfile entry
