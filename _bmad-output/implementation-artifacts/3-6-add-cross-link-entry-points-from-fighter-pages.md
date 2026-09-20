# Story 3.6: Add Cross-Link Entry Points from Fighter Pages

Status: done (review complete 2026-07-16)

## Story

As a **fan on a fighter's page**,
I want **a "Compare with…" affordance that lets me pick a second fighter**,
So that **I can enter the comparison flow without manually constructing the URL** (Journey 2 mechanics — UX-DR50).

## Acceptance Criteria

[Source: epics.md#Story-3.6]

1. **Given** the comparison route exists (Story 3.4) and the fighter search works (Stories 1.12/2.5), **when** I tap the "Compare with…" Primary button on any fighter page, **then** a cmdk-style picker overlay opens with a fighter search input.
2. **And** selecting a second fighter navigates to `/compare/[league]/[currentFighter]/[selectedFighter]` with slugs in alphabetical order (matching the compare route's canonical URL).
3. **And** the picker excludes the current fighter from results.
4. **And** the action is keyboard-accessible — button reachable via Tab, overlay dismissible via Escape, list navigable via arrow keys.

## Scope Guardrails (read before coding)

**In scope (files to create or update):**
- `app/components/atomic/CompareWithPicker.tsx` — NEW (`"use client"`): "Compare with…" button + cmdk-style picker dialog
- `app/components/atomic/CompareWithPicker.test.tsx` — NEW
- `app/components/templates/FighterPageTemplate.tsx` — UPDATE: add `league: string` prop, render `<CompareWithPicker>` in Hero section
- `app/components/templates/FighterPageTemplate.test.tsx` — UPDATE: add `league="ufc"` to all existing renders; add compare button test
- `app/[league]/fighter/[slug]/page.tsx` — UPDATE: pass `league` from URL params to `<FighterPageTemplate>`

**Out of scope for 3.6:**
- Story 3.7: wiring SituationalSplits to real data on comparison pages
- Building a full shadcn-style Sheet/Popover component library — use a single responsive dialog overlay (same approach as `SearchCommandMenu`)
- Adding compare entry points from the fighter directory grid cards — future story
- Adding compare entry points from fight/event pages — future story

## Tasks / Subtasks

- [x] **Task 1: Read all files being modified before writing any code** (all ACs)
  - [x] 1.1 Read `app/components/templates/FighterPageTemplate.tsx` in full.
  - [x] 1.2 Read `app/components/templates/FighterPageTemplate.test.tsx` in full.
  - [x] 1.3 Read `app/[league]/fighter/[slug]/page.tsx` in full.
  - [x] 1.4 Read `app/components/nav/SearchCommandMenu.tsx` in full — pattern to follow for fetch/debounce/cmdk wiring.
  - [x] 1.5 Read `app/api/search/suggestions/route.ts` — understand the response shape.
  - [x] 1.6 Read `app/components/atomic/Button.tsx` — already built (Story 3.5); import it, do not recreate.

- [x] **Task 2: Build `CompareWithPicker` component** (ACs 1–4)
  - [x] 2.1 Create `app/components/atomic/CompareWithPicker.tsx`.
  - [x] 2.2 Create `app/components/atomic/CompareWithPicker.test.tsx`.

- [x] **Task 3: Update `FighterPageTemplate`** (AC 1)
  - [x] 3.1 Add `league: string` to `FighterPageTemplateProps` (required — no default).
  - [x] 3.2 Thread `league` and `fighter.slug` into the `Hero` sub-component.
  - [x] 3.3 Render `<CompareWithPicker league={league} fighterSlug={fighter.slug} />` inside the Hero `<section>`.

- [x] **Task 4: Update fighter `page.tsx`** (AC 1)
  - [x] 4.1 Pass `league` (already destructured from `await params`) to `<FighterPageTemplate league={league}>`.

- [x] **Task 5: Validate** (all ACs)
  - [x] 5.1 `npm test` — 499 tests pass (39 test files).
  - [x] 5.2 `npm run lint` — 0 warnings, 0 errors.
  - [x] 5.3 `npm run typecheck` — 0 errors.
  - [x] 5.4 `npm run build` — green; fighter page route preserves PPR render mode.

### Review Findings

- [x] [Review][Patch] Trailing-slash href → empty `selectedSlug` → malformed compare URL [app/components/atomic/CompareWithPicker.tsx:handleSelect]
- [x] [Review][Patch] Stale results not cleared on re-search — old list flashes for 300ms on clear-and-retype [app/components/atomic/CompareWithPicker.tsx:useEffect]
- [x] [Review][Patch] Unguarded `data.results` access — malformed 200 response throws TypeError, swallowed silently as "No fighters found" [app/components/atomic/CompareWithPicker.tsx:useEffect]
- [x] [Review][Patch] AbortController race — `res.json()` resolves after `controller.abort()` fires, writing stale results to state [app/components/atomic/CompareWithPicker.tsx:useEffect]
- [x] [Review][Patch] Compare button test not scoped to hero section — presence asserted but hero placement unverified [app/components/templates/FighterPageTemplate.test.tsx:~146]
- [x] [Review][Patch] AC4 arrow-key list navigation untested — explicit acceptance criterion with no test coverage [app/components/atomic/CompareWithPicker.test.tsx]
- [x] [Review][Defer] Fragile href URL contract — slug extraction (`split("/").pop()`) and exclusion (`endsWith`) both assume `/{league}/fighter/{slug}` with no trailing slash, query string, or encoding variation [app/components/atomic/CompareWithPicker.tsx] — deferred, latent API contract risk
- [x] [Review][Defer] Non-AbortError fetch failures silently degrade to "No fighters found" — network errors and 4xx/5xx show same state as zero results, no error indicator [app/components/atomic/CompareWithPicker.tsx] — deferred, UX design decision not specified in spec
- [x] [Review][Defer] `data-[selected=true]` Tailwind selector may not match cmdk's boolean `data-selected` attribute — keyboard-focused items may never highlight; needs visual verification against installed cmdk version [app/components/atomic/CompareWithPicker.tsx:itemClass] — deferred, pre-existing pattern from SearchCommandMenu

## Dev Notes

### Why a new component rather than reusing `SearchCommandMenu`

`SearchCommandMenu` navigates to whatever `href` is on the result. `CompareWithPicker` must:
1. Show only fighter results (filter `r.type === "fighter"`).
2. Exclude the current fighter from results.
3. Navigate to `/compare/[league]/[slugA]/[slugB]` (not to the fighter's own page).

Mixing this logic into `SearchCommandMenu` via props would be messy. A purpose-built component is cleaner.

### `CompareWithPicker` full implementation

```tsx
"use client";

import { Command } from "cmdk";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import type { SuggestionResult } from "@/app/api/search/suggestions/route";
import { Button } from "@/app/components/atomic/Button";

export interface CompareWithPickerProps {
  league: string;
  fighterSlug: string;
}

export function CompareWithPicker({ league, fighterSlug }: CompareWithPickerProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SuggestionResult[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  function handleClose() {
    setOpen(false);
    setQuery("");
    setResults([]);
    setIsLoading(false);
  }

  useEffect(() => {
    if (query.trim().length < 2) return;

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setIsLoading(true);
      try {
        const params = new URLSearchParams({ q: query, league });
        const res = await fetch(`/api/search/suggestions?${params.toString()}`, {
          signal: controller.signal,
        });
        if (res.ok) {
          const data = await res.json();
          // Keep only fighters; exclude the current fighter by slug
          const fighters = (data.results as SuggestionResult[]).filter(
            (r) =>
              r.type === "fighter" &&
              !r.href.endsWith(`/fighter/${fighterSlug}`),
          );
          setResults(fighters);
        } else {
          setResults([]);
        }
      } catch (err) {
        if ((err as Error).name !== "AbortError") setResults([]);
      } finally {
        if (!controller.signal.aborted) setIsLoading(false);
      }
    }, 300);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, league, fighterSlug]);

  const displayedResults = query.trim().length >= 2 ? results : [];

  function handleSelect(result: SuggestionResult) {
    // href is "/{league}/fighter/{slug}" — extract slug from last path segment
    const selectedSlug = result.href.split("/").pop() ?? "";
    // Always build the URL in alphabetical order to match the compare route's canonical form
    const [slugA, slugB] = [fighterSlug, selectedSlug].sort();
    router.push(`/compare/${league}/${slugA}/${slugB}`);
    handleClose();
  }

  const itemClass =
    "flex cursor-pointer items-center gap-3 px-4 py-2.5 text-body text-text outline-none data-[selected=true]:bg-surface-2";

  return (
    <>
      <Button variant="primary" onClick={() => setOpen(true)}>
        Compare with…
      </Button>

      <Command.Dialog
        open={open}
        onOpenChange={(next) => {
          if (!next) handleClose();
        }}
        label="Pick a fighter to compare"
        shouldFilter={false}
        loop
        overlayClassName="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm"
        contentClassName="fixed left-1/2 top-[20vh] z-50 w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 overflow-hidden rounded-xl border border-border bg-surface shadow-2xl focus:outline-none"
      >
        <Command.Input
          autoFocus
          placeholder="Search fighters…"
          value={query}
          onValueChange={setQuery}
          className="w-full border-b border-border bg-transparent px-4 py-3 text-body text-text outline-none placeholder:text-text-muted"
          aria-label="Search for a fighter to compare"
        />
        <Command.List className="max-h-80 overflow-y-auto">
          {isLoading && query.trim().length >= 2 && (
            <Command.Loading>
              <div className="px-4 py-6 text-center text-body-sm text-text-muted">
                Searching…
              </div>
            </Command.Loading>
          )}

          {displayedResults.length > 0 && (
            <Command.Group>
              {displayedResults.map((r) => (
                <Command.Item
                  key={r.href}
                  value={r.href}
                  onSelect={() => handleSelect(r)}
                  className={itemClass}
                >
                  <span className="flex-1">{r.label}</span>
                  {r.sublabel && (
                    <span className="shrink-0 text-body-sm text-text-muted">{r.sublabel}</span>
                  )}
                </Command.Item>
              ))}
            </Command.Group>
          )}

          {!isLoading && query.trim().length >= 2 && displayedResults.length === 0 && (
            <div className="px-4 py-6 text-center text-body-sm text-text-muted">
              No fighters found.
            </div>
          )}
        </Command.List>
      </Command.Dialog>
    </>
  );
}
```

### Alphabetical slug ordering — why and how

The compare route (`page.tsx`) enforces alphabetical order and redirects if violated:
```ts
if (slugA > slugB) redirect(`/compare/${league}/${slugB}/${slugA}`);
```

Construct the URL already sorted to avoid that redirect:
```ts
const [slugA, slugB] = [fighterSlug, selectedSlug].sort();
router.push(`/compare/${league}/${slugA}/${slugB}`);
```

`Array.sort()` on strings uses lexicographic order — the same comparison the server redirect uses.

### Extracting selected slug from `href`

The search API returns `href: "/{league}/fighter/{slug}"`. Extract the slug:
```ts
const selectedSlug = result.href.split("/").pop() ?? "";
```

The current fighter exclusion check uses the same pattern:
```ts
!r.href.endsWith(`/fighter/${fighterSlug}`)
```

### `FighterPageTemplate` changes

**Props interface** — add required `league`:
```tsx
export interface FighterPageTemplateProps {
  data: FighterPageData;
  league: string;   // ADD — used to construct compare URL
  className?: string;
}
```

**`Hero` sub-component** — add `league` and `fighterSlug` params, render picker at end of hero section:
```tsx
function Hero({
  fullName,
  nickname,
  wins,
  losses,
  draws,
  league,
  fighterSlug,
}: {
  fullName: string;
  nickname: string | null | undefined;
  wins: number;
  losses: number;
  draws: number;
  league: string;
  fighterSlug: string;
}) {
  return (
    <section
      aria-label="Fighter profile"
      className="bg-surface flex items-center gap-4 rounded p-6"
    >
      <FighterAvatar name={fullName} size={56} />
      <div className="min-w-0 flex-1">
        {/* ...existing name/record content unchanged... */}
      </div>
      <CompareWithPicker league={league} fighterSlug={fighterSlug} />
    </section>
  );
}
```

**Main export** — thread new props into Hero:
```tsx
export function FighterPageTemplate({ data, league, className }: FighterPageTemplateProps) {
  const { fighter, record, careerStats, recentFights } = data;
  const completedFightCount = record.wins + record.losses + record.draws;
  return (
    <article className={cn("flex flex-col gap-8", className)}>
      <Hero
        fullName={fighter.fullName}
        nickname={fighter.nickname}
        wins={record.wins}
        losses={record.losses}
        draws={record.draws}
        league={league}
        fighterSlug={fighter.slug}
      />
      {/* ...CareerStatsSection and RecentFightsSection unchanged... */}
    </article>
  );
}
```

### Fighter `page.tsx` change

`league` is already destructured from `await params` on line 69. Just pass it through:
```tsx
// Before:
<FighterPageTemplate data={data} />

// After:
<FighterPageTemplate data={data} league={league} />
```

No other changes needed in `page.tsx`.

### `FighterPageTemplate.test.tsx` changes

Adding `league: string` as a required prop will break all existing `render(<FighterPageTemplate data={MOCK_DATA} />)` calls. Update **all** of them to include `league="ufc"`:
```tsx
// Every existing render call:
render(<FighterPageTemplate data={MOCK_DATA} league="ufc" />)
```

There are approximately 10 render calls in the file — update all of them.

Add new test for the compare button:
```tsx
it("renders 'Compare with…' button", () => {
  render(<FighterPageTemplate data={MOCK_DATA} league="ufc" />);
  expect(screen.getByRole("button", { name: /compare with/i })).toBeInTheDocument();
});
```

The `FighterPageTemplateSkeleton` component does not render `CompareWithPicker`, so its tests need no changes.

### `CompareWithPicker` test structure

```tsx
// vi.mock must appear before component imports (hoisting requirement)
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush }),
}));

const mockPush = vi.fn();

// Mock global fetch for search API
const mockFetch = vi.fn();
beforeEach(() => {
  vi.stubGlobal("fetch", mockFetch);
  mockPush.mockReset();
  mockFetch.mockReset();
});
afterEach(() => {
  vi.unstubAllGlobals();
});
```

Key test cases:
1. "Compare with…" button renders in idle state.
2. Clicking the button opens the picker (Command.Dialog becomes visible).
3. Typing ≥2 chars triggers a debounced fetch to `/api/search/suggestions`.
4. Fetch results filtered to fighters only (fight/event results excluded).
5. Current fighter excluded from displayed results.
6. Selecting a result calls `router.push` with the correct alphabetical compare URL.
7. Compare URL is correctly ordered: `slugA < slugB` alphabetically.
8. "No fighters found." shown when API returns empty fighter list.
9. Loading indicator shown while fetching.

For debounce timing: use `vi.useFakeTimers({ shouldAdvanceTime: true })` and `vi.runAllTimersAsync()` (or `vi.advanceTimersByTimeAsync(300)`) to flush the 300ms debounce.

Example for testing navigate:
```tsx
it("navigates to canonical compare URL when a fighter is selected", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  mockFetch.mockResolvedValue({
    ok: true,
    json: async () => ({
      results: [
        {
          type: "fighter",
          label: "Max Holloway",
          sublabel: "UFC · Active",
          href: "/ufc/fighter/max-holloway",
        },
      ],
    }),
  });

  render(<CompareWithPicker league="ufc" fighterSlug="ilia-topuria" />);
  fireEvent.click(screen.getByRole("button", { name: /compare with/i }));
  
  // Type in the picker input
  const input = screen.getByRole("combobox", { name: /search for a fighter/i });
  fireEvent.change(input, { target: { value: "max" } });
  
  await act(async () => { vi.advanceTimersByTime(300); });
  await waitFor(() => expect(screen.getByText("Max Holloway")).toBeInTheDocument());
  
  fireEvent.click(screen.getByText("Max Holloway"));
  
  // ilia-topuria vs max-holloway → alphabetical: ilia < max → /compare/ufc/ilia-topuria/max-holloway
  expect(mockPush).toHaveBeenCalledWith("/compare/ufc/ilia-topuria/max-holloway");
  vi.useRealTimers();
});
```

### `cmdk` package — already installed

`cmdk` is already a production dependency (used by `SearchCommandMenu`). **No new package installation needed.**

Check: `SearchCommandMenu` imports from `"cmdk"` — follow the same import pattern.

### CSS tokens (verified in `app/globals.css`)

Use the same Tailwind classes as `SearchCommandMenu` — they are confirmed working:
- `border-border`, `bg-surface`, `bg-surface-2`
- `text-text`, `text-text-muted`
- `text-body`, `text-body-sm`

**Do not guess token names.** Read `app/globals.css` before using any new token.

### Previous story learnings (3.5 + 3.4 + 3.3)

- `vi.mock(...)` must appear **before** component imports — JS module hoisting requires it.
- `vi.useFakeTimers({ shouldAdvanceTime: true })` needed when testing debounced effects — without it, `waitFor` can deadlock.
- `"use client"` is required on `CompareWithPicker` (uses hooks + event handlers).
- `Button` from `app/components/atomic/Button.tsx` is available — use `variant="primary"` per UX-DR41. Do not recreate.
- `cn` import path: `import { cn } from "@/app/lib/utils/cn"`.
- ESLint `no-unused-vars`: drop unused callback params entirely — no underscore prefix.
- `FighterPageTemplate` currently has no `"use client"` directive and does not need one — RSC-compatible server components can render `"use client"` child components without themselves becoming client components.

## Dev Agent Record

### Agent Model

(to be filled by dev agent)

### Debug Log

| # | Issue | Resolution |
|---|-------|------------|

### Completion Notes

- Created `CompareWithPicker.tsx`: `"use client"` component with self-managed open state, 300ms debounced fetch to `/api/search/suggestions`, fighter-only filtering (excludes current fighter by `href` suffix match), alphabetical slug sort for canonical compare URL, cmdk `Command.Dialog` overlay matching `SearchCommandMenu` visual pattern.
- Created `CompareWithPicker.test.tsx`: 12 tests covering idle state, open/close, debounce, filtering (type and current-fighter exclusion), canonical URL ordering (both alphabetical orders), and post-navigation picker close.
- Updated `FighterPageTemplate`: added required `league` prop, threaded `league` + `fighter.slug` through Hero, rendered `<CompareWithPicker>` at end of Hero flex row.
- Updated `FighterPageTemplate.test.tsx`: added `vi.mock("next/navigation")` for `useRouter`, added `league="ufc"` to all 10 render calls, added "Compare with…" button test.
- Updated `app/[league]/fighter/[slug]/page.tsx`: passed `league` (already in scope from `await params`) to `<FighterPageTemplate>`.
- Validation: 499 tests pass, 0 lint warnings, 0 typecheck errors, build clean.

## File List

- `app/components/atomic/CompareWithPicker.tsx` — NEW
- `app/components/atomic/CompareWithPicker.test.tsx` — NEW
- `app/components/templates/FighterPageTemplate.tsx` — UPDATE: add `league` prop, render `CompareWithPicker` in Hero
- `app/components/templates/FighterPageTemplate.test.tsx` — UPDATE: add `league="ufc"` to all renders; add compare button test
- `app/[league]/fighter/[slug]/page.tsx` — UPDATE: pass `league` to `FighterPageTemplate`

## Change Log

| Date | Change |
|------|--------|
| 2026-07-16 | Story created (backlog → ready-for-dev) |
| 2026-07-16 | Story implemented and validated (ready-for-dev → done) |
