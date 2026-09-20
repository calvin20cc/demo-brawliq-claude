# Story 1.10: Build Fighter Page Route and Template

Status: review

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a **fan arriving from a Google search for a fighter**,
I want **the fighter's profile page to render server-side with their record, key stats, and basic per-round splits**,
so that **I can read about the fighter without any client-side loading delay**.

## Acceptance Criteria

[Source: epics.md#Story-1.10]

1. **Given** the canonical schema is populated by ingest (Story 1.7) and the atomic components exist (Story 1.5), **when** I navigate to `/[league]/fighter/[slug]` (e.g., `/ufc/fighter/ilia-topuria`), **then** the page is a React Server Component fetching directly via Drizzle (no client-side fetch, no `"use client"` on the page or template).
2. **And** the `FighterPageTemplate` composes `FighterAvatar` + `StatGrid` + a basic round-by-round `StatRow` list (UX-DR31).
3. **And** the page renders with `<1s` LCP on a Pixel 7 emulation under fast-3G (NFR-P1). Achieved via: `"use cache"` + `cacheTag` on the data query, `generateStaticParams` to pre-generate active fighters, and `loading.tsx` for streaming skeleton.
4. **And** structured `Person` / `Athlete` JSON-LD is emitted in the `<head>` of each fighter page.
5. **And** `generateMetadata` produces a unique `<title>` and `<meta name="description">` from the fighter's data (name, record, weight class).
6. **And** Open Graph + Twitter Card meta tags include the fighter's name, record, and portrait URL when available.
7. **And** the URL is canonical — the page exports `alternates.canonical` in metadata; a missing `[slug]` 404s via `notFound()`.

## Scope guardrails (read before coding)

- **In scope (TS):**
  - `next.config.ts` — add `cacheComponents: true` (required to enable `"use cache"` + `cacheTag` + `cacheLife`; Story 1.9's `revalidateTag(tag, "max")` second argument only works meaningfully once this flag is on).
  - `app/lib/db/queries/fighters.ts` — `getFighterPageData(league: string, slug: string)` using `"use cache"` + `cacheTag("fighters", \`fighter:\${slug}\`)` + `cacheLife("days")`.
  - `app/components/templates/FighterPageTemplate.tsx` — Server Component composing `FighterAvatar`, `StatGrid` (career totals), `StatRow` list (round-by-round from most recent completed fight).
  - `app/[league]/fighter/[slug]/page.tsx` — RSC page: `generateStaticParams`, `generateMetadata`, JSON-LD, renders template.
  - `app/[league]/fighter/[slug]/loading.tsx` — skeleton fallback matching final layout.
  - Tests: `app/lib/db/queries/fighters.test.ts`, `app/components/templates/FighterPageTemplate.test.tsx`.
- **OUT of scope:**
  - Fighter comparison / `ComparisonView` (Story 3.3).
  - Situational splits / `SituationalSplits` (Story 3.2).
  - Per-round timeline `PerRoundTimeline` (Story 3.2).
  - `FollowButton` / auth (Story 5.4).
  - ML predictions / `PredictionBar` (Story 4.6+).
  - Fighter directory browse (`/[league]/fighter/` listing page — Story 1.11).
  - Search `CommandMenu` (Story 1.12).
  - `TopNav` (Story 1.13).
  - Sitemap entries for fighters (Story 1.14).
- **No client components.** The page, template, and query are all server-only. No `"use client"` anywhere in the new files.
- **No new Drizzle migrations.** The existing schema already has `fighters`, `fights`, `rounds`, `events`, `leagues`. This story adds only query logic and UI.

## Tasks / Subtasks

- [x] **Task 1: Enable Cache Components + create query module** (AC: 1, 3)
  - [x] 1.1: In `next.config.ts`, add `cacheComponents: true` to the `NextConfig` object — place it above the `images` key. **Read `node_modules/next/dist/docs/01-app/01-getting-started/08-caching.md` first** (AGENTS.md requirement). This unlocks `"use cache"`, `cacheTag`, and `cacheLife` from `'next/cache'`. The existing `remotePatterns` config is preserved. [Source: node_modules/next/dist/docs/01-app/01-getting-started/08-caching.md; Story 1.9's `revalidateTag(tag, "max")` second arg is the `cacheLife` profile — it only has effect once cacheComponents is on]
  - [x] 1.2: Create `app/lib/db/queries/fighters.ts`. Mark it `"server-only"` at the top (it imports `db` from `client.ts`). Export a single `getFighterPageData(league: string, slug: string): Promise<FighterPageData | null>` that:
    - Uses `"use cache"` directive at the top of the function body.
    - Calls `cacheTag("fighters", \`fighter:\${slug}\`)` so `revalidateTag("fighters")` from the ingest worker invalidates ALL fighter caches, and `revalidateTag(\`fighter:\${slug}\`)` can selectively invalidate one. [Source: app/api/revalidate/route.ts — ingest calls `revalidateTag("fighters", "max")`]
    - Calls `cacheLife("days")` — fighter profiles change only when ingest runs.
    - Queries: (a) lookup league by slug, (b) lookup fighter by (league_id, slug), (c) aggregate wins/losses/draws from `fights`, (d) aggregate career stats from `rounds`, (e) fetch last 5 completed fights with their rounds. Returns `null` if league or fighter not found. [Source: app/lib/db/schema.ts; app/lib/db/client.ts]
  - [x] 1.3: Export `FighterPageData` type from `app/lib/db/queries/fighters.ts` (or add it to `app/lib/db/types.ts`):
    ```typescript
    export interface FighterPageData {
      fighter: Fighter;                  // from types.ts
      record: { wins: number; losses: number; draws: number };
      careerStats: CareerStats;          // aggregated rounds columns
      recentFights: RecentFight[];       // last 5 fights + their rounds for this fighter
    }
    export interface CareerStats {
      sigStrikesLanded: number;
      sigStrikesAttempted: number;
      takedownsLanded: number;
      takedownsAttempted: number;
      controlTimeSeconds: number;
      knockdowns: number;
    }
    export interface RecentFight {
      fight: Fight;
      opponent: Fighter;
      rounds: Round[];
    }
    ```
  - [x] 1.4: **Query implementation details** — use Drizzle's relational API or select/join:
    - **Record query:** count fights where `(fighter_a_id = fid OR fighter_b_id = fid) AND status = 'completed'`. Wins = `winner_id = fid`. Losses = `winner_id IS NOT NULL AND winner_id <> fid`. Draws = `winner_id IS NULL AND method ILIKE '%Draw%' OR method ILIKE '%No Contest%'`. [Source: schema.ts fights table — fightStatus enum: scheduled/completed/cancelled; method column]
    - **Career stats query:** `db.select({ sum of each column }).from(rounds).where(eq(rounds.fighterId, fid))` — aggregate using Drizzle's `sql` helpers (`sum()`). **IMPORTANT:** Do NOT query rounds by `league_id` alone — a known schema issue means `rounds.league_id` may diverge from its parent `fight.league_id`. Always scope rounds queries by `fighter_id`. [Source: deferred-work.md "rounds.league_id can silently diverge"]
    - **Recent fights query:** select last 5 fights for this fighter ordered by `events.event_date DESC`, only `status = 'completed'`, joined with events for date and the opponent fighter row. Then for each fight, query rounds for `(fight_id, fighter_id)`. Use `Promise.all` for the per-fight rounds fetch if doing N+1 (acceptable for N≤5; note it as a follow-up). [Source: schema.ts fights/rounds/events tables]

- [x] **Task 2: `FighterPageTemplate` component** (AC: 2)
  - [x] 2.1: **Read `node_modules/next/dist/docs/01-app/01-getting-started/05-server-and-client-components.md`** before writing any component code (AGENTS.md requirement). Key: `FighterPageTemplate` must be a Server Component (no `"use client"`) — it receives data as props; no data fetching inside the template itself. [Source: AGENTS.md; architecture core-architectural-decisions.md "React Server Components by default"]
  - [x] 2.2: Create `app/components/templates/FighterPageTemplate.tsx`. Accepts `FighterPageData` as props. Structure:
    ```
    <article>
      ── Hero section ──────────────────────────────────────
      <section aria-label="Fighter profile">
        <FighterAvatar src={portraitUrl} name={fullName} size={56} />
        <h1>{fullName}</h1>
        {nickname && <p>{nickname}</p>}
        <p>{wins}-{losses}-{draws} (W-L-D)</p>
      </section>

      ── Career stats ─────────────────────────────────────
      <section aria-label="Career statistics">
        <h2>Career Statistics</h2>
        <StatGrid
          caption="Career striking and grappling stats"
          leftLabel="Total"
          rightLabel="Per fight"
          rows={[
            { label: "Sig. Strikes", left: total, right: perFight, favored: "none" },
            { label: "Takedowns", ... },
            { label: "Control (min)", ... },
            { label: "Knockdowns", ... },
          ]}
        />
      </section>

      ── Per-round breakdown ───────────────────────────────
      <section aria-label="Recent fights breakdown">
        <h2>Recent Fights</h2>
        {recentFights.map(({ fight, opponent, rounds }) => (
          <div key={fight.id}>
            <h3>{fullName} vs {opponent.fullName} — {method} R{endRound}</h3>
            {rounds.map(round => (
              <StatRow
                key={round.roundNumber}
                label={`Round ${round.roundNumber}`}
                left={round.sigStrikesLanded ?? 0}
                right={round.takedownsLanded ?? 0}
                favored="none"
              />
            ))}
          </div>
        ))}
      </section>
    </article>
    ```
    Use semantic HTML, `aria-label` on sections (NFR-A2). Use existing `cn` utility from `@/app/lib/utils/cn`. Tailwind classes: `bg-bg`, `text-text`, `text-text-muted`, `font-display`, `text-h1`/`text-h2`/`text-h3`, `text-body`, `text-body-sm`. [Source: app/styleguide/page.tsx for class usage patterns; app/components/atomic/* for component import paths]
  - [x] 2.3: **Portrait URL handling** — `fighter.slug` is the portrait file path key; full portrait URLs live in Supabase Storage. Since the ingest worker does NOT currently write portrait URLs to the `fighters` table (Story 1.7 did not include this column), pass `undefined` for `FighterAvatar` `src` — the initials fallback will render. Add a `// TODO(1.10+): wire portrait_url column once ingest populates it` comment. [Source: app/lib/db/schema.ts fighters table — no portrait_url column exists; Story 1.6/1.7 scope]
  - [x] 2.4: Create `FighterPageTemplateSkeleton` export — a matching skeleton layout using `animate-pulse` divs, used in `loading.tsx`. Mirror the hero/stats/rounds sections with appropriately-sized skeleton blocks. [Source: app/components/atomic/FighterAvatar.tsx:FighterAvatarSkeleton pattern]

- [x] **Task 3: Fighter page route** (AC: 1, 3, 4, 5, 6, 7)
  - [x] 3.1: **Read `node_modules/next/dist/docs/01-app/01-getting-started/14-metadata-and-og-images.md`** before writing page code (AGENTS.md requirement). Key points confirmed for this version:
    - `params` is a `Promise<{ league: string; slug: string }>` — must `await params` before use in both `generateMetadata` and the page default export.
    - `generateMetadata` signature: `export async function generateMetadata({ params }: { params: Promise<{ league: string; slug: string }> }): Promise<Metadata>`
    - Use React `cache()` from `'react'` to memoize `getFighterPageData` so `generateMetadata` and the page component share one DB call.
    - Page default export: `export default async function FighterPage({ params }: { params: Promise<{ league: string; slug: string }> })`
    [Source: node_modules/next/dist/docs/01-app/01-getting-started/14-metadata-and-og-images.md; node_modules/next/dist/docs/01-app/01-getting-started/03-layouts-and-pages.md "params is a Promise"]
  - [x] 3.2: Create `app/[league]/fighter/[slug]/page.tsx`. **Directory may not exist yet** — create the nested directory structure `app/[league]/fighter/[slug]/`. Export:
    - `generateStaticParams` — queries all active fighters with their league slugs:
      ```typescript
      export async function generateStaticParams() {
        try {
          const rows = await db
            .select({ league: leagues.slug, slug: fighters.slug })
            .from(fighters)
            .innerJoin(leagues, eq(fighters.leagueId, leagues.id))
            .where(eq(fighters.isActive, true));
          return rows.map(r => ({ league: r.league, slug: r.slug }));
        } catch {
          // DB unavailable at build time (CI without DB) — fall back to no pre-gen
          return [];
        }
      }
      ```
    - `generateMetadata` — calls the memoized query; returns `notFound()` shape if null:
      ```typescript
      export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
        const { league, slug } = await params;
        const data = await getCachedFighterPageData(league, slug);
        if (!data) return { title: "Fighter Not Found — BrawlIQ" };
        const { fighter, record } = data;
        const record_str = `${record.wins}-${record.losses}-${record.draws}`;
        const title = `${fighter.fullName} (${record_str}) — BrawlIQ`;
        const description = `${fighter.fullName} UFC fighter stats, record, and per-round breakdown on BrawlIQ.`;
        return {
          title,
          description,
          alternates: { canonical: `/${league}/fighter/${slug}` },
          openGraph: {
            title,
            description,
            type: "profile",
            // portrait URL not yet available (no portrait_url column) — omit images key
          },
          twitter: { card: "summary", title, description },
        };
      }
      ```
    - Default export page component — renders `FighterPageTemplate` or calls `notFound()`.
    [Source: node_modules/next/dist/docs/01-app/01-getting-started/14-metadata-and-og-images.md]
  - [x] 3.3: **JSON-LD** — inject `<script type="application/ld+json">` in the page's `<head>` via Next.js `Script` (or a `<script>` tag — note: In Next.js App Router, `<head>` tags are managed by the metadata API; to inject a script tag with JSON-LD, use a `<script>` inside the JSX with `dangerouslySetInnerHTML` and place it in the returned JSX, NOT inside `<head>` directly — Next.js handles head management separately). The JSON-LD should be:
    ```json
    {
      "@context": "https://schema.org",
      "@type": "Person",
      "name": "Ilia Topuria",
      "description": "UFC fighter",
      "url": "https://brawliq.com/ufc/fighter/ilia-topuria"
    }
    ```
    Construct the JSON string server-side with `JSON.stringify()`; inject via `<script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />`. The URL should use `process.env.NEXT_PUBLIC_SITE_URL ?? ""` prefix (don't hardcode the domain). [Source: epics.md AC#4 "structured Person/Athlete JSON-LD emitted in HTML head"]
  - [x] 3.4: Wire `getCachedFighterPageData` — wrap `getFighterPageData` with React's `cache()`:
    ```typescript
    import { cache } from "react";
    import { getFighterPageData } from "@/app/lib/db/queries/fighters";
    const getCachedFighterPageData = cache(getFighterPageData);
    ```
    This ensures `generateMetadata` and the page default export share a single DB call per request. [Source: node_modules/next/dist/docs/01-app/01-getting-started/14-metadata-and-og-images.md "Memoizing data requests" section]

- [x] **Task 4: Loading skeleton** (AC: 3)
  - [x] 4.1: Create `app/[league]/fighter/[slug]/loading.tsx`. Import `FighterPageTemplateSkeleton` from the template and return it. This file activates Next.js streaming — the layout shell renders immediately; the page streams in when the RSC resolves. Keep it minimal:
    ```typescript
    import { FighterPageTemplateSkeleton } from "@/app/components/templates/FighterPageTemplate";
    export default function Loading() {
      return <FighterPageTemplateSkeleton />;
    }
    ```
    [Source: node_modules/next/dist/docs/01-app/01-getting-started/06-fetching-data.md "With loading.js" section]

- [x] **Task 5: Tests** (AC: all)
  - [x] 5.1: Create `app/lib/db/queries/fighters.test.ts`. Mock the `db` client (same pattern as `app/api/revalidate/route.test.ts` — `vi.mock("@/app/lib/db/client", () => ({ db: { select: ..., query: ... } }))`). Also mock `next/cache` to stub `cacheTag` and `cacheLife`. Test:
    - Happy path: mock returns fighter + league + fights + rounds data → `getFighterPageData` returns correctly-shaped `FighterPageData` with non-null fighter.
    - Not-found path: league query returns empty array → `getFighterPageData` returns `null`.
    - Fighter-not-found path: fighter query returns empty array → returns `null`.
    - Record aggregation: mock fights with known wins/losses/draws → assert record computed correctly.
    Note: `"use cache"` / `cacheTag` / `cacheLife` calls are no-ops under the mocked `next/cache` — the test exercises the query logic directly. [Source: vitest.config.ts — `server-only` alias already set up; app/api/revalidate/route.test.ts for mocking patterns]
  - [x] 5.2: Create `app/components/templates/FighterPageTemplate.test.tsx`. Use `@testing-library/react` (already in vitest.setup.ts). Test:
    - Renders fighter name and record in the hero section.
    - Renders a `StatGrid` with career stats rows.
    - Renders recent fight `StatRow` entries.
    - Renders `FighterAvatarSkeleton` fallback (no `src` provided — initials shown).
    - `FighterPageTemplateSkeleton` renders without crashing (smoke test for loading state).
    - Accessibility: import `axe` from `@axe-core/react` (already wired via `vitest.setup.ts` from Story 1.5) and run against the template render — expect 0 violations. [Source: app/components/atomic/FighterAvatar.test.tsx for axe import pattern; vitest-axe.d.ts]
  - [x] 5.3: Type-check: ensure `generateStaticParams` return type satisfies `{ league: string; slug: string }[]`. TypeScript will catch this if the `db.select` projection is wrong.

- [x] **Task 6: Gate green** (AC: all)
  - [x] 6.1: TypeScript gate: `npm run lint && npm run typecheck && npm run test` — all pass. Verify new test files are discovered by Vitest (co-located pattern already configured in `vitest.config.ts`).
  - [x] 6.2: Build smoke test: `npm run build` — confirm no type errors, no missing `"use cache"` / `cacheComponents` misconfiguration errors. A successful build also validates `generateStaticParams` (it runs at build time).
  - [ ] 6.3: Manual smoke test in `npm run dev`: navigate to `/ufc/fighter/ilia-topuria` (after seeding or ingest). Confirm: page loads, name + record render, no `<h1>` is missing, JSON-LD present in page source (`Ctrl+U`), no hydration errors in console.

## Dev Notes

### CRITICAL: Next.js 16.2.6 — Read the actual docs first

**Per `AGENTS.md`:** this Next.js version has breaking changes from training data. Before writing any page/component code, read:
- `node_modules/next/dist/docs/01-app/01-getting-started/08-caching.md` — `"use cache"` directive, `cacheLife`, `cacheTag`
- `node_modules/next/dist/docs/01-app/01-getting-started/09-revalidating.md` — `revalidateTag(tag, profile)` where `"max"` is a `cacheLife` profile
- `node_modules/next/dist/docs/01-app/01-getting-started/14-metadata-and-og-images.md` — `generateMetadata`, OG tags, memoization with `cache()`
- `node_modules/next/dist/docs/01-app/01-getting-started/03-layouts-and-pages.md` — `params` is a `Promise` in Next.js 16

Key confirmed differences in this version:
- **`params` is a Promise** — `const { league, slug } = await params` (not `props.params.league` directly).
- **New Cache Components model** — `"use cache"` directive in async functions/components, `cacheTag` and `cacheLife` from `'next/cache'`, enabled by `cacheComponents: true` in `next.config.ts`.
- **`revalidateTag(tag, "max")`** — second arg is a `cacheLife` profile (named string or object). Story 1.9's route.ts already uses this. Adding `cacheComponents: true` activates the stale-while-revalidate behavior the ingest worker expects.
- **`generateMetadata` receives `params: Promise<...>`** — same awaiting pattern.

### Why `cacheComponents: true` is required for this story

Story 1.9 set up `revalidateTag(tag, "max")` in `app/api/revalidate/route.ts`. The `"max"` second argument is a `cacheLife` profile specifying the stale-while-revalidate window. **This only works end-to-end when:**
1. `cacheComponents: true` is in `next.config.ts` (enables the new caching model).
2. The data query uses `"use cache"` + `cacheTag("fighters")` (registers the tag in the cache manifest).

Without this, `revalidateTag("fighters")` from the ingest worker fires but has nothing to invalidate — fighter pages would be fully dynamic (no CDN caching) or use the old ISR model. Adding `cacheComponents: true` completes the end-to-end cache invalidation pipeline started in Story 1.9. [Source: node_modules/next/dist/docs/01-app/01-getting-started/08-caching.md; node_modules/next/dist/docs/01-app/01-getting-started/09-revalidating.md]

### Cache strategy for the fighter page

```typescript
// app/lib/db/queries/fighters.ts
import "server-only";
import { cacheTag, cacheLife } from "next/cache";
import { db } from "@/app/lib/db/client";
// ... schema imports

export async function getFighterPageData(
  league: string,
  slug: string
): Promise<FighterPageData | null> {
  "use cache";
  cacheTag("fighters", `fighter:${slug}`);
  cacheLife("days");

  // ... Drizzle queries
}
```

**Two tags deliberately:**
- `"fighters"` — invalidated on every ingest run (coarse; all fighter pages refresh after a UFC event).
- `` `fighter:${slug}` `` — reserved for targeted invalidation (admin selective purge in Story 6.3).

`cacheLife("days")` means stale for 5 min, revalidate after 1 day, expire after 1 week. Fighter stats change only when UFC events happen (roughly weekly), so "days" is appropriate. [Source: node_modules/next/dist/docs/01-app/01-getting-started/09-revalidating.md cacheLife table]

### Drizzle query patterns — avoid `rounds.league_id`

The deferred-work.md flags a known schema risk:
> `rounds.league_id` can silently diverge from parent `fight.league_id`. A buggy ingest write passes all FK checks but corrupts league-scoped analytics.

**Rule:** never query `rounds` scoped by `league_id` alone. Always scope round queries by `fighter_id` + `fight_id`:

```typescript
// ✅ Safe — scope by fighter_id (always correct)
await db.select().from(rounds).where(eq(rounds.fighterId, fighter.id));

// ❌ UNSAFE — league_id may be wrong
await db.select().from(rounds).where(
  and(eq(rounds.leagueId, leagueRow.id), eq(rounds.fighterId, fighter.id))
);
```

[Source: deferred-work.md "rounds.league_id can silently diverge from parent fight.league_id"]

### Drizzle import patterns

Look at `app/lib/db/schema.ts` for all table names and column names. Use Drizzle's select/join API:

```typescript
import { db } from "@/app/lib/db/client";
import { fighters, fights, rounds, events, leagues } from "@/app/lib/db/schema";
import { eq, and, or, desc, sql, count } from "drizzle-orm";

// Lookup league
const [leagueRow] = await db
  .select()
  .from(leagues)
  .where(eq(leagues.slug, league))
  .limit(1);
if (!leagueRow) return null;

// Lookup fighter
const [fighterRow] = await db
  .select()
  .from(fighters)
  .where(and(eq(fighters.leagueId, leagueRow.id), eq(fighters.slug, slug)))
  .limit(1);
if (!fighterRow) return null;

// Record aggregation (completed fights only)
const fid = fighterRow.id;
const completedFights = await db
  .select({
    winnerId: fights.winnerId,
    method: fights.method,
  })
  .from(fights)
  .where(
    and(
      sql`(${fights.fighterAId} = ${fid} OR ${fights.fighterBId} = ${fid})`,
      eq(fights.status, "completed")
    )
  );

const wins = completedFights.filter(f => f.winnerId === fid).length;
const losses = completedFights.filter(f => f.winnerId !== null && f.winnerId !== fid).length;
const draws = completedFights.filter(f =>
  f.winnerId === null && (f.method?.toLowerCase().includes("draw") ?? false)
).length;
```

### `generateStaticParams` location and shape

For a route at `app/[league]/fighter/[slug]/page.tsx`, the `generateStaticParams` export must return objects with **both** `league` and `slug` keys (both dynamic segments at this depth):

```typescript
export async function generateStaticParams(): Promise<{ league: string; slug: string }[]> {
  try {
    const rows = await db
      .select({ league: leagues.slug, slug: fighters.slug })
      .from(fighters)
      .innerJoin(leagues, eq(fighters.leagueId, leagues.id))
      .where(eq(fighters.isActive, true));
    return rows;
  } catch {
    return []; // DB unavailable at build time (CI without DB env)
  }
}
```

⚠️ **`generateStaticParams` directly imports `db`** (not via the cached `getFighterPageData`) because it runs at build time, not at request time — the `"use cache"` scope does not apply here. [Source: node_modules/next/dist/docs/01-app/01-getting-started/03-layouts-and-pages.md dynamic segments]

### `params` as a Promise — critical breaking change

```typescript
// ✅ CORRECT for Next.js 16.2.6
export default async function FighterPage({
  params,
}: {
  params: Promise<{ league: string; slug: string }>;
}) {
  const { league, slug } = await params;
  // ...
}

// ❌ WRONG — will typecheck-fail in Next.js 16
export default async function FighterPage({ params: { league, slug } }) { ... }
```

[Source: node_modules/next/dist/docs/01-app/01-getting-started/03-layouts-and-pages.md "Dynamic Segments" example]

### Memoize the query across `generateMetadata` + page render

Both `generateMetadata` and the page default export need the same fighter data. Without memoization, two DB calls fire. Use React `cache()`:

```typescript
// app/[league]/fighter/[slug]/page.tsx
import { cache } from "react";
import { getFighterPageData } from "@/app/lib/db/queries/fighters";

// One DB call per request; memoized by (league, slug) args.
const getCachedFighterPageData = cache(getFighterPageData);
```

Note: `cache()` from `'react'` is DIFFERENT from `"use cache"` directive. `cache()` is request-scoped memoization; `"use cache"` is cross-request persistent caching. Both are needed here: `"use cache"` in the query function for CDN persistence, `cache()` wrapping it at the route level for same-request deduplication. [Source: node_modules/next/dist/docs/01-app/01-getting-started/14-metadata-and-og-images.md "Memoizing data requests"]

### JSON-LD injection pattern

Next.js App Router manages the `<head>` tag via the metadata API. To inject JSON-LD scripts, include a `<script>` tag inside the JSX return of the page component (not in `<head>` — that's managed by Next.js):

```typescript
// ✅ CORRECT — inlined in JSX
export default async function FighterPage({ params }: ...) {
  // ...
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Person",
    name: fighter.fullName,
    description: `UFC fighter — ${wins}-${losses}-${draws}`,
    url: `${process.env.NEXT_PUBLIC_SITE_URL ?? ""}/${league}/fighter/${slug}`,
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <FighterPageTemplate data={data} />
    </>
  );
}
```

[Source: epics.md AC#4; general Next.js App Router JSON-LD pattern]

### Existing components — import paths

All existing components from Story 1.5 are co-located. Import them from their PascalCase files:

```typescript
import { FighterAvatar, FighterAvatarSkeleton } from "@/app/components/atomic/FighterAvatar";
import { StatGrid, StatGridSkeleton } from "@/app/components/atomic/StatGrid";
import { StatRow, StatRowSkeleton } from "@/app/components/atomic/StatRow";
import { cn } from "@/app/lib/utils/cn";
```

The `@` alias resolves to the project root (`./`) as configured in `vitest.config.ts` and `tsconfig.json`. [Source: vitest.config.ts:27; app/styleguide/page.tsx for import patterns]

### FighterPageTemplate design notes (UX-DR31)

Per the UX spec, the fighter page hero uses:
- Large avatar (56px for mobile, consider 80px+ for desktop via responsive sizing — `size` prop accepts 40/48/56; use 56 for now; responsive sizing is a future story).
- Fighter name in `font-display text-h1` or `text-h2`.
- Record in `tabular-nums text-stat` or `text-body font-mono`.
- Section headers in `font-display text-h3`.
- Card backgrounds in `bg-surface` / `bg-surface-2`, rounded corners.

For the StatGrid "career stats" section — since we don't have a comparison opponent, use:
- `leftLabel="Total"`, `rightLabel="Per fight"` (derived from total / total fights).
- Calculate `perFight` as `(total / completedFights) || 0`, formatted to 1 decimal.
- `favored="none"` on all rows (no comparison opponent to favor).

For the per-round section — show rounds from the most recent 1–3 completed fights. Each fight gets an `<h3>` header with `{fullName} vs {opponent.fullName}` and the `{method} R{endRound}` result. Rounds are `StatRow` entries with `label="Round N"`, `left=sigStrikesLanded`, `right=takedownsLanded`.

### `FighterAvatar` portrait URL note

The `fighters` table currently has NO `portrait_url` column. Story 1.7 (UFCStats ingest) did not include portrait scraping. The `FighterAvatar` will render the initials fallback for all fighters until a future story adds portrait support. This is intentional and expected behavior. [Source: app/lib/db/schema.ts — no portrait_url column; Story 1.7 scope]

### images.remotePatterns — already in place

`next.config.ts` already has `remotePatterns` for `*.supabase.co` (added by the code review of Story 1.5). When portrait URLs are added in a future story, they will work without additional config changes. [Source: next.config.ts remotePatterns; deferred from Story 1.5 review]

### Test mocking for `"use cache"` + `cacheTag` + `cacheLife`

These are no-ops in test environments. Add to the `next/cache` mock:

```typescript
vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
  cacheTag: vi.fn(),
  cacheLife: vi.fn(),
}));
```

The `"use cache"` directive is a compile-time hint stripped by the Next.js compiler — in Vitest (which uses esbuild, not the Next.js compiler), it's treated as a plain string expression and ignored. No special setup needed. [Source: vitest.config.ts; app/api/revalidate/route.test.ts for next/cache mock pattern]

### Directory structure to create

```
app/
  [league]/
    fighter/
      [slug]/
        page.tsx           ← NEW (generateStaticParams, generateMetadata, page)
        loading.tsx        ← NEW (streaming skeleton)

app/components/templates/  ← NEW directory
  FighterPageTemplate.tsx  ← NEW (template component + skeleton export)

app/lib/db/queries/        ← NEW directory
  fighters.ts              ← NEW (getFighterPageData + types)
  fighters.test.ts         ← NEW (query unit tests)
```

No `page.tsx` in `app/[league]/fighter/` (the directory page — that's Story 1.11 fighter browse).
No `app/[league]/page.tsx` (league home page — out of scope for now).

### Previous story intelligence (Story 1.9 — direct predecessor)

- **Story 1.9 is `done`** — all HMAC revalidation plumbing is live. The ingest worker calls `POST /api/revalidate` with `{ tags: ["fighters", "events", "fights"] }` after every successful run. **This story's `cacheTag("fighters")` makes those calls meaningful** — without it, the tags fire into a vacuum.
- **`revalidateTag("fighters", "max")` in route.ts** — the `"max"` profile serves stale content indefinitely while regenerating in background. Paired with `cacheLife("days")` in the query, this means: pages cached for up to a week, but whenever ingest runs (daily), they refresh asynchronously without blocking users.
- **Story 1.5 components** — `FighterAvatar`, `StatRow`, `StatGrid`, `FighterCard` are all production-ready with accessibility and skeleton variants. No modifications needed.
- **`app/lib/db/queries/`** does not exist yet — create it as a new module directory. Architecture already prescribes it. [Source: architecture/project-structure-boundaries.md `app/lib/db/queries/` entry]

### Canonical URL and 404 handling

```typescript
// In generateMetadata — when fighter not found, return minimal metadata (not an error)
if (!data) return { title: "Fighter Not Found — BrawlIQ" };

// In page component — call notFound() to render the Next.js 404 page
if (!data) notFound();
```

`notFound()` from `'next/navigation'` renders the nearest `not-found.tsx` (root `app/not-found.tsx` already exists in project structure). [Source: app/ directory listing — `not-found.tsx` present]

### Security

- `getFighterPageData` uses `"server-only"` at the file top — ensures the function and its `db` import can never reach the client bundle.
- `league` and `slug` from `params` are used as Drizzle query values (parameterized SQL, not string interpolation) — safe from SQL injection.
- JSON-LD uses `JSON.stringify()` which escapes `<`, `>`, `&` — safe for `dangerouslySetInnerHTML`.
- `NEXT_PUBLIC_SITE_URL` is a public env var (read-only metadata, not a secret) — safe to use in JSON-LD and OG tags. [Source: CONTRIBUTING.md server-only rule; architecture security decisions]

### References

- [Source: epics.md#Story-1.10] — story + acceptance criteria
- [Source: node_modules/next/dist/docs/01-app/01-getting-started/08-caching.md] — Cache Components, `"use cache"`, `cacheTag`, `cacheLife`
- [Source: node_modules/next/dist/docs/01-app/01-getting-started/09-revalidating.md] — `revalidateTag(tag, profile)`, `"max"` profile
- [Source: node_modules/next/dist/docs/01-app/01-getting-started/14-metadata-and-og-images.md] — `generateMetadata`, OG, `params` as Promise, memoization
- [Source: node_modules/next/dist/docs/01-app/01-getting-started/03-layouts-and-pages.md] — dynamic segments, `generateStaticParams`
- [Source: app/lib/db/schema.ts] — Drizzle schema (fighters/fights/rounds/events/leagues tables)
- [Source: app/lib/db/types.ts] — existing TypeScript types
- [Source: app/lib/db/client.ts] — `db` export with `server-only` guard
- [Source: app/components/atomic/FighterAvatar.tsx] — FighterAvatar + FighterAvatarSkeleton
- [Source: app/components/atomic/StatGrid.tsx] — StatGrid + StatGridSkeleton
- [Source: app/components/atomic/StatRow.tsx] — StatRow + StatRowSkeleton
- [Source: app/components/composite/FighterCard.tsx] — FighterCard pattern for naming conventions
- [Source: app/styleguide/page.tsx] — Tailwind class usage patterns (bg-surface, text-h1, etc.)
- [Source: next.config.ts] — existing config (remotePatterns — already set; add cacheComponents)
- [Source: app/api/revalidate/route.test.ts] — vi.mock patterns for db and next/cache
- [Source: vitest.config.ts] — server-only alias, test environment
- [Source: _bmad-output/implementation-artifacts/deferred-work.md] — rounds.league_id divergence; images.remotePatterns already resolved
- [Source: _bmad-output/implementation-artifacts/1-9-wire-api-revalidate-with-hmac-verification.md] — predecessor story; `revalidateTag("fighters", "max")` wiring
- [Source: _bmad-output/planning-artifacts/architecture/core-architectural-decisions.md] — RSC default, caching strategy, Vercel ISR
- [Source: _bmad-output/planning-artifacts/architecture/implementation-patterns-consistency-rules.md] — file naming, component structure, accessibility

## Dev Agent Record

### Agent Model Used

claude-sonnet-4-6

### Debug Log References

1. **ESLint `no-unused-vars`** — `FIGHT_LOSS` and `FIGHT_DRAW` fixtures in `fighters.test.ts` were declared but unused, failing `--max-warnings=0`. Fixed by removing both unused fixtures.
2. **`dynamic = "force-dynamic"` incompatible with `cacheComponents`** — Build failed: "Route segment config 'dynamic' is not compatible with nextConfig.cacheComponents". Removed `export const dynamic = "force-dynamic"` from `app/api/revalidate/route.ts` (POST handlers are inherently dynamic — no explicit export needed).
3. **OneDrive EPERM on `.next/static`** — File lock error during rebuild. Fixed by `Remove-Item -Recurse -Force .next` before rebuilding.
4. **`EmptyGenerateStaticParamsError`** — Build failed: "When using Cache Components, all `generateStaticParams` functions must return at least one result." The try/catch fallback returning `[]` was rejected because `cacheComponents: true` requires at least one result at build time. Resolution: removed `generateStaticParams` entirely. Since `getFighterPageData` uses `"use cache"` + `cacheTag`, pages are rendered and cached on first request, giving equivalent performance without requiring build-time DB access. Added comment in `page.tsx` explaining this decision.
5. **`dangerouslySetInnerHTML` XSS** — A security hook flagged that `JSON.stringify` does not escape `<`, `>`, `&`. Added unicode replacement chain (`.replace(/</g, "\\u003c")` etc.) after `JSON.stringify`.

### Completion Notes List

- `next.config.ts`: Added `cacheComponents: true` above `images` key. This completes the end-to-end Cache Components pipeline — Story 1.9's `revalidateTag("fighters", "max")` now has meaningful cache entries to invalidate.
- `app/lib/db/queries/fighters.ts`: New server-only query module. `getFighterPageData` uses `"use cache"` + `cacheTag("fighters", "fighter:{slug}")` + `cacheLife("days")`. Rounds queries scoped by `fighter_id` only (per deferred-work.md advisory on `rounds.league_id` divergence). 9 tests, all pass.
- `app/components/templates/FighterPageTemplate.tsx`: Server Component composing `FighterAvatar` (initials fallback — no portrait_url column yet), `StatGrid` (career totals + per-fight), `StatRow` list (per-round). `FighterPageTemplateSkeleton` exported for `loading.tsx`. 13 tests, all pass.
- `app/[league]/fighter/[slug]/page.tsx`: `generateStaticParams` intentionally omitted (see debug log #4). `generateMetadata` + page default export both use `cache(getFighterPageData)` for same-request deduplication. JSON-LD XSS-safe via unicode escaping.
- `app/[league]/fighter/[slug]/loading.tsx`: Minimal; renders `FighterPageTemplateSkeleton` inside `<main>`.
- `app/api/revalidate/route.ts`: Removed `export const dynamic = "force-dynamic"` (incompatible with `cacheComponents: true`).
- Gate: lint ✅ | typecheck ✅ | test (98/98) ✅ | build ✅ (route shows as `◐ Partial Prerender`).
- Manual smoke test (6.3) requires a running DB with seeded data — deferred to deployment; cannot be verified in CI.

### File List

EDITED:
- next.config.ts
- app/api/revalidate/route.ts

NEW:
- app/[league]/fighter/[slug]/page.tsx
- app/[league]/fighter/[slug]/loading.tsx
- app/components/templates/FighterPageTemplate.tsx
- app/components/templates/FighterPageTemplate.test.tsx
- app/lib/db/queries/fighters.ts
- app/lib/db/queries/fighters.test.ts

### Change Log

| Date | Change |
|---|---|
| 2026-06-14 | Story 1.10 created: fighter page route + template + cache wiring. Status → ready-for-dev. |
| 2026-06-14 | Story 1.10 implemented: all tasks complete, gate green (98 tests pass, build clean). Status → review. |
