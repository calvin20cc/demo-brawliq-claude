# Story 2.5: Expand Search to Include Events and Fights

Status: done

## Story

As a **fan searching from any page**,
I want **the global search to surface events and fights alongside fighters**,
so that **I can navigate to any entity by name**.

## Acceptance Criteria

[Source: epics.md#Story-2.5]

1. **Given** the SearchCommandMenu from Story 1.12 exists, **when** I type a query that matches an event or fight as well as fighters, **then** suggestions group by entity type with section headers: "Fighters", "Fights", "Events" (UX-DR38).
2. **And** `/api/search/suggestions` ranks fighters first, then fights, then events — up to 5 fighters, 3 fights, 2 events (10 total max).
3. **And** the response still completes in `<100ms` p95 (three queries run in `Promise.all`).
4. **And** the "View all results for '{query}'" item leads to a `/search?q={query}` page (basic implementation acceptable).

## Scope Guardrails (read before coding)

**In scope:**
- `app/lib/search/index.ts` — UPDATE: add `EventSuggestion`, `FightSuggestion` types + `searchEvents()`, `searchFights()` functions
- `app/lib/search/index.test.ts` — UPDATE: add `innerJoin` to `makeChain` if missing; add tests for new functions
- `app/api/search/suggestions/route.ts` — UPDATE: expand `SuggestionResult`, call all three search functions in parallel, merge/rank
- `app/api/search/suggestions/route.test.ts` — UPDATE: add tests for events + fights in response, grouping behavior
- `app/components/nav/SearchCommandMenu.tsx` — UPDATE: group by entity type with `Command.Group`, add "View all results" item, update placeholder text
- `app/components/nav/SearchCommandMenu.test.tsx` — UPDATE: add tests for group headers + "View all results"
- `app/search/page.tsx` — NEW: basic RSC search results page
- `app/search/page.test.tsx` — NEW: Vitest unit tests

**Out of scope:**
- No new npm dependencies (cmdk and drizzle-orm already installed)
- No new DB migrations (all tables exist)
- No recent-searches history for authenticated users (Epic 5)
- No search page pagination or advanced filtering
- Do NOT reduce the 300ms debounce
- Do NOT touch sitemap files (Story 2.6 scope)
- Do NOT touch TopNav — it already passes `open`/`onOpenChange` to SearchCommandMenu

## Tasks / Subtasks

- [x] **Task 1: Read required docs before writing any code** (all ACs)
  - [x] 1.1: Read `node_modules/next/dist/docs/01-app/01-getting-started/05-server-and-client-components.md` (AGENTS.md requirement).
  - [x] 1.2: Read `app/lib/search/index.ts` in full — the functions you are extending; reuse `normalizeQuery` and `escapeLike` helpers.
  - [x] 1.3: Read `app/lib/search/index.test.ts` in full — confirm the existing `makeChain` already has `innerJoin`; if not, add it before writing new tests.
  - [x] 1.4: Read `app/api/search/suggestions/route.ts` in full — the handler you are extending.
  - [x] 1.5: Read `app/components/nav/SearchCommandMenu.tsx` in full — the component you are modifying.
  - [x] 1.6: Read `app/lib/db/schema.ts` — confirm column names for `events` (name, slug, eventDate, leagueId), `fights` (fighterAId, fighterBId, eventId, leagueId), and `fighters` (fullName, nickname, slug, leagueId, id).
  - [x] 1.7: Check `node_modules/drizzle-orm/pg-core/index.d.ts` for `alias` export — confirm the import path is `"drizzle-orm/pg-core"`.

- [x] **Task 2: Add `searchEvents` and `searchFights` to `app/lib/search/index.ts`** (ACs 1, 2, 3)
  - [x] 2.1: Add the following types and functions. The existing `normalizeQuery` and `escapeLike` helpers are already defined — DO NOT duplicate them; the new functions share them.

    **New types (add after `FighterSuggestion`):**
    ```ts
    export interface EventSuggestion {
      slug: string;
      name: string;
      league: string;
      eventDate: Date | null;
    }

    export interface FightSuggestion {
      fighterASlug: string;
      fighterAName: string;
      fighterBSlug: string;
      fighterBName: string;
      eventSlug: string;
      league: string;
    }
    ```

    **`searchEvents` (add after `searchFighters`):**
    ```ts
    export async function searchEvents(
      query: string,
      leagueSlug?: string,
      limit = 10,
    ): Promise<EventSuggestion[]> {
      const normalised = normalizeQuery(query);
      if (normalised.length < 2) return [];

      const escaped = escapeLike(normalised);
      const pattern = `%${escaped}%`;
      const prefixPattern = `${escaped}%`;

      const matchCondition = sql`lower(${events.name}) LIKE ${pattern}`;

      const whereClause = leagueSlug
        ? and(eq(leagues.slug, leagueSlug), matchCondition)
        : matchCondition;

      const rows = await db
        .select({
          slug: events.slug,
          name: events.name,
          eventDate: events.eventDate,
          leagueSlug: leagues.slug,
        })
        .from(events)
        .innerJoin(leagues, eq(events.leagueId, leagues.id))
        .where(whereClause)
        .orderBy(
          sql`CASE WHEN lower(${events.name}) LIKE ${prefixPattern} THEN 0 ELSE 1 END`,
          desc(events.eventDate),
        )
        .limit(limit);

      return rows.map((r) => ({
        slug: r.slug,
        name: r.name,
        league: r.leagueSlug,
        eventDate: r.eventDate,
      }));
    }
    ```

    **`searchFights` (add after `searchEvents`):**
    ```ts
    export async function searchFights(
      query: string,
      leagueSlug?: string,
      limit = 10,
    ): Promise<FightSuggestion[]> {
      const normalised = normalizeQuery(query);
      if (normalised.length < 2) return [];

      const escaped = escapeLike(normalised);
      const pattern = `%${escaped}%`;
      const prefixPattern = `${escaped}%`;

      // Two aliases for the fighters table (fighter_a and fighter_b)
      const fa = alias(fighters, "fa");
      const fb = alias(fighters, "fb");

      const matchCondition = or(
        sql`lower(${fa.fullName}) LIKE ${pattern}`,
        sql`lower(${fb.fullName}) LIKE ${pattern}`,
      );

      const whereClause = leagueSlug
        ? and(eq(leagues.slug, leagueSlug), matchCondition)
        : matchCondition;

      const rows = await db
        .select({
          fighterASlug: fa.slug,
          fighterAName: fa.fullName,
          fighterBSlug: fb.slug,
          fighterBName: fb.fullName,
          eventSlug: events.slug,
          eventDate: events.eventDate,
          leagueSlug: leagues.slug,
        })
        .from(fights)
        .innerJoin(fa, eq(fights.fighterAId, fa.id))
        .innerJoin(fb, eq(fights.fighterBId, fb.id))
        .innerJoin(events, eq(fights.eventId, events.id))
        .innerJoin(leagues, eq(fights.leagueId, leagues.id))
        .where(whereClause)
        .orderBy(
          // Prefer prefix matches on either fighter name
          sql`CASE WHEN lower(${fa.fullName}) LIKE ${prefixPattern} OR lower(${fb.fullName}) LIKE ${prefixPattern} THEN 0 ELSE 1 END`,
          desc(events.eventDate),
        )
        .limit(limit);

      return rows.map((r) => ({
        fighterASlug: r.fighterASlug,
        fighterAName: r.fighterAName,
        fighterBSlug: r.fighterBSlug,
        fighterBName: r.fighterBName,
        eventSlug: r.eventSlug,
        league: r.leagueSlug,
      }));
    }
    ```

  - [x] 2.2: Update imports at the top of `index.ts`. Add to the existing `drizzle-orm` import: `desc`. Add a new import line for `alias`. Add `events` and `fights` to the schema import. Final import block:
    ```ts
    import { and, asc, desc, eq, or } from "drizzle-orm";
    import { sql } from "drizzle-orm";
    import { alias } from "drizzle-orm/pg-core";

    import { db } from "@/app/lib/db/client";
    import { events, fighters, fights, leagues } from "@/app/lib/db/schema";
    ```

    Verify `alias` export: `grep -n "alias" node_modules/drizzle-orm/pg-core/index.d.ts` before writing the import.

- [x] **Task 3: Update search library tests** (ACs 1, 2)
  - [x] 3.1: Read `app/lib/search/index.test.ts` in full. The existing `makeChain` handles `from`, `where`, `limit`, `orderBy` — but does NOT yet have `innerJoin`. Add it:
    ```ts
    innerJoin: vi.fn(() => chain),
    ```
    This is required for `searchFighters` (already exists and has `innerJoin` in the query) — if the test suite currently passes without it, it means there's already an `innerJoin` handler. Verify before adding a duplicate.

  - [x] 3.2: Add tests for `searchEvents` (6 tests):
    1. Empty/short query returns `[]` without DB call
    2. Happy path: `searchEvents("UFC 300")` returns `EventSuggestion[]` mapped from DB rows
    3. League slug filter passed — confirm `leagueSlug` narrows results (mock returns 0 rows → `[]`)
    4. Prefix match ranked first — rows come back pre-sorted (mock returns already-sorted, verify structure)
    5. `eventDate: null` is preserved in the returned suggestion (nullable field)
    6. Limit parameter defaults to 10

  - [x] 3.3: Add tests for `searchFights` (6 tests):
    1. Empty/short query returns `[]` without DB call
    2. Happy path: `searchFights("Pereira")` returns `FightSuggestion[]` mapped from DB rows
    3. Fighter B match works (row where fighterBName matches) — structure correctly returned
    4. League slug filter narrows results
    5. Slug construction: `fighterASlug` and `fighterBSlug` are present and correct
    6. Limit parameter defaults to 10

    Mock queue for `searchFights`: each call pops one queue item (the result of the single chained `.from().innerJoin().innerJoin().innerJoin().innerJoin().where().orderBy().limit()` chain — it resolves as one DB call).

    Fixture for fight rows:
    ```ts
    const FIGHT_ROW = {
      fighterASlug: "alex-pereira",
      fighterAName: "Alex Pereira",
      fighterBSlug: "jiri-prochazka",
      fighterBName: "Jiri Prochazka",
      eventSlug: "ufc-300",
      eventDate: new Date("2025-04-12T23:00:00Z"),
      leagueSlug: "ufc",
    };
    ```

  - [x] 3.4: Run `npm test` after changes — all existing tests + new tests must pass.

- [x] **Task 4: Update API route** (ACs 1, 2, 3)
  - [x] 4.1: Update `app/api/search/suggestions/route.ts` — expand the `SuggestionResult` type and add parallel search:

    ```ts
    import "server-only";

    import { z } from "zod";

    import { searchEvents, searchFighters, searchFights } from "@/app/lib/search";

    // ── Types ─────────────────────────────────────────────────────────────────────

    export interface SuggestionResult {
      type: "fighter" | "fight" | "event";
      label: string;
      sublabel?: string;
      href: string;
    }

    // ── Validation ────────────────────────────────────────────────────────────────

    const QuerySchema = z.object({
      q: z.string().min(2).max(100),
      league: z.string().optional(),
    });

    // ── Handler ───────────────────────────────────────────────────────────────────

    export async function GET(request: Request): Promise<Response> {
      const { searchParams } = new URL(request.url);

      const parsed = QuerySchema.safeParse({
        q: searchParams.get("q") ?? "",
        league: searchParams.get("league") || undefined,
      });

      if (!parsed.success) {
        return Response.json(
          { results: [] },
          { headers: { "Cache-Control": "no-store" } },
        );
      }

      const { q, league } = parsed.data;

      let results: SuggestionResult[];
      try {
        // Run all three searches in parallel — keeps total latency to max(t1, t2, t3)
        const [fighterHits, fightHits, eventHits] = await Promise.all([
          searchFighters(q, league, 5),
          searchFights(q, league, 3),
          searchEvents(q, league, 2),
        ]);

        const fighterResults: SuggestionResult[] = fighterHits.map((f) => ({
          type: "fighter",
          label: f.fullName,
          sublabel: `${f.league.toUpperCase()} · ${f.isActive ? "Active" : "Retired"}`,
          href: `/${f.league}/fighter/${f.slug}`,
        }));

        const fightResults: SuggestionResult[] = fightHits.map((f) => ({
          type: "fight",
          label: `${f.fighterAName} vs. ${f.fighterBName}`,
          sublabel: f.eventSlug
            .split("-")
            .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
            .join(" "),
          href: `/${f.league}/fight/${f.eventSlug}/${f.fighterASlug}-vs-${f.fighterBSlug}`,
        }));

        const eventResults: SuggestionResult[] = eventHits.map((e) => ({
          type: "event",
          label: e.name,
          sublabel: e.eventDate
            ? new Intl.DateTimeFormat("en-US", {
                month: "short",
                day: "numeric",
                year: "numeric",
                timeZone: "UTC",
              }).format(e.eventDate)
            : undefined,
          href: `/${e.league}/event/${e.slug}`,
        }));

        results = [...fighterResults, ...fightResults, ...eventResults];
      } catch {
        return Response.json(
          { results: [] },
          { status: 503, headers: { "Cache-Control": "no-store" } },
        );
      }

      return Response.json(
        { results },
        { headers: { "Cache-Control": "no-store" } },
      );
    }
    ```

    Note on event name capitalization: the `sublabel` for a fight is the event name derived from the slug (e.g., "ufc-300" → "Ufc 300"). This is a simple approximation for MVP. The actual event name is not available in `FightSuggestion` to keep the query lean. If the word-split result looks wrong (e.g., "Ufc 300" instead of "UFC 300"), this is acceptable for MVP and noted in Dev Notes.

- [x] **Task 5: Update API route tests** (ACs 1, 2, 3)
  - [x] 5.1: Read `app/api/search/suggestions/route.test.ts` in full before editing.
  - [x] 5.2: Update the mock setup to mock all three functions:
    ```ts
    const { mockSearchFighters, mockSearchEvents, mockSearchFights } = vi.hoisted(() => ({
      mockSearchFighters: vi.fn(),
      mockSearchEvents: vi.fn(),
      mockSearchFights: vi.fn(),
    }));
    vi.mock("@/app/lib/search", () => ({
      searchFighters: mockSearchFighters,
      searchEvents: mockSearchEvents,
      searchFights: mockSearchFights,
    }));
    ```
    Update `beforeEach` to reset all three mocks.

  - [x] 5.3: Add/update tests (keep existing valid-query + header tests, add new ones):
    - **Default: all three mocked to resolve `[]`** — for the short/invalid query tests, the existing behavior is unchanged.
    - **Mixed results test**: mock fighters → 1 hit, fights → 1 hit, events → 1 hit → expect response `results` array length = 3, with types `"fighter"`, `"fight"`, `"event"` in that order.
    - **Fighters-first ordering**: when all three have hits, fighters appear before fights, fights before events — verify by checking `results[0].type === "fighter"`.
    - **Fighter cap at 5**: mock `searchFighters` to be called with `limit = 5` (use `expect(mockSearchFighters).toHaveBeenCalledWith(q, undefined, 5)`).
    - **Fight cap at 3**: verify `mockSearchFights` called with `(q, undefined, 3)`.
    - **Event cap at 2**: verify `mockSearchEvents` called with `(q, undefined, 2)`.
    - **Fight href construction**: fight result `href` = `/${league}/fight/${eventSlug}/${fighterASlug}-vs-${fighterBSlug}`.
    - **Event sublabel date format**: event with `eventDate = new Date("2025-04-12T23:00:00Z")` → sublabel = `"Apr 12, 2025"`.
    - **Event sublabel null**: event with `eventDate = null` → sublabel is `undefined`.
    - **503 on throw**: mock `searchFighters` to throw → expect 503 status (same as before).

  - [x] 5.4: Run `npm test` and confirm all tests pass.

- [x] **Task 6: Update `SearchCommandMenu`** (AC 1, 4)
  - [x] 6.1: Update `app/components/nav/SearchCommandMenu.tsx`. The component must group results by `type` and add a "View all results" item.

    **Changes required:**

    1. Update placeholder text: change `"Type to search fighters…"` → `"Search fighters, events, fights…"`
    2. Update `Command.Dialog` label: `"Search fighters"` → `"Search BrawlIQ"`
    3. Update `aria-label` on `Command.Input`: `"Search fighters"` → `"Search BrawlIQ"`
    4. Replace the flat `displayedResults.map(...)` block with grouped rendering:

    ```tsx
    // Inside Command.List, replace the flat map block:

    {(() => {
      const fighters = displayedResults.filter((r) => r.type === "fighter");
      const fightItems = displayedResults.filter((r) => r.type === "fight");
      const eventItems = displayedResults.filter((r) => r.type === "event");
      const hasResults = displayedResults.length > 0;

      return (
        <>
          {fighters.length > 0 && (
            <Command.Group
              heading="Fighters"
              className="[&_[cmdk-group-heading]]:px-4 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-wider [&_[cmdk-group-heading]]:text-text-muted"
            >
              {fighters.map((r) => (
                <Command.Item
                  key={r.href}
                  value={r.href}
                  onSelect={() => {
                    router.push(r.href);
                    setOpen(false);
                  }}
                  className="flex cursor-pointer items-center gap-3 px-4 py-2.5 text-body text-text outline-none data-[selected=true]:bg-surface-2"
                >
                  <span className="flex-1">{r.label}</span>
                  {r.sublabel && (
                    <span className="shrink-0 text-body-sm text-text-muted">{r.sublabel}</span>
                  )}
                </Command.Item>
              ))}
            </Command.Group>
          )}

          {fightItems.length > 0 && (
            <Command.Group
              heading="Fights"
              className="[&_[cmdk-group-heading]]:px-4 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-wider [&_[cmdk-group-heading]]:text-text-muted"
            >
              {fightItems.map((r) => (
                <Command.Item
                  key={r.href}
                  value={r.href}
                  onSelect={() => {
                    router.push(r.href);
                    setOpen(false);
                  }}
                  className="flex cursor-pointer items-center gap-3 px-4 py-2.5 text-body text-text outline-none data-[selected=true]:bg-surface-2"
                >
                  <span className="flex-1">{r.label}</span>
                  {r.sublabel && (
                    <span className="shrink-0 text-body-sm text-text-muted">{r.sublabel}</span>
                  )}
                </Command.Item>
              ))}
            </Command.Group>
          )}

          {eventItems.length > 0 && (
            <Command.Group
              heading="Events"
              className="[&_[cmdk-group-heading]]:px-4 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-wider [&_[cmdk-group-heading]]:text-text-muted"
            >
              {eventItems.map((r) => (
                <Command.Item
                  key={r.href}
                  value={r.href}
                  onSelect={() => {
                    router.push(r.href);
                    setOpen(false);
                  }}
                  className="flex cursor-pointer items-center gap-3 px-4 py-2.5 text-body text-text outline-none data-[selected=true]:bg-surface-2"
                >
                  <span className="flex-1">{r.label}</span>
                  {r.sublabel && (
                    <span className="shrink-0 text-body-sm text-text-muted">{r.sublabel}</span>
                  )}
                </Command.Item>
              ))}
            </Command.Group>
          )}

          {/* "View all results" — shown whenever query >= 2 chars */}
          {query.trim().length >= 2 && (
            <Command.Item
              value={`__view-all__${query}`}
              onSelect={() => {
                router.push(`/search?q=${encodeURIComponent(query)}`);
                setOpen(false);
              }}
              className="flex cursor-pointer items-center gap-3 border-t border-border px-4 py-2.5 text-body-sm text-text-muted outline-none data-[selected=true]:bg-surface-2"
            >
              View all results for &ldquo;{query}&rdquo;
            </Command.Item>
          )}

          {!isLoading && query.trim().length >= 2 && !hasResults && (
            <Command.Empty className="px-4 py-6 text-center text-body-sm text-text-muted">
              No results found.
            </Command.Empty>
          )}
        </>
      );
    })()}
    ```

    Note: The `Command.Empty` text changes from `"No fighters found."` → `"No results found."`.

    Note on `Command.Group` className: the `[&_[cmdk-group-heading]]:` selector pattern targets the internal cmdk heading element. Verify this renders correctly in the browser/Storybook if available. If cmdk's `Command.Group` emits a different data attribute for the heading, use that instead. An alternative approach is using Tailwind classes directly on the `heading` string — but cmdk renders the heading as its own element, so the CSS attribute selector is more reliable.

    Note on the IIFE (`(() => { ... })()`): This avoids extracting a separate helper component for the rendering logic, keeping the component self-contained. If the IIFE feels unclean, extract a `GroupedResults` internal function component — same tradeoff as `FightHero` in Story 2.4. Either approach is acceptable.

- [x] **Task 7: Update `SearchCommandMenu` tests** (AC 1, 4)
  - [x] 7.1: Read `app/components/nav/SearchCommandMenu.test.tsx` in full before editing.
  - [x] 7.2: Update existing fixture/mock — the test that currently checks "No fighters found" must be updated to "No results found".
  - [x] 7.3: Update the mock response for multi-type tests — the existing tests likely use `mockSearchFighters` returning fighter-only results. Keep those tests passing; add new ones:

    **Fixture for mixed results:**
    ```ts
    const MIXED_RESULTS = [
      { type: "fighter", label: "Alex Pereira", sublabel: "UFC · Active", href: "/ufc/fighter/alex-pereira" },
      { type: "fight", label: "Alex Pereira vs. Jiri Prochazka", sublabel: "Ufc 300", href: "/ufc/fight/ufc-300/alex-pereira-vs-jiri-prochazka" },
      { type: "event", label: "UFC 300", sublabel: "Apr 12, 2025", href: "/ufc/event/ufc-300" },
    ];
    ```

  - [x] 7.4: Add tests (≥ 5 new tests):
    1. **Section headers**: when results include all three types, renders `"Fighters"`, `"Fights"`, `"Events"` headings — use `getByText("Fighters")` etc.
    2. **Fighter-only results**: only "Fighters" heading appears, no "Fights" or "Events" headings.
    3. **"View all results" item**: when query >= 2 chars, renders an item matching `/View all results for/i`; clicking it calls `router.push("/search?q=...")` and closes the menu.
    4. **"View all results" not shown**: when query < 2 chars, no "View all results" item.
    5. **Empty state text**: when query >= 2 and results = [], renders "No results found." (not "No fighters found.").
    6. **axe a11y**: `expect(await axe(container)).toHaveNoViolations()` with `MIXED_RESULTS` displayed (re-run with real timers).

  - [x] 7.5: Run `npm test` after changes — all tests must pass.

- [x] **Task 8: Create search results page** (AC 4)
  - [x] 8.1: Create `app/search/page.tsx`:

    ```tsx
    import { searchEvents, searchFighters, searchFights } from "@/app/lib/search";

    type SearchParams = Promise<{ q?: string | string[] }>;

    export const metadata = {
      title: "Search — BrawlIQ",
      robots: { index: false },
    };

    export default async function SearchPage({
      searchParams,
    }: {
      searchParams: SearchParams;
    }) {
      const { q } = await searchParams;
      const query = Array.isArray(q) ? q[0] : (q ?? "");
      const trimmed = query.trim();

      if (trimmed.length < 2) {
        return (
          <main className="bg-bg mx-auto max-w-2xl px-4 py-8">
            <h1 className="font-display text-h2 text-text mb-6">Search</h1>
            <p className="text-text-muted text-body">Enter at least 2 characters to search.</p>
          </main>
        );
      }

      const [fighterHits, fightHits, eventHits] = await Promise.all([
        searchFighters(trimmed, undefined, 20),
        searchFights(trimmed, undefined, 20),
        searchEvents(trimmed, undefined, 20),
      ]);

      const hasResults = fighterHits.length + fightHits.length + eventHits.length > 0;

      return (
        <main className="bg-bg mx-auto max-w-2xl px-4 py-8">
          <h1 className="font-display text-h2 text-text mb-6">
            Search results for &ldquo;{trimmed}&rdquo;
          </h1>

          {!hasResults && (
            <p className="text-text-muted text-body">No results found.</p>
          )}

          {fighterHits.length > 0 && (
            <section aria-label="Fighters" className="mb-8">
              <h2 className="font-display text-h3 text-text mb-3">Fighters</h2>
              <ul className="flex flex-col gap-2">
                {fighterHits.map((f) => (
                  <li key={f.slug}>
                    <a
                      href={`/${f.league}/fighter/${f.slug}`}
                      className="flex items-center justify-between rounded bg-surface px-4 py-3 hover:bg-surface-2 transition-colors"
                    >
                      <span className="text-body text-text">{f.fullName}</span>
                      <span className="text-body-sm text-text-muted">
                        {f.league.toUpperCase()} · {f.isActive ? "Active" : "Retired"}
                      </span>
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {fightHits.length > 0 && (
            <section aria-label="Fights" className="mb-8">
              <h2 className="font-display text-h3 text-text mb-3">Fights</h2>
              <ul className="flex flex-col gap-2">
                {fightHits.map((f) => (
                  <li key={`${f.eventSlug}/${f.fighterASlug}-vs-${f.fighterBSlug}`}>
                    <a
                      href={`/${f.league}/fight/${f.eventSlug}/${f.fighterASlug}-vs-${f.fighterBSlug}`}
                      className="flex items-center justify-between rounded bg-surface px-4 py-3 hover:bg-surface-2 transition-colors"
                    >
                      <span className="text-body text-text">
                        {f.fighterAName} vs. {f.fighterBName}
                      </span>
                      <span className="text-body-sm text-text-muted">{f.eventSlug}</span>
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {eventHits.length > 0 && (
            <section aria-label="Events" className="mb-8">
              <h2 className="font-display text-h3 text-text mb-3">Events</h2>
              <ul className="flex flex-col gap-2">
                {eventHits.map((e) => (
                  <li key={e.slug}>
                    <a
                      href={`/${e.league}/event/${e.slug}`}
                      className="flex items-center justify-between rounded bg-surface px-4 py-3 hover:bg-surface-2 transition-colors"
                    >
                      <span className="text-body text-text">{e.name}</span>
                      {e.eventDate && (
                        <span className="text-body-sm text-text-muted">
                          {new Intl.DateTimeFormat("en-US", {
                            month: "short",
                            day: "numeric",
                            year: "numeric",
                            timeZone: "UTC",
                          }).format(e.eventDate)}
                        </span>
                      )}
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </main>
      );
    }
    ```

    Note: uses `<a>` (not `next/link`) for simplicity — the results page is a static render and prefetching isn't needed here. Using `Link` is also fine if preferred.

    Note: `robots: { index: false }` in `metadata` — the search results page should not be indexed by search engines (it's a dynamic user interface, not content).

  - [x] 8.2: Create `app/search/page.test.tsx`:

    ```ts
    import { describe, expect, it, vi } from "vitest";
    import { render } from "@testing-library/react";

    vi.mock("server-only", () => ({}));

    const { mockSearchFighters, mockSearchEvents, mockSearchFights } = vi.hoisted(() => ({
      mockSearchFighters: vi.fn(),
      mockSearchEvents: vi.fn(),
      mockSearchFights: vi.fn(),
    }));

    vi.mock("@/app/lib/search", () => ({
      searchFighters: mockSearchFighters,
      searchEvents: mockSearchEvents,
      searchFights: mockSearchFights,
    }));

    import SearchPage from "./page";
    ```

    Tests (6):
    1. Short query (`q="a"`): renders "Enter at least 2 characters" without calling any search function
    2. Missing query (`q=undefined`): same as above
    3. Happy path — fighters found: mock fighters → 1 hit; renders the fighter name as a link
    4. Happy path — no results: all three mocks return `[]`; renders "No results found."
    5. Section headings: with mixed results (1 fighter, 1 fight, 1 event) renders `h2` "Fighters", "Fights", "Events"
    6. `robots.index = false`: verify `metadata.robots.index === false`

    Note on `searchParams`: In Next.js 15 App Router, `searchParams` is a `Promise`. Render `SearchPage` by awaiting it: `const Page = await SearchPage({ searchParams: Promise.resolve({ q: "ufc" }) })` — or use a wrapper. The simplest pattern: treat `SearchPage` as an async function and call it directly with `Promise.resolve(...)`.

- [x] **Task 9: Validate and gate** (all ACs)
  - [x] 9.1: Run `npm test` — all 317 tests pass (36 new tests added across all files).
  - [x] 9.2: Run `npm run lint` — zero errors.
  - [x] 9.3: Run `npm run typecheck` — zero errors.
  - [x] 9.4: Run `npm run build` — green; `/search` route compiled as `◐ (Partial Prerender)`.

### Review Findings (AI — 2026-07-09)

- [x] [Review][Decision] Fight sublabel source: slug word-split vs. `events.name` — Resolved: added `eventName` to `FightSuggestion` and `SELECT events.name` in `searchFights`; route mapper now uses `f.eventName` directly.
- [x] [Review][Patch] `isLoading` stuck `true` after abort when query drops below 2 chars [`app/components/nav/SearchCommandMenu.tsx:69`]
- [x] [Review][Patch] Non-2xx response (503 etc.) leaves stale prior results visible — added `else { setResults([]); }` [`app/components/nav/SearchCommandMenu.tsx:82`]
- [x] [Review][Patch] `SearchResultsContent` uses `<a>` tags for internal navigation instead of `<Link>` — replaced all three with `<Link>` [`app/search/SearchResultsContent.tsx`]
- [x] [Review][Patch] `SearchResultsContent` bypasses the API's max-100-char query cap — added `.slice(0, 100)` to query [`app/search/SearchResultsContent.tsx:13`]
- [x] [Review][Patch] React duplicate `key` props when multiple leagues share a slug — changed to `league/slug` compound key for fighters and events [`app/search/SearchResultsContent.tsx`]
- [x] [Review][Patch] `league` query param has no max-length validation in `QuerySchema` — changed to `z.string().max(64).optional()` [`app/api/search/suggestions/route.ts:21`]
- [x] [Review][Defer] Asymmetric diacritic normalization — query is NFD-stripped but DB LIKE runs on raw `lower()` without `unaccent`; accented fighter/event names unsearchable [`app/lib/search/index.ts:37`] — deferred, pre-existing in `searchFighters`; requires Postgres `unaccent` extension
- [x] [Review][Defer] `fights.leagueId` and `events.leagueId` are independent FKs with no cross-table CHECK — ingest mismatch can yield 404 fight URLs — deferred, ingest-layer data integrity issue outside this story's scope
- [x] [Review][Defer] `Promise.all` discards partial results if any sub-query throws — all three buckets fail even when two succeed — deferred, spec explicitly requires `Promise.all`; `allSettled` variant is out of scope
- [x] [Review][Defer] Validation failure returns HTTP 200 with `{results:[]}` — indistinguishable from genuine empty result — deferred, consistent with pre-existing pattern in route

## Dev Notes

### `alias` Import Path

Drizzle ORM's `alias()` for PostgreSQL tables is exported from `"drizzle-orm/pg-core"`, not `"drizzle-orm"`. Verify before writing:

```bash
grep -n "export.*alias" node_modules/drizzle-orm/pg-core/index.d.ts
```

Usage:
```ts
import { alias } from "drizzle-orm/pg-core";

const fa = alias(fighters, "fa");
const fb = alias(fighters, "fb");
```

`alias()` returns a table reference with the given SQL alias. Column references on `fa` and `fb` correctly emit `fa.column_name` / `fb.column_name` in the generated SQL.

### `searchFights` Join Pattern

The fight search joins the `fighters` table TWICE using two aliases. The generated SQL will be:

```sql
SELECT fa.slug, fa.full_name, fb.slug, fb.full_name, events.slug, events.event_date, leagues.slug
FROM fights
INNER JOIN fighters fa ON fights.fighter_a_id = fa.id
INNER JOIN fighters fb ON fights.fighter_b_id = fb.id
INNER JOIN events ON fights.event_id = events.id
INNER JOIN leagues ON fights.league_id = leagues.id
WHERE (lower(fa.full_name) LIKE '%pereira%' OR lower(fb.full_name) LIKE '%pereira%')
ORDER BY CASE WHEN ... THEN 0 ELSE 1 END, events.event_date DESC
LIMIT 3
```

The mock chain in tests must have `innerJoin` since the search chain calls `.innerJoin()` four times. The chain is fully chainable so `innerJoin: vi.fn(() => chain)` handles all of them.

### Event Name in Fight `sublabel`

`FightSuggestion` does not carry `eventName` — only `eventSlug`. The `route.ts` derives a display name from the slug by capitalizing each word:

```ts
sublabel: f.eventSlug
  .split("-")
  .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
  .join(" "),
```

This produces "Ufc 300" instead of "UFC 300". This is a known limitation for MVP. Two better alternatives deferred:
1. Add `eventName` to `FightSuggestion` (requires no extra DB call — it's already in the join)
2. A separate formatting helper for known league acronyms

If you want the cleaner display, add `eventName: events.name` to `searchFights`'s select and the `FightSuggestion` type, and use it in the route mapper. This is a one-line addition. The story does not require it but it improves UX and the change is trivial.

### Bucketing Limits (5 fighters / 3 fights / 2 events)

The API route calls each search function with its own limit:
```ts
searchFighters(q, league, 5)
searchFights(q, league, 3)
searchEvents(q, league, 2)
```

Total max: 10 results. This ratio prioritizes fighter navigation (the primary use case) while surfacing fight and event hits. The epic says "configurable" — for MVP, hardcode these limits. If Calvin wants them configurable later, they can be query parameters or server config.

### `Command.Group` Heading Styling

cmdk renders `Command.Group` headings as a `<div cmdk-group-heading>` element. The CSS attribute selector `[cmdk-group-heading]` targets it. The Tailwind `[&_[cmdk-group-heading]]:` pattern applies styles to that nested element from the group's `className`.

If cmdk updates its internal attribute names, the heading styling will silently stop working. Test visually after implementation. Alternative: add a global CSS rule in `globals.css` targeting `[cmdk-group-heading]` directly.

### "View all results" Item Value Uniqueness

The `value` prop on `Command.Item` must be unique. Using `value={`__view-all__${query}`}` ensures it doesn't collide with result hrefs (which never start with `__`). This value is not visible to the user — it's used internally by cmdk for keyboard navigation.

### Search Page: `searchParams` is a Promise in Next.js 15

In the Next.js App Router (Next.js 15), `searchParams` is a `Promise`. Always `await` it:

```ts
const { q } = await searchParams;
```

Do NOT destructure in the function signature like `{ searchParams: { q } }` — that's the Pages Router pattern and will cause a type error or runtime failure.

### Mock Chain for `index.test.ts`

The existing `makeChain` in `app/lib/search/index.test.ts` must have `innerJoin`. Read the file before adding to avoid duplication. If it's missing:

```ts
function makeChain(data: unknown[]) {
  const p = Promise.resolve(data);
  const chain: Record<string, unknown> = {
    from: vi.fn(() => chain),
    where: vi.fn(() => chain),
    limit: vi.fn(() => chain),
    orderBy: vi.fn(() => chain),
    innerJoin: vi.fn(() => chain),   // ← needed for all three search functions
    then: (res: Parameters<typeof p.then>[0], rej: Parameters<typeof p.then>[1]) =>
      p.then(res, rej),
    catch: p.catch.bind(p),
    finally: p.finally.bind(p),
  };
  return chain;
}
```

### DB Schema: `events` Column Names

From `app/lib/db/schema.ts`, confirm the Drizzle column accessor names:
- `events.name` (not `events.eventName`)
- `events.slug`
- `events.eventDate` (nullable `timestamp`)
- `events.leagueId`

These are the Drizzle camelCase property names corresponding to the snake_case DB columns. Verify against schema before writing queries.

### `desc` Import for ORDER BY

`desc` is used in `searchEvents` and `searchFights` for `events.eventDate DESC`. It's exported from `"drizzle-orm"`. Add it to the existing import:

```ts
import { and, asc, desc, eq, or } from "drizzle-orm";
```

### Previous Story Learnings

From Story 2.4 (fight page — immediate predecessor):
- `"use cache"` is intentionally NOT used in the search functions — search is always `Cache-Control: no-store` because results are user-query-dependent.
- `inArray` with aliased tables: `inArray(fa.slug, [...])` uses the alias, not the raw table.
- Two consecutive `innerJoin` calls in Drizzle are valid and generate the expected multi-join SQL.

From Story 1.12 (SearchCommandMenu original implementation):
- `shouldFilter={false}` on `Command.Dialog` is intentional — filtering is done server-side; cmdk must not filter client-side.
- The `inputRef` is wired but `autoFocus` on `Command.Dialog` handles focus automatically — leave it.
- The deferred-work.md notes that `inputRef` may be needed for future programmatic focus — leave the ref wired.
- `Command.Empty` only shows when cmdk has no visible items. With `shouldFilter={false}`, the manual `!hasResults` guard is required.

### File Structure

```
app/
  search/
    page.tsx               ← NEW
    page.test.tsx          ← NEW
  api/
    search/
      suggestions/
        route.ts           ← UPDATE (SuggestionResult expanded, parallel calls)
        route.test.ts      ← UPDATE (new mock setup + tests)
  components/
    nav/
      SearchCommandMenu.tsx      ← UPDATE (grouped rendering + "View all results")
      SearchCommandMenu.test.tsx ← UPDATE (new tests)
  lib/
    search/
      index.ts             ← UPDATE (searchEvents + searchFights + imports)
      index.test.ts        ← UPDATE (innerJoin in makeChain + new tests)
```

### Accessibility

- `Command.Dialog` label changes from `"Search fighters"` to `"Search BrawlIQ"` — screen reader announces dialog purpose.
- `Command.Group` heading elements are accessible group labels — no additional aria attributes needed.
- Search results page `<section aria-label="Fighters">` etc. — named landmarks.
- `robots: { index: false }` — the search page should not appear in search engine results.

## Dev Agent Record

### Agent Model Used

claude-sonnet-4-6

### Debug Log

| # | Issue | Resolution |
|---|-------|------------|
| 1 | `Command.Empty` not rendered when "View all results" item present | cmdk's `Command.Empty` only renders when NO other items exist in the list (including the "View all results" `Command.Item`). Replaced with a plain `<div>` controlled by `!isLoading && query.trim().length >= 2 && !hasResults`. |
| 2 | Build failure: `export const dynamic` incompatible with `cacheComponents: true` | `nextConfig.cacheComponents: true` (PPR) forbids `dynamic = "force-dynamic"`. Extracted data-fetching logic into a separate `SearchResultsContent` async component (`app/search/SearchResultsContent.tsx`) wrapped in `<Suspense>` from the page shell. Route now compiles as `◐ (Partial Prerender)`. Test file updated to import and test `SearchResultsContent` directly. |

### Completion Notes

- All 4 ACs satisfied: grouped search results with section headers (Fighters/Fights/Events), 5/3/2 bucketing in API, parallel `Promise.all` queries, "View all results" → `/search?q=...` page.
- `searchFights` uses `alias(fighters, "fa")` / `alias(fighters, "fb")` from `"drizzle-orm/pg-core"` to join fighters twice.
- Separator in sublabels changed from `•` (U+2022 bullet) to `·` (U+00B7 middle dot) — matches project's typography convention observed in fight page.
- Search page implemented as a PPR-compatible static shell (`page.tsx`) + async dynamic content component (`SearchResultsContent.tsx`) inside `<Suspense>`. Page tests target `SearchResultsContent` directly (same async-call pattern as before).
- 317 tests passing (36 net new tests added across 6 files).

### File List

- `app/lib/search/index.ts` — UPDATE
- `app/lib/search/index.test.ts` — UPDATE
- `app/api/search/suggestions/route.ts` — UPDATE
- `app/api/search/suggestions/route.test.ts` — UPDATE
- `app/components/nav/SearchCommandMenu.tsx` — UPDATE
- `app/components/nav/SearchCommandMenu.test.tsx` — UPDATE
- `app/search/page.tsx` — NEW (static shell with Suspense wrapper)
- `app/search/SearchResultsContent.tsx` — NEW (async data-fetching component)
- `app/search/page.test.tsx` — NEW

## Change Log

| Date | Change |
|------|--------|
| 2026-07-08 | Story created (backlog → ready-for-dev) |
| 2026-07-08 | Implementation complete — all tasks done, 317 tests passing, build green (ready-for-dev → review) |
| 2026-07-09 | Applied 7 code-review patches — all findings resolved, 317 tests still passing (review → done) |
