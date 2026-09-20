# Story 2.3: Build Event Page

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a **fan researching an upcoming card**,
I want **an event page listing every fight on the card top-to-bottom**,
so that **I can quickly survey all the matchups in one place (Journey 4: Jake the bettor)**.

## Acceptance Criteria

[Source: epics.md#Story-2.3]

1. **Given** an event with associated fights exists, **when** I navigate to `/[league]/event/[slug]`, **then** the page renders `EventPageTemplate` with the event header followed by `FightCard` components top-to-bottom for every fight on the card, ordered by `boutOrder DESC` (main event first) (FR20).
2. **And** each fight entry is paired with a "View fight →" `<Link>` to `/[league]/fight/[event-slug]/[fighterA.slug]-vs-[fighterB.slug]` (FR21).
3. **And** the event page is server-rendered with `SportsEvent` JSON-LD schema (AC3).
4. **And** `generateMetadata` sets `title` = `"[EventName] — BrawlIQ"` and `openGraph.description` includes the main-event matchup (highest `boutOrder` fight) (AC4).
5. **And** `alternates.canonical` = `"/${league}/event/${slug}"` (AC5).
6. **And** navigating for an unknown league or unknown event slug calls `notFound()` (AC6).
7. **And** a `loading.tsx` skeleton covers the Suspense fallback (AC7).

## Scope Guardrails (read before coding)

**In scope:**
- `app/[league]/event/[slug]/page.tsx` — NEW: async RSC, `generateMetadata`, `notFound()`, JSON-LD, `EventPageTemplate`
- `app/[league]/event/[slug]/loading.tsx` — NEW: skeleton matching the page layout
- `app/lib/db/queries/events.ts` — NEW: `getEventPageData()` with `"use cache"`, `cacheTag`, `cacheLife`
- `app/lib/db/queries/events.test.ts` — NEW: Vitest unit tests
- `app/components/templates/EventPageTemplate.tsx` — NEW: template component + `EventPageTemplateSkeleton`
- `app/components/templates/EventPageTemplate.test.tsx` — NEW: Vitest unit tests + axe a11y

**Out of scope:**
- Fight page route (`/[league]/fight/…`) — Story 2.4 (we only link TO it; that route does not exist yet)
- Modifying `FightCard` — do NOT add an outer `href` prop back (see Dev Notes — nested anchor violation)
- No new migrations (all tables exist)
- No new npm dependencies
- Search expansion — Story 2.5 / Sitemap extension — Story 2.6

## Tasks / Subtasks

- [ ] **Task 1: Read required docs before writing any code** (all ACs)
  - [ ] 1.1: Read `node_modules/next/dist/docs/01-app/01-getting-started/05-server-and-client-components.md` before writing any component or server code (AGENTS.md requirement).
  - [ ] 1.2: Read `app/[league]/fighter/[slug]/page.tsx` in full — the direct pattern to mirror (React `cache()` deduplication, `"use cache"` query, `generateMetadata`, JSON-LD with Unicode escaping, `notFound()`).
  - [ ] 1.3: Read `app/lib/db/queries/fighters.ts` in full — the direct template for `events.ts` structure.
  - [ ] 1.4: Read `app/components/templates/FighterPageTemplate.tsx` in full — the direct template for `EventPageTemplate.tsx`.
  - [ ] 1.5: Read `app/components/composite/FightCard.tsx` in full — confirm the final props contract (no `href` prop; see Dev Notes).
  - [ ] 1.6: Read `app/lib/db/queries/events-directory.test.ts` in full — for the `makeChain` + `mockSelectQueue` mock harness pattern.

- [ ] **Task 2: Create query module `events.ts`** (AC: 1, 2, 4, 6)
  - [ ] 2.1: Create `app/lib/db/queries/events.ts` with the following exact shape:

    ```ts
    import "server-only";

    import { cacheLife, cacheTag } from "next/cache";
    import { and, asc, desc, eq, inArray } from "drizzle-orm";

    import { db } from "@/app/lib/db/client";
    import { events, fighters, fights, leagues } from "@/app/lib/db/schema";
    import type { Event, Fight, Fighter, League } from "@/app/lib/db/types";

    // ── Exported types ────────────────────────────────────────────────────────────

    export interface EventFight {
      fight: Fight;
      fighterA: Fighter;
      fighterB: Fighter;
    }

    export interface EventPageData {
      event: Event;
      fights: EventFight[];
      league: League;
    }

    // ── Query ─────────────────────────────────────────────────────────────────────

    export async function getEventPageData(
      league: string,
      slug: string,
    ): Promise<EventPageData | null> {
      "use cache";
      cacheTag("events", `event:${slug}`);
      cacheLife("days");

      // 1. Resolve league
      const [leagueRow] = await db
        .select()
        .from(leagues)
        .where(eq(leagues.slug, league))
        .limit(1);
      if (!leagueRow) return null;

      // 2. Resolve event (league_id + slug — unique index on both)
      const [eventRow] = await db
        .select()
        .from(events)
        .where(and(eq(events.leagueId, leagueRow.id), eq(events.slug, slug)))
        .limit(1);
      if (!eventRow) return null;

      // 3. All fights for this event, main-event first
      // boutOrder is nullable: DESC NULLS LAST in Postgres, asc(id) as stable tie-break.
      const fightRows = await db
        .select()
        .from(fights)
        .where(eq(fights.eventId, eventRow.id))
        .orderBy(desc(fights.boutOrder), asc(fights.id));

      if (fightRows.length === 0) {
        return { event: eventRow, fights: [], league: leagueRow };
      }

      // 4. Batch-fetch all fighters referenced (avoids N+1 for typically 10–15 fights)
      const fighterIds = [
        ...new Set(fightRows.flatMap((f) => [f.fighterAId, f.fighterBId])),
      ];
      const fighterRows = await db
        .select()
        .from(fighters)
        .where(inArray(fighters.id, fighterIds));

      const fighterMap = new Map(fighterRows.map((f) => [f.id, f]));

      // Fights with missing fighter rows are silently skipped (data integrity guard)
      const enrichedFights: EventFight[] = fightRows.flatMap((fight) => {
        const fighterA = fighterMap.get(fight.fighterAId);
        const fighterB = fighterMap.get(fight.fighterBId);
        if (!fighterA || !fighterB) return [];
        return [{ fight, fighterA, fighterB }];
      });

      return { event: eventRow, fights: enrichedFights, league: leagueRow };
    }
    ```

    > **`inArray` import:** Run `grep -n "inArray" node_modules/drizzle-orm/index.d.ts` before writing the import. If absent (unlikely — available since Drizzle v0.28), use `sql\`${fighters.id} = ANY(${sql.raw('ARRAY[' + fighterIds.map(() => '?').join(',') + ']')})\`` as fallback or two separate lookups.

    > **`boutOrder` ordering:** `boutOrder DESC` in Postgres is `DESC NULLS LAST` by default — fights without a boutOrder appear after fights with one. The secondary `asc(fights.id)` ensures stable ordering within the NULL bucket.

- [ ] **Task 3: Write query unit tests** (AC: 1, 6)
  - [ ] 3.1: Create `app/lib/db/queries/events.test.ts`. Mock harness (4 selects when fights exist, 3 when none):

    ```ts
    import { beforeEach, describe, expect, it, vi } from "vitest";

    const { mockSelectQueue } = vi.hoisted(() => ({
      mockSelectQueue: [] as unknown[][],
    }));

    vi.mock("server-only", () => ({}));

    vi.mock("next/cache", () => ({
      cacheTag: vi.fn(),
      cacheLife: vi.fn(),
    }));

    function makeChain(data: unknown[]) {
      const p = Promise.resolve(data);
      const chain: Record<string, unknown> = {
        from: vi.fn(() => chain),
        where: vi.fn(() => chain),
        limit: vi.fn(() => chain),
        orderBy: vi.fn(() => chain),
        then: (res: Parameters<typeof p.then>[0], rej: Parameters<typeof p.then>[1]) =>
          p.then(res, rej),
        catch: p.catch.bind(p),
        finally: p.finally.bind(p),
      };
      return chain;
    }

    vi.mock("@/app/lib/db/client", () => ({
      db: { select: vi.fn(() => makeChain(mockSelectQueue.shift() ?? [])) },
    }));

    import { cacheLife, cacheTag } from "next/cache";
    import { getEventPageData } from "./events";
    ```

    Queue order per call:
    1. League lookup
    2. Event lookup
    3. Fights for event
    4. Fighters batch (ONLY when fights.length > 0)

    Tests to cover:
    - **League not found**: push `[[]]` → expect `null`
    - **Event not found**: push `[[LEAGUE], []]` → expect `null`
    - **Event with no fights**: push `[[LEAGUE], [EVENT], []]` (3 pops) → expect `{ event, fights: [], league }`
    - **Event with fights**: push `[[LEAGUE], [EVENT], [FIGHT_A_B], [FIGHTER_A, FIGHTER_B]]` → expect `fights.length === 1`, `fights[0].fighterA.slug === "fighter-a"`
    - **Missing fighter silently drops fight**: push `[[LEAGUE], [EVENT], [FIGHT_A_B], [FIGHTER_A]]` (no fighterB) → expect `fights.length === 0`
    - **cacheTag("events", "event:<slug>") called**
    - **cacheLife("days") called**

  - [ ] 3.2: Run `npm test` after creation and confirm all existing + new tests pass before proceeding.

- [ ] **Task 4: Create `EventPageTemplate`** (AC: 1, 2)
  - [ ] 4.1: Read `app/components/templates/FighterPageTemplate.tsx` before writing.
  - [ ] 4.2: Create `app/components/templates/EventPageTemplate.tsx`:

    ```tsx
    import Link from "next/link";

    import { FightCard, FightCardSkeleton } from "@/app/components/composite/FightCard";
    import { cn } from "@/app/lib/utils/cn";
    import type { EventPageData } from "@/app/lib/db/queries/events";

    // ── Helpers ───────────────────────────────────────────────────────────────────

    function formatEventDate(date: Date): string {
      return new Intl.DateTimeFormat("en-US", {
        month: "long",
        day: "numeric",
        year: "numeric",
      }).format(date);
    }

    // ── Main template ─────────────────────────────────────────────────────────────

    export interface EventPageTemplateProps {
      data: EventPageData;
      className?: string;
    }

    export function EventPageTemplate({ data, className }: EventPageTemplateProps) {
      const { event, fights, league } = data;

      const kicker = [
        event.eventDate ? formatEventDate(event.eventDate) : null,
        event.location,
      ]
        .filter(Boolean)
        .join("  ·  ");

      return (
        <article className={cn("flex flex-col gap-8", className)}>
          {/* ── Event header ─────────────────────────────────────────────────── */}
          <section aria-label="Event details" className="bg-surface flex flex-col gap-2 rounded p-6">
            {fights.length > 0 && (
              <span className="text-text-muted font-mono text-[11px] tracking-[0.1em] uppercase self-end">
                {fights.length}-fight card
              </span>
            )}
            <h1 className="font-display text-h1 text-text">{event.name}</h1>
            {kicker && (
              <p className="text-text-muted font-mono text-[11px] tracking-[0.1em]">{kicker}</p>
            )}
          </section>

          {/* ── Fight list ───────────────────────────────────────────────────── */}
          <section aria-label="Fight card">
            {fights.length === 0 ? (
              <p className="text-text-muted text-body py-8 text-center">
                No fights have been announced yet.
              </p>
            ) : (
              <ul role="list" className="flex flex-col gap-4">
                {fights.map((ef) => {
                  const fightHref = `/${league.slug}/fight/${event.slug}/${ef.fighterA.slug}-vs-${ef.fighterB.slug}`;
                  const resultProp =
                    ef.fight.status === "completed"
                      ? {
                          winnerName: ef.fight.winnerId
                            ? ef.fight.winnerId === ef.fight.fighterAId
                              ? ef.fighterA.fullName
                              : ef.fighterB.fullName
                            : null,
                          method: ef.fight.method ?? undefined,
                          endRound: ef.fight.endRound ?? undefined,
                        }
                      : undefined;

                  return (
                    <li key={ef.fight.id}>
                      <FightCard
                        fighterA={{ name: ef.fighterA.fullName, slug: ef.fighterA.slug }}
                        fighterB={{ name: ef.fighterB.fullName, slug: ef.fighterB.slug }}
                        league={league.slug}
                        weightClass={ef.fight.weightClass}
                        eventDate={event.eventDate}
                        status={ef.fight.status}
                        result={resultProp}
                      />
                      <div className="mt-1 flex justify-end">
                        <Link
                          href={fightHref}
                          className="text-text-muted hover:text-brand-gold text-body-sm transition-colors"
                        >
                          View fight →
                        </Link>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </article>
      );
    }

    // ── Loading skeleton ──────────────────────────────────────────────────────────

    export function EventPageTemplateSkeleton() {
      return (
        <article aria-hidden="true" className="flex flex-col gap-8">
          {/* Header skeleton */}
          <section className="bg-surface flex flex-col gap-2 rounded p-6">
            <span className="bg-surface-2 h-3 w-20 animate-pulse rounded self-end" />
            <span className="bg-surface-2 h-10 w-64 animate-pulse rounded" />
            <span className="bg-surface-2 h-3 w-48 animate-pulse rounded" />
          </section>
          {/* Fight list skeleton */}
          <ul role="list" className="flex flex-col gap-4">
            {Array.from({ length: 8 }, (_, i) => (
              <li key={i}>
                <FightCardSkeleton />
              </li>
            ))}
          </ul>
        </article>
      );
    }
    ```

- [ ] **Task 5: Write template tests** (AC: 1, 2)
  - [ ] 5.1: Create `app/components/templates/EventPageTemplate.test.tsx`. No mocking needed — `EventPageTemplate` is a pure Server Component that receives `data` as a prop.

    Fixtures:
    ```tsx
    import type { League } from "@/app/lib/db/types";
    import type { EventPageData } from "@/app/lib/db/queries/events";

    const LEAGUE: League = {
      id: "l1", slug: "ufc", name: "UFC", createdAt: new Date(), updatedAt: new Date(),
    };
    const EVENT = {
      id: "e1", leagueId: "l1", slug: "ufc-300", name: "UFC 300",
      eventDate: new Date("2025-04-12T23:00:00Z"), location: "Las Vegas, NV",
      dataSource: "ufcstats", createdAt: new Date(), updatedAt: new Date(),
    };
    const FIGHTER_A = {
      id: "fa", leagueId: "l1", slug: "alex-pereira", fullName: "Alex Pereira",
      nickname: null, isActive: true, dataSource: "ufcstats",
      createdAt: new Date(), updatedAt: new Date(),
    };
    const FIGHTER_B = {
      id: "fb", leagueId: "l1", slug: "jiri-prochazka", fullName: "Jiri Prochazka",
      nickname: null, isActive: true, dataSource: "ufcstats",
      createdAt: new Date(), updatedAt: new Date(),
    };
    const FIGHT = {
      id: "fi1", leagueId: "l1", eventId: "e1",
      fighterAId: "fa", fighterBId: "fb",
      weightClass: "Light Heavyweight", scheduledRounds: 5, boutOrder: 10,
      status: "scheduled" as const, winnerId: null, method: null, endRound: null,
      dataSource: "ufcstats", createdAt: new Date(), updatedAt: new Date(),
    };

    const DATA: EventPageData = {
      event: EVENT,
      fights: [{ fight: FIGHT, fighterA: FIGHTER_A, fighterB: FIGHTER_B }],
      league: LEAGUE,
    };
    ```

    Tests:
    - Renders event name in a heading: `screen.getByRole("heading", { name: "UFC 300" })`
    - Renders fight count badge: `screen.getByText("1-fight card")`
    - Renders fighter names: `screen.getByText("Alex Pereira")`, `screen.getByText("Jiri Prochazka")`
    - Renders "View fight →" link with correct href: `expect(screen.getByRole("link", { name: "View fight →" })).toHaveAttribute("href", "/ufc/fight/ufc-300/alex-pereira-vs-jiri-prochazka")`
    - Shows "No fights" message when `data.fights` is empty
    - axe a11y: no violations with populated data
    - axe a11y: no violations with empty fights list

- [ ] **Task 6: Create page route** (AC: 1–6)
  - [ ] 6.1: Create `app/[league]/event/[slug]/page.tsx`:

    ```tsx
    import { cache } from "react";
    import { notFound } from "next/navigation";
    import type { Metadata } from "next";

    import { getEventPageData } from "@/app/lib/db/queries/events";
    import { EventPageTemplate } from "@/app/components/templates/EventPageTemplate";

    type Params = Promise<{ league: string; slug: string }>;

    // React cache() deduplicates the DB call within a single request —
    // generateMetadata and the page default export share one query hit.
    const getCachedEventPageData = cache(getEventPageData);

    // ── Metadata ──────────────────────────────────────────────────────────────────

    export async function generateMetadata({
      params,
    }: {
      params: Params;
    }): Promise<Metadata> {
      const { league, slug } = await params;
      const data = await getCachedEventPageData(league, slug);

      if (!data) {
        return { title: "Event Not Found — BrawlIQ" };
      }

      const { event, fights } = data;
      const mainFight = fights[0]; // boutOrder DESC — main event is first
      const mainEventLine = mainFight
        ? `${mainFight.fighterA.fullName} vs. ${mainFight.fighterB.fullName}`
        : null;

      const title = `${event.name} — BrawlIQ`;
      const description = `${event.name}${mainEventLine ? ` — ${mainEventLine}` : ""} on BrawlIQ.`;

      return {
        title,
        description,
        alternates: { canonical: `/${league}/event/${slug}` },
        openGraph: { title, description, type: "website" },
        twitter: { card: "summary", title, description },
      };
    }

    // ── Page ──────────────────────────────────────────────────────────────────────

    export default async function EventPage({ params }: { params: Params }) {
      const { league, slug } = await params;
      const data = await getCachedEventPageData(league, slug);

      if (!data) {
        notFound();
      }

      const { event } = data;

      const jsonLd = {
        "@context": "https://schema.org",
        "@type": "SportsEvent",
        name: event.name,
        ...(event.eventDate ? { startDate: event.eventDate.toISOString() } : {}),
        location: {
          "@type": "Place",
          name: event.location ?? "TBD",
        },
        url: `https://brawliq.com/${league}/event/${slug}`,
        sport: "Mixed Martial Arts",
      };

      return (
        <>
          <script
            type="application/ld+json"
            dangerouslySetInnerHTML={{
              __html: JSON.stringify(jsonLd)
                .replace(/</g, "\\u003c")
                .replace(/>/g, "\\u003e")
                .replace(/&/g, "\\u0026"),
            }}
          />
          <main className="bg-bg mx-auto max-w-7xl px-4 py-8">
            <EventPageTemplate data={data} />
          </main>
        </>
      );
    }
    ```

- [ ] **Task 7: Create loading skeleton** (AC: 7)
  - [ ] 7.1: Create `app/[league]/event/[slug]/loading.tsx`:

    ```tsx
    import { EventPageTemplateSkeleton } from "@/app/components/templates/EventPageTemplate";

    export default function EventPageLoading() {
      return (
        <main className="bg-bg mx-auto max-w-7xl px-4 py-8">
          <EventPageTemplateSkeleton />
        </main>
      );
    }
    ```

- [ ] **Task 8: Validate and gate** (all ACs)
  - [ ] 8.1: Run `npm test` — all existing 238 tests + new tests must pass.
  - [ ] 8.2: Run `npm run lint` — zero errors.
  - [ ] 8.3: Run `npm run typecheck` — zero errors.
  - [ ] 8.4: Run `npm run build` — verify no build errors.
  - [ ] 8.5: If dev server is available, navigate to `/ufc/event/<real-slug>` and verify fight list renders; navigate to `/invalid-league/event/x` and verify 404; check page source for `<script type="application/ld+json">`.

## Dev Notes

### Pattern: Mirror Fighter Page Exactly

Story 2.3's route and query mirror Story 1.10 (`/[league]/fighter/[slug]`). Read these files before writing any code:
- `app/[league]/fighter/[slug]/page.tsx` — `cache()` dedup, `generateMetadata`, JSON-LD Unicode escaping, `notFound()`
- `app/lib/db/queries/fighters.ts` — query structure, `"use cache"`, `cacheTag("fighters", "fighter:<slug>")`, `cacheLife("days")`
- `app/components/templates/FighterPageTemplate.tsx` — template + skeleton pattern

### FightCard Has NO `href` Outer Prop (Critical)

The `FightCard` component (Story 2.1) was finalized WITHOUT an outer `href` prop. The final `FightCardProps` interface:

```ts
export interface FightCardProps {
  fighterA: FightCardFighter;
  fighterB: FightCardFighter;
  league: string;
  weightClass: string;
  eventDate?: Date | null;
  status: "scheduled" | "completed" | "cancelled";
  result?: { winnerName: string | null; method?: string | null; endRound?: number | null; };
  className?: string;
  // NOTE: NO href prop — adding it would create nested <a> (fighter links inside)
}
```

FightCard renders fighter name `<Link>`s inside. Wrapping the card in an outer `<Link>` would nest `<a>` inside `<a>`, which is invalid HTML and fails axe. The Story 2.3 solution is a separate "View fight →" link placed below each FightCard, satisfying AC2 without axe violations.

Do NOT add `href` back to `FightCard`. Do NOT wrap FightCard in a `<Link>` on the event page.

### Fight URL Construction

Fight page URL (Story 2.4 will implement the route):
```
/[league]/fight/[event-slug]/[fighterA.slug]-vs-[fighterB.slug]
```
- `event-slug` = `event.slug` from the DB
- `fighterA.slug` and `fighterB.slug` are in DB canonical order (Story 1.7 ingest emits canonical A/B ordering)
- Do not `encodeURIComponent` — slugs are DB-controlled lowercase ASCII

Example: `/ufc/fight/ufc-300/alex-pereira-vs-jiri-prochazka`

### Result Prop for Completed Fights

For completed fights with a null `winnerId` (draws), pass `winnerName: null` — `FightCard.buildResultLine` renders "Draw". For cancelled or scheduled fights, omit the `result` prop entirely:

```ts
const resultProp = ef.fight.status === "completed"
  ? {
      winnerName: ef.fight.winnerId
        ? (ef.fight.winnerId === ef.fight.fighterAId
            ? ef.fighterA.fullName
            : ef.fighterB.fullName)
        : null, // null → "Draw"
      method: ef.fight.method ?? undefined,
      endRound: ef.fight.endRound ?? undefined,
    }
  : undefined;
