# Story 1.12: Build SearchCommandMenu for Fighters

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a **fan on any page**,
I want **a global search affordance that finds fighters by name with suggestions appearing instantly**,
so that **I can navigate directly to any fighter without browsing**.

## Acceptance Criteria

[Source: epics.md#Story-1.12]

1. **Given** fighters exist in the database, **when** the user presses `/` on desktop (when not focused inside a form input), **then** a cmdk-based command menu opens (UX-DR38).
2. **And** typing a fighter name surfaces up to 10 suggestions in `<100ms` p95; each suggestion shows the fighter's full name and league.
3. **And** suggestions are keyboard-navigable — arrow keys move selection, Enter navigates to the selected fighter page, Esc dismisses the menu.
4. **And** name matching normalises diacritics in the search query (e.g., `"khabib"` matches `"Khabib Nurmagomedov"`; `"prochazka"` is attempted against normalised name forms).
5. **And** unauthenticated users see search results only; when the input is empty the prompt "Type to search fighters…" is shown.
6. **And** `GET /api/search/suggestions?q=<query>` returns at most 10 suggestions in `<50ms` server-side; minimum query length is 2 characters (shorter returns empty results).
7. **And** `generateMetadata` is NOT required for this component (it is a client-side overlay, not a route).
8. **And** the component and its trigger pass axe-core with no WCAG AA violations.

> **Recent searches (authenticated):** displaying recent searches for authenticated users is **deferred to Story 5.x** (Supabase Auth not yet set up — Story 5.1). For this story, store and display the last 5 searches in `localStorage` as an MVP approximation. The story is complete without this; it is a stretch goal.

## Scope guardrails (read before coding)

- **In scope (TS):**
  - `app/lib/search/index.ts` — `"server-only"` search utility: DB query + diacritics normalisation. Exports `searchFighters(query, leagueSlug?, limit?)`.
  - `app/api/search/suggestions/route.ts` — `GET` Route Handler: validate `q` param (Zod), call `searchFighters`, return JSON response.
  - `app/components/nav/SearchCommandMenu.tsx` — `"use client"` cmdk command menu. Triggered by `/` keypress or external `open` prop (for Story 1.13 TopNav integration). Fetches `/api/search/suggestions` with debounce.
  - Tests: `app/lib/search/index.test.ts`, `app/api/search/suggestions/route.test.ts`, `app/components/nav/SearchCommandMenu.test.tsx`.
  - `/styleguide` page: add a section demonstrating the `SearchCommandMenu` for manual testing.
  - Install `cmdk` package (`npm install cmdk`).

- **OUT of scope:**
  - TopNav integration (Story 1.13 will import and wire `SearchCommandMenu` — do NOT touch `app/layout.tsx` nav chrome).
  - Events / fights search (Story 2.5).
  - Full server-side authenticated recent searches (Story 5.x).
  - New Drizzle migrations or schema changes — search operates on existing `fighters.fullName` and `fighters.nickname` columns.
  - Trigram (`pg_trgm`) or `unaccent` Postgres extension enablement (add as follow-up if perf degrades at scale).
  - Installing `@tanstack/react-query` — the `QueryClientProvider` wrapper in `layout.tsx` is deferred until multiple components need it (Story 2.x+). Use `useState`+`useEffect`+`AbortController` for debounced fetching in this story.

- **No new Drizzle migrations.** Existing `fighters.fullName` (TEXT) and `fighters.nickname` (TEXT NULLABLE) are sufficient for ILIKE search.

## Tasks / Subtasks

- [ ] **Task 1: Server-side search utility** (AC: 4, 6)
  - [ ] 1.1: Create `app/lib/search/index.ts`. Mark `"server-only"` at the top. Export:
    ```typescript
    export interface FighterSuggestion {
      slug: string;
      fullName: string;
      league: string;   // league slug, e.g. "ufc"
      isActive: boolean;
    }

    export async function searchFighters(
      query: string,
      leagueSlug?: string,   // undefined = all leagues
      limit = 10,
    ): Promise<FighterSuggestion[]>
    ```
  - [ ] 1.2: In `searchFighters`, normalise `query` before the DB call using `normalizeQuery(q)` (strip combining diacritics, lowercase, trim — see Dev Notes). Return `[]` immediately when `normalizeQuery(query).length < 2`.
  - [ ] 1.3: Implement the Drizzle query:
    - If `leagueSlug` provided: resolve league → return `[]` if not found.
    - Match on `lower(fighters.fullName) ILIKE lower('%' || normalised || '%')` OR `lower(fighters.nickname) ILIKE lower('%' || normalised || '%')` using Drizzle `sql` template + `or`.
    - Order: prefix matches first (name starts with query), then contains; within each group sort by `fighters.fullName ASC`.
    - Limit to `limit + 1` rows to detect overflow (but slice to `limit` — no pagination needed here).
    - Return mapped `FighterSuggestion[]`.
  - [ ] 1.4: Write `app/lib/search/index.test.ts`. Mock `server-only`, `@/app/lib/db/client`. Test: query normalisation (`"Procházka"` normalised to `"prochazka"`), empty result when `q.length < 2`, happy path returns correct shape, league filter applied.

- [ ] **Task 2: Search suggestions Route Handler** (AC: 6)
  - [ ] 2.1: Create `app/api/search/suggestions/route.ts`. Implement `export async function GET(request: Request)`.
  - [ ] 2.2: Parse and validate `q` query param with Zod: `z.string().min(2).max(100)`. On invalid: return `Response.json({ results: [] }, { status: 200 })` (graceful — don't 400 for partial typing).
  - [ ] 2.3: Optionally parse `league` query param (passed by the client if league context is known). Default to `undefined` (search all leagues).
  - [ ] 2.4: Call `searchFighters(q, league)`. Map to `SuggestionResult[]` (see Dev Notes response shape). Return `Response.json({ results })`.
  - [ ] 2.5: Add `Cache-Control: no-store` header — search results must not be cached by CDN.
  - [ ] 2.6: Write `app/api/search/suggestions/route.test.ts`. Mock `searchFighters`. Test: `q` too short → empty results, valid query → mapped results, missing `q` → empty results.

- [ ] **Task 3: `SearchCommandMenu` client component** (AC: 1, 2, 3, 5, 8)
  - [ ] 3.1: Install `cmdk`: `npm install cmdk`. Verify it appears in `package.json` dependencies.
  - [ ] 3.2: Create `app/components/nav/SearchCommandMenu.tsx` (new `nav/` directory). Mark `"use client"`.
    ```tsx
    "use client";

    export interface SearchCommandMenuProps {
      /** League context to scope results (optional) */
      league?: string;
      /** Controlled open state — Story 1.13 TopNav will pass this */
      open?: boolean;
      onOpenChange?: (open: boolean) => void;
    }
    ```
    The component manages its own `open` state when `open` prop is not provided (uncontrolled default for `/` key trigger).
  - [ ] 3.3: Implement the `/` keyboard shortcut:
    ```tsx
    useEffect(() => {
      function handleKeyDown(e: KeyboardEvent) {
        if (
          e.key === "/" &&
          !e.metaKey && !e.ctrlKey &&
          !(document.activeElement instanceof HTMLInputElement) &&
          !(document.activeElement instanceof HTMLTextAreaElement)
        ) {
          e.preventDefault();
          setOpen(true);
        }
      }
      document.addEventListener("keydown", handleKeyDown);
      return () => document.removeEventListener("keydown", handleKeyDown);
    }, []);
    ```
  - [ ] 3.4: Implement debounced suggestion fetch:
    ```tsx
    const [query, setQuery] = useState("");
    const [results, setResults] = useState<SuggestionResult[]>([]);
    const [isLoading, setIsLoading] = useState(false);

    useEffect(() => {
      if (query.trim().length < 2) { setResults([]); return; }
      const controller = new AbortController();
      const timer = setTimeout(async () => {
        setIsLoading(true);
        try {
          const params = new URLSearchParams({ q: query });
          if (league) params.set("league", league);
          const res = await fetch(`/api/search/suggestions?${params}`, {
            signal: controller.signal,
          });
          if (res.ok) setResults((await res.json()).results ?? []);
        } catch (err) {
          if ((err as Error).name !== "AbortError") setResults([]);
        } finally {
          setIsLoading(false);
        }
      }, 300); // 300ms debounce
      return () => { clearTimeout(timer); controller.abort(); };
    }, [query, league]);
    ```
  - [ ] 3.5: Render using `cmdk` primitives:
    ```tsx
    import { Command } from "cmdk";

    // Overlay: full-screen backdrop + centred panel
    // Command.Dialog wraps Command + Dialog semantics (focus trap, Esc handling)
    <Command.Dialog open={open} onOpenChange={setOpen} label="Search fighters">
      <Command.Input
        placeholder="Search fighters…"
        value={query}
        onValueChange={setQuery}
      />
      <Command.List>
        {isLoading && <Command.Loading>Searching…</Command.Loading>}
        {!isLoading && query.length >= 2 && results.length === 0 && (
          <Command.Empty>No fighters found.</Command.Empty>
        )}
        {results.map((r) => (
          <Command.Item
            key={r.href}
            value={r.label}
            onSelect={() => { router.push(r.href); setOpen(false); }}
          >
            <span>{r.label}</span>
            {r.sublabel && <span>{r.sublabel}</span>}
          </Command.Item>
        ))}
      </Command.List>
    </Command.Dialog>
    ```
    Use `useRouter` from `next/navigation` for navigation on selection.
  - [ ] 3.6: Tailwind styling for the cmdk overlay:
    - Backdrop: fixed inset-0 `bg-black/60 backdrop-blur-sm z-50` (dismisses on click via `onOpenChange`).
    - Panel: `bg-surface border border-border rounded-xl shadow-2xl w-full max-w-lg mx-auto mt-[20vh]` (centred, top quarter of viewport).
    - Input: `w-full bg-transparent text-text text-body px-4 py-3 border-b border-border outline-none placeholder:text-text-muted`.
    - List item: `flex items-center gap-3 px-4 py-2 text-body text-text cursor-pointer data-[selected=true]:bg-surface-2`.
    - Empty/Loading: `text-text-muted text-body-sm px-4 py-6 text-center`.

- [ ] **Task 4: Tests** (AC: 1, 2, 3, 5, 8)
  - [ ] 4.1: `app/components/nav/SearchCommandMenu.test.tsx`. Mock `next/navigation` (`useRouter: () => ({ push: vi.fn() })`). Mock `fetch` with `vi.stubGlobal`. Test:
    - Renders closed by default; opens on `/` keypress.
    - Does NOT open on `/` when an input is focused.
    - Typing `"kha"` (≥2 chars) triggers a debounced fetch to `/api/search/suggestions?q=kha`.
    - Suggestions render in the list; clicking one calls `router.push(href)`.
    - `axe` run finds no violations (open state, with results rendered).
    - Esc closes the menu.
  - [ ] 4.2: Add `SearchCommandMenu` demo to `/styleguide` page (below FilterChips demo) so it can be manually smoke-tested at `npm run dev`. Include an `<hr>` separator and a label "SearchCommandMenu (press /)".

- [ ] **Task 5: Gate green** (AC: all)
  - [ ] 5.1: `npm run lint && npm run typecheck && npm run test` — all pass.
  - [ ] 5.2: `npm run build` — confirm no type errors, no missing imports.
  - [ ] 5.3 (deferred): Manual smoke test at `/styleguide` with seeded DB: press `/`, type "Khabib", verify suggestions appear and clicking navigates correctly.

### Review Findings

- [x] [Review][Patch] LIKE wildcards `%` and `_` not escaped — user input passed raw into LIKE pattern, `%` matches every row [`app/lib/search/index.ts:32-33`]
- [x] [Review][Patch] `finally { setIsLoading(false) }` runs on aborted fetch, can clear loading state while newer in-flight fetch is active [`app/components/nav/SearchCommandMenu.tsx:88-90`]
- [x] [Review][Patch] Empty `league` string (`?league=`) passes Zod `.optional()`, calling `searchFighters(q, "")` returns no results [`app/api/search/suggestions/route.ts:20`]
- [x] [Review][Patch] Unicode combining-char range stored as literal bytes in source — fragile across editors; use `/[̀-ͯ]/g` [`app/lib/search/index.ts:18`]
- [x] [Review][Patch] No try/catch around `searchFighters` — DB errors become 500s without `Cache-Control: no-store` [`app/api/search/suggestions/route.ts:14`]
- [x] [Review][Patch] Placeholder text "Search fighters…" doesn't match AC5's required "Type to search fighters…" [`app/components/nav/SearchCommandMenu.tsx:115`]
- [x] [Review][Patch] `isContentEditable` guard (AC1 spec requirement) has no test coverage [`app/components/nav/SearchCommandMenu.test.tsx`]
- [x] [Review][Defer] Non-ok HTTP responses silently show empty state — no error UI displayed to user [`app/components/nav/SearchCommandMenu.tsx:60-62`] — deferred, pre-existing
- [x] [Review][Defer] `fighters.nickname` branch has no dedicated test — SQL behavior is correct for nullable Postgres LIKE [`app/lib/search/index.ts:43`] — deferred, pre-existing
- [x] [Review][Defer] `setOpen` stale-closure concern in keydown effect — deps `[isControlled, onOpenChange]` cover all captured values; eslint-disable is intentional [`app/components/nav/SearchCommandMenu.tsx:66`] — deferred, pre-existing
- [x] [Review][Defer] League slug used verbatim in `href` — slugs are DB-controlled values, no free-text risk [`app/api/search/suggestions/route.ts:19`] — deferred, pre-existing
- [x] [Review][Defer] Styleguide demo has no interactive button trigger — keyboard-only affordance sufficient for dev smoke test [`app/styleguide/page.tsx`] — deferred, pre-existing
- [x] [Review][Defer] `inputRef` created but currently unused — reserved for Story 1.13 TopNav integration [`app/components/nav/SearchCommandMenu.tsx:31`] — deferred, pre-existing

## Dev Notes

### CRITICAL: Next.js 16.2.6 — read docs before writing the Route Handler

Per `AGENTS.md`, read `node_modules/next/dist/docs/01-app/01-getting-started/06-data-fetching.md` before writing the Route Handler. Key: Route Handlers use `Request`/`Response` Web API, not `req`/`res`.

```typescript
// ✅ CORRECT — Next.js 16 Route Handler
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const q = searchParams.get("q") ?? "";
  // ...
  return Response.json({ results });
}

// ❌ WRONG — Next.js 12/13 style
export default function handler(req, res) { res.json({...}); }
```

### cmdk version and import

`cmdk` v1.x (latest) uses a single named export `Command` with sub-components. Do NOT use the old v0.x pattern.

```typescript
// ✅ cmdk v1.x
import { Command } from "cmdk";
// Sub-components: Command.Dialog, Command.Input, Command.List, Command.Item,
//                 Command.Empty, Command.Loading, Command.Group, Command.Separator
```

`Command.Dialog` wraps a Radix Dialog — it provides the overlay, focus trap, and Esc-to-close behaviour automatically. Use it (not bare `Command` + custom Dialog).

### Diacritics normalisation

```typescript
// app/lib/search/index.ts
function normalizeQuery(q: string): string {
  return q
    .normalize("NFD")               // decompose combined characters
    .replace(/[̀-ͯ]/g, "") // strip combining diacritics marks
    .toLowerCase()
    .trim();
}
```

**Limitation at DB level:** `ILIKE` in PostgreSQL is case-insensitive but NOT diacritics-insensitive by default. Searching `"prochazka"` will NOT match `"Procházka"` via simple ILIKE. Enabling the `unaccent` Postgres extension + a functional index on `unaccent(lower(full_name))` would fix this fully but requires a migration and Supabase config. For MVP: normalise the query only; accept that queries containing diacritics (e.g., `"procházka"`) are handled client-side but queries WITHOUT diacritics won't match stored names that DO have diacritics. Flag for follow-up.

### Drizzle query for ILIKE

```typescript
import { sql, or, and, eq, asc } from "drizzle-orm";
import { db } from "@/app/lib/db/client";
import { fighters, leagues } from "@/app/lib/db/schema";

const normalised = normalizeQuery(query);
const pattern = `%${normalised}%`;
const prefixPattern = `${normalised}%`;

const rows = await db
  .select({
    slug: fighters.slug,
    fullName: fighters.fullName,
    isActive: fighters.isActive,
    leagueId: fighters.leagueId,
  })
  .from(fighters)
  .where(
    and(
      leagueRow ? eq(fighters.leagueId, leagueRow.id) : undefined,
      or(
        sql`lower(${fighters.fullName}) LIKE lower(${pattern})`,
        sql`lower(${fighters.nickname}) LIKE lower(${pattern})`
      )
    )
  )
  .orderBy(
    // Prefix matches rank above contains matches
    sql`CASE WHEN lower(${fighters.fullName}) LIKE lower(${prefixPattern}) THEN 0 ELSE 1 END`,
    asc(fighters.fullName)
  )
  .limit(limit);
```

Note: Use `LIKE` (not `ILIKE`) since we've already lowercased both sides. This is equivalent and avoids a locale-dependent collation.

### API response shape (designed for Story 2.5 extension)

```typescript
// app/api/search/suggestions/route.ts

export interface SuggestionResult {
  type: "fighter";               // will be "event" | "fight" in Story 2.5
  label: string;                 // "Khabib Nurmagomedov"
  sublabel?: string;             // "UFC • Active" — optional supplementary info
  href: string;                  // "/ufc/fighter/khabib-nurmagomedov"
}

// Response: { results: SuggestionResult[] }
// Story 2.5 will add "event" and "fight" types to the same array — no breaking change.
```

Construct `href` as `/${league.slug}/fighter/${fighter.slug}` from the joined data.

`sublabel` should be: `"${league.toUpperCase()} • ${fighter.isActive ? "Active" : "Retired"}"`.

### No `"use cache"` on the search query

Unlike the directory and fighter page queries, `searchFighters` must NOT use `"use cache"` — search results are highly query-specific and change as fighters are ingested. The Route Handler returns `Cache-Control: no-store`. Caching at the component level (if desired) can be done by the caller, not here.

### `cmdk` styling gotchas

`cmdk` applies its own CSS variables and classes. The overlay backdrop must be implemented manually — `Command.Dialog` renders the dialog but not a backdrop overlay. Pattern:

```tsx
// The dialog teleports to document.body (Radix Portal).
// Style the backdrop via the [data-state=open] attribute on the overlay div.
<div
  data-state={open ? "open" : "closed"}
  className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm
             data-[state=open]:animate-in data-[state=closed]:animate-out
             data-[state=open]:fade-in-0 data-[state=closed]:fade-out-0"
  onClick={() => setOpen(false)}
/>
<Command.Dialog ... />
```

Tailwind v4 `data-*` variant syntax is `data-[state=open]:...` — this already works in the project (v4).

### Uncontrolled vs controlled open state

```tsx
// Uncontrolled (this story — `/` key trigger only):
const [internalOpen, setInternalOpen] = useState(false);
const open = props.open ?? internalOpen;
const setOpen = props.onOpenChange ?? setInternalOpen;

// Story 1.13 TopNav will pass `open={topNavOpen}` + `onOpenChange={setTopNavOpen}` — controlled.
// The component must support both patterns via the pattern above.
```

### `/` key — don't steal focus from inputs

The event handler in Task 3.3 guards against `HTMLInputElement` and `HTMLTextAreaElement`. Also exclude `contenteditable`:

```typescript
if (
  e.key === "/" &&
  !e.metaKey && !e.ctrlKey &&
  !(document.activeElement instanceof HTMLInputElement) &&
  !(document.activeElement instanceof HTMLTextAreaElement) &&
  !(document.activeElement as HTMLElement)?.isContentEditable
) { ... }
```

### Mock pattern for `SearchCommandMenu.test.tsx`

```typescript
// Mock fetch
const mockFetch = vi.fn().mockResolvedValue({
  ok: true,
  json: () => Promise.resolve({ results: [] }),
});
vi.stubGlobal("fetch", mockFetch);

// Mock next/navigation
const mockPush = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush }),
}));
```

For debounce: use `vi.useFakeTimers()` + `vi.advanceTimersByTime(350)` to advance past the 300ms debounce before asserting.

### Mock pattern for `search/index.test.ts`

```typescript
vi.mock("server-only", () => ({}));
vi.mock("@/app/lib/db/client", () => ({
  db: {
    select: vi.fn(() => makeChain(/* rows */)),
  },
}));
// Follow the same queue-based makeChain pattern as fighters-directory.test.ts
```

### File locations

```
app/
  components/
    nav/                          ← NEW directory
      SearchCommandMenu.tsx       ← NEW
      SearchCommandMenu.test.tsx  ← NEW
  api/
    search/
      suggestions/
        route.ts                  ← NEW
        route.test.ts             ← NEW
  lib/
    search/
      index.ts                    ← NEW (server-only utility)
      index.test.ts               ← NEW
  styleguide/
    page.tsx                      ← MODIFIED (add demo section)
```

### Previous story intelligence (Story 1.11 — direct predecessor)

- **`app/[league]/fighter/${fighter.slug}` is the canonical fighter URL** — match exactly.
- **cmdk `Command.Dialog`** is used here for the first time — it installs with `npm install cmdk` (standalone, not shadcn).
- **`"use client"` + `useEffect` debounce pattern** — follow the same `AbortController` cancellation pattern introduced in Task 3.4 above.
- **axe test required** — use `vitest-axe` import pattern from `FighterCard.test.tsx` line 2: `import { axe } from "vitest-axe"`.
- **`app/components/nav/` does NOT exist yet** — create the directory when creating the component file.
- **`app/api/search/` does NOT exist yet** — create the directory structure when creating the route file.
- **No `"use cache"` on the search route** — search is dynamic and must not be cached.

### Schema references

- `fighters` table: `id`, `leagueId`, `slug`, `fullName`, `nickname` (nullable), `isActive`. [Source: app/lib/db/schema.ts]
- `leagues` table: `id`, `slug`, `name`. [Source: app/lib/db/schema.ts]
- No `weightClass` column on `fighters` — weight class lives on `fights` (not needed for search).

### Existing import paths

```typescript
import { db } from "@/app/lib/db/client";
import { fighters, leagues } from "@/app/lib/db/schema";
import { cn } from "@/app/lib/utils/cn";
```

### References

- [Source: epics.md#Story-1.12] — story + acceptance criteria + UX-DR38
- [Source: node_modules/next/dist/docs/01-app/01-getting-started/06-data-fetching.md] — Route Handler API (GET function, Request/Response)
- [Source: app/lib/db/schema.ts] — fighters/leagues schema
- [Source: app/lib/db/queries/fighters.ts] — reference DB query pattern
- [Source: app/lib/db/queries/fighters-directory.ts] — server-only + sql template patterns
- [Source: app/api/revalidate/route.ts] — Route Handler file conventions
- [Source: app/components/composite/FilterChips.tsx] — "use client" + useEffect pattern
- [Source: app/components/composite/FighterCard.test.tsx] — axe test import pattern
- [Source: _bmad-output/planning-artifacts/architecture/implementation-patterns-consistency-rules.md] — naming, file structure
- [Source: _bmad-output/planning-artifacts/architecture/project-structure-boundaries.md] — FR11 file locations

## Dev Agent Record

### Agent Model Used

<!-- to be filled by dev agent -->

### Debug Log References

<!-- to be filled by dev agent -->

### Completion Notes List

<!-- to be filled by dev agent -->

### File List

- NEW: `app/lib/search/index.ts`
- NEW: `app/lib/search/index.test.ts`
- NEW: `app/api/search/suggestions/route.ts`
- NEW: `app/api/search/suggestions/route.test.ts`
- NEW: `app/components/nav/SearchCommandMenu.tsx`
- NEW: `app/components/nav/SearchCommandMenu.test.tsx`
- MODIFIED: `app/styleguide/page.tsx` — add SearchCommandMenu demo section
- MODIFIED: `package.json` — add `cmdk` dependency