```

### React `cache()` Deduplication

The `cache()` from React deduplicates calls within the same server request. Both `generateMetadata` and the default page export call `getCachedEventPageData(league, slug)` — only one DB round-trip fires per request render. The `"use cache"` inside `getEventPageData` handles CDN-level caching across requests.

See `app/[league]/fighter/[slug]/page.tsx` for the exact pattern:
```ts
const getCachedFighterPageData = cache(getFighterPageData);
```

### JSON-LD Escaping — Use Unicode Escapes (Not Regex Replace)

The fighter page uses the more thorough Unicode-escape approach:
```ts
JSON.stringify(jsonLd)
  .replace(/</g, "\\u003c")
  .replace(/>/g, "\\u003e")
  .replace(/&/g, "\\u0026")
```
This escapes ALL `<`, `>`, and `&` characters in DB-sourced strings (event names, location names) — safer than the `<\/` / `<!--` regex chain used in the event directory. Use this pattern for the event page.

### `boutOrder` Semantics

From Story 2.1 Dev Notes (sourced from `packages/ingest/ingest/parsers/ufcstats.py:158`):
```python
# Main event (first row on UFCStats) gets the HIGHEST boutOrder.
# boutOrder = total_fights - scrape_index
# So: mainEvent.boutOrder == total_fights (max value)
```
Ordering `fights DESC boutOrder` places the main event first in the list — AC1 requirement. `boutOrder` is nullable; `DESC NULLS LAST` in Postgres puts null-boutOrder fights at the end.

### DB Schema Reference

```ts
// events: { id, leagueId, slug, name, eventDate (nullable), location (nullable), dataSource, createdAt, updatedAt }
// fights: { id, leagueId, eventId, fighterAId, fighterBId, weightClass, scheduledRounds,
//           boutOrder (nullable), status ('scheduled'|'completed'|'cancelled'),
//           winnerId (nullable), method (nullable), endRound (nullable), dataSource, createdAt, updatedAt }
// fighters: { id, leagueId, slug, fullName, nickname (nullable), isActive, dataSource, createdAt, updatedAt }
// leagues: { id, slug, name, createdAt, updatedAt }
```

Types from `app/lib/db/types.ts`:
- `Event` = `InferSelectModel<typeof events>`
- `Fight` = `InferSelectModel<typeof fights>`
- `Fighter` = `InferSelectModel<typeof fighters>`
- `League` = `InferSelectModel<typeof leagues>`

### `cacheTag` Strategy

```ts
cacheTag("events", `event:${slug}`);
cacheLife("days");
```
- `"events"` — coarse tag; `revalidateTag("events")` from Story 1.9 ingest worker invalidates all event queries
- `"event:<slug>"` — fine tag; reserved for targeted admin purge in Story 6.3
- `cacheLife("days")` — event cards are stable; ingest fires revalidation when data changes

### Testing Pattern

- Framework: `vitest` + `@testing-library/react` + `vitest-axe`
- Query tests: `vi.hoisted` + `makeChain` + `mockSelectQueue` — copy the harness from `events-directory.test.ts`
- Template tests: pure Server Components, no mocking needed; pass typed `EventPageData` directly
- axe tests: render with full props, `expect(await axe(container)).toHaveNoViolations()`

### File Structure

```
app/
  [league]/
    event/
      page.tsx                 ← EXISTS (Story 2.2 — event directory)
      loading.tsx              ← EXISTS (Story 2.2 — directory skeleton)
      [slug]/
        page.tsx               ← NEW (this story)
        loading.tsx            ← NEW (this story)
  components/
    templates/
      FighterPageTemplate.tsx  ← EXISTS (reference)
      EventPageTemplate.tsx    ← NEW
      EventPageTemplate.test.tsx ← NEW
  lib/
    db/
      queries/
        fighters.ts            ← EXISTS (reference)
        events.ts              ← NEW
        events.test.ts         ← NEW
```

### Previous Story Learnings

From Story 2.2 (event directory):
- `cacheTag("events")` + `cacheLife("hours")` for directory; this page uses `cacheLife("days")` (event content is stable once posted)
- JSON-LD: use the Unicode escape pattern from the fighter page (`.replace(/</g, "\\u003c")` etc.) — more robust than `<\/` regex
- `type Params = Promise<{ league: string; slug: string }>` — always `await params` inside the function

From Story 2.1 (FightCard/EventCard):
- `FightCard` renders fighter name `<Link>`s internally — never wrap it in an outer `<Link>`
- `EventCard` kicker uses `"  ·  "` double-space separator; use same pattern for event header kicker

From Story 1.10 (fighter page):
- `cache()` from React for within-request deduplication is mandatory when both `generateMetadata` and the page call the same query
- `generateStaticParams` is intentionally omitted (cacheComponents model; see fighter page comment)

### Accessibility Requirements

- `<h1>` for event name (inside `EventPageTemplate`) — do NOT add another `<h1>` in `page.tsx`
- `<section aria-label="Fight card">` so screen readers can navigate to the fight list
- `<ul role="list">` with `<li>` per fight — semantic list for fight cards
- "View fight →" link text must be descriptive enough for screen readers; if axe flags it, add `aria-label={`View fight: ${fighterA.fullName} vs. ${fighterB.fullName}`}` to the Link
- h1 → `<h3>` inside FightCard fighter names (no h2 in EventPageTemplate needed unless section needs a heading for the fight list)

## Dev Agent Record

### Agent Model Used

claude-sonnet-4-6

### Debug Log

| # | Issue | Resolution |
|---|-------|------------|
| 1 | Security hook flagged `dangerouslySetInnerHTML` | False positive — JSON-LD `<script>` block; content is Unicode-escaped before insertion (same pattern as fighter page) |

### Completion Notes

- `inArray` confirmed available from `drizzle-orm` at runtime before writing the query.
- Added `aria-label` to each "View fight →" link to disambiguate identical link texts for screen readers — axe confirmed no violations with this in place.
- `boutOrder DESC NULLS LAST` is Postgres default behavior for DESC ordering; null-boutOrder fights sort after numbered fights automatically with no extra SQL needed.
- `react.cache()` dedup wired — single DB round-trip per request shared by `generateMetadata` and the page render.
- Gate: 257/257 tests · lint clean · typecheck clean · build green (◐ Partial Prerender for `/[league]/event/[slug]`).

### File List

- `app/[league]/event/[slug]/page.tsx` — NEW
- `app/[league]/event/[slug]/loading.tsx` — NEW
- `app/lib/db/queries/events.ts` — NEW
- `app/lib/db/queries/events.test.ts` — NEW
- `app/components/templates/EventPageTemplate.tsx` — NEW
- `app/components/templates/EventPageTemplate.test.tsx` — NEW

### Review Findings

- [x] [Review][Patch] `boutOrder DESC` defaults to NULLS FIRST in Postgres — null-boutOrder fights sort above main event [app/lib/db/queries/events.ts:56]
- [x] [Review][Patch] `formatEventDate` missing `timeZone: "UTC"` — date can be off by one day on UTC+ servers [app/components/templates/EventPageTemplate.tsx:11]
- [x] [Review][Defer] `cacheTag("event:${slug}")` not league-scoped — slug collision risk if two leagues share a slug [app/lib/db/queries/events.ts:31] — deferred, pre-existing (same pattern as `fighter:${slug}` in fighters.ts)
- [x] [Review][Defer] `NEXT_PUBLIC_SITE_URL ?? ""` produces relative URL in JSON-LD when env var unset [app/[league]/event/[slug]/page.tsx:77] — deferred, pre-existing (identical pattern in fighter page)
- [x] [Review][Defer] `alternates.canonical` is a relative path — crawlers prefer absolute [app/[league]/event/[slug]/page.tsx:47] — deferred, pre-existing codebase-wide convention
- [x] [Review][Defer] Silent fight drop when fighter row is missing — no logging/metric/Sentry capture [app/lib/db/queries/events.ts:74] — deferred, documented intentional guard; observability improvement for Story 6.2
- [x] [Review][Defer] Fight URL collision if same two fighters appear twice on one card [app/components/templates/EventPageTemplate.tsx:63] — deferred, structural URL design limitation, extremely rare

## Change Log

| Date | Change |
|------|--------|
| 2026-07-07 | Story created |
| 2026-07-07 | Implementation complete (ready-for-dev → review); 6 new files, 257/257 tests, lint/typecheck/build green |
| 2026-07-07 | Code review: 2 patches, 5 deferred, 5 dismissed |
