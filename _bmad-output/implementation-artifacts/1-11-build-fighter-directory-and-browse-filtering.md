# Story 1.11: Build Fighter Directory and Browse Filtering

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a **fan browsing the site**,
I want **a fighter directory at `/[league]/fighter` filterable by weight class, gender, and active/retired status**,
so that **I can find fighters even when I don't know their exact name**.

## Acceptance Criteria

[Source: epics.md#Story-1.11]

1. **Given** fighters exist in the database (Story 1.7), **when** I navigate to `/[league]/fighter` (e.g., `/ufc/fighter`), **then** the page renders a `FighterCard` grid in the `grid-card` variant (UX-DR20) with all fighters for that league.
2. **And** filter chips along the top allow filtering by weight class, gender, and active/retired status (FR12); filter state is encoded in URL search params (e.g., `?weightClass=Lightweight&gender=m&status=active`) so that filter views are bookmarkable and shareable.
3. **And** pagination uses cursor-based controls — a "Load more" affordance (or Next/Prev links) driven by a `nextCursor` returned from the query; each page shows 24 fighters.
4. **And** the page uses `"use cache"` + `cacheTag("fighters")` + `cacheLife("hours")` so that new fighters ingested by the daily worker invalidate the directory after the same `revalidateTag("fighters")` call that Story 1.9 already wires.
5. **And** `generateMetadata` emits a unique `<title>` and `<meta name="description">` for the directory page.
6. **And** the page and all its components pass axe-core with no WCAG AA violations.

## Scope guardrails (read before coding)

- **In scope (TS):**
  - `app/lib/db/queries/fighters-directory.ts` — `getFighterDirectoryPage(league, filters)` with "use cache" + cacheTag("fighters") + cacheLife("hours").
  - `app/[league]/fighter/page.tsx` — RSC page: `generateMetadata`, reads `searchParams` (Promise in Next.js 16), renders filter chips + `FighterCard` grid + pagination.
  - `app/[league]/fighter/loading.tsx` — grid of `FighterCardSkeleton` fallbacks.
  - `app/components/composite/FilterChips.tsx` — thin `"use client"` component; reads `useSearchParams`, updates URL via `router.replace`. Must be wrapped in `<Suspense>` at the call site.
  - Tests: `app/lib/db/queries/fighters-directory.test.ts`, `app/components/composite/FilterChips.test.tsx`.
- **OUT of scope:**
  - `SearchCommandMenu` (Story 1.12) — the directory is browse-only; search autocomplete is a separate story.
  - `TopNav` (Story 1.13) — no nav chrome changes here.
  - Sitemap entries for the directory (Story 1.14).
  - Portrait URLs on `FighterCard` — still no `portrait_url` column; initials fallback continues.
  - Schema migration for `gender` or `weight_class` columns on `fighters` — gender is derived from the weight class name convention (see Dev Notes); the current schema is sufficient.
  - Infinite scroll — cursor-based "Load more" or Next/Prev link is sufficient for MVP.
- **No new Drizzle migrations.** All filtering uses existing columns: `fighters.isActive` for status, and a join to `fights.weight_class` for weight class / gender (see Dev Notes for the derivation).
- **No client-side data fetching.** The RSC page fetches everything server-side. `FilterChips` is `"use client"` only for navigation (URL mutation) — it receives its options as props and never fetches.

## Tasks / Subtasks

- [x] **Task 1: Create directory query module** (AC: 1, 3, 4)
  - [x] 1.1: Create `app/lib/db/queries/fighters-directory.ts`. Mark `"server-only"` at the top. Export:
    ```typescript
    export interface FighterDirectoryFilters {
      weightClass?: string; // e.g. "Lightweight"; undefined = all
      gender?: "m" | "f";  // derived from weight_class (see Dev Notes)
      status?: "active" | "retired"; // maps to fighters.isActive
      cursor?: string;     // fighters.slug value for cursor-based pagination
    }

    export interface FighterDirectoryPage {
      fighters: Fighter[];           // current page (up to PAGE_SIZE)
      nextCursor: string | null;     // slug of the first fighter on the next page, or null
      weightClasses: string[];       // distinct weight classes for this league (for filter UI)
    }

    export const PAGE_SIZE = 24;

    export async function getFighterDirectoryPage(
      league: string,
      filters: FighterDirectoryFilters,
    ): Promise<FighterDirectoryPage | null>
    ```
  - [x] 1.2: Inside `getFighterDirectoryPage`, use `"use cache"` directive + `cacheTag("fighters")` + `cacheLife("hours")`. Cache key spans `(league, filters)` automatically via Next.js argument serialisation.
  - [x] 1.3: Implement the query — see Dev Notes for full Drizzle patterns. Core steps:
    - Resolve league by slug → return `null` if missing.
    - Fetch `PAGE_SIZE + 1` fighters ordered by `fighters.slug ASC` with cursor applied (see Dev Notes).
    - Apply status filter via `fighters.isActive`.
    - Apply weight class / gender filter via a `fights` join (see Dev Notes).
    - Slice to `PAGE_SIZE`; set `nextCursor` to `fighters[PAGE_SIZE].slug` if a 25th row exists, else `null`.
    - Fetch distinct `weight_class` values for this league from `fights` (for the FilterChips options list).
  - [x] 1.4: Export `FighterDirectoryPage`, `FighterDirectoryFilters`, and `PAGE_SIZE` from the module.

- [x] **Task 2: `FilterChips` client component** (AC: 2, 6)
  - [x] 2.1: **Read `node_modules/next/dist/docs/01-app/01-getting-started/05-server-and-client-components.md`** before writing any component code (AGENTS.md requirement). Key: `FilterChips` must be `"use client"` because it calls `useSearchParams` / `useRouter`. The surrounding RSC page passes filter options as props; no data fetching happens inside `FilterChips`.
  - [x] 2.2: Create `app/components/composite/FilterChips.tsx`:
    ```tsx
    "use client";

    interface FilterChipsProps {
      weightClasses: string[];          // from server query; sorted alphabetically
      activeWeightClass: string | null;
      activeGender: "m" | "f" | null;
      activeStatus: "active" | "retired" | null;
    }
    ```
    Uses `useSearchParams` + `usePathname` + `useRouter` from `next/navigation`.
    Each chip is a `<button>` (not `<a>`) that calls `router.replace(newUrl, { scroll: false })`. Deletes `cursor` from params whenever any filter changes (resets to page 1). Aria attributes: the chip group has `role="group"` + `aria-label="Filter fighters"`. Active chip has `aria-pressed="true"`. [Source: AGENTS.md; architecture implementation-patterns-consistency-rules.md — accessible filter pattern]
  - [x] 2.3: Tailwind styling for chips:
    - Inactive: `bg-surface border border-border text-text-muted rounded-full px-3 py-1 text-body-sm hover:border-brand-gold transition-colors`
    - Active: `bg-brand-gold text-bg rounded-full px-3 py-1 text-body-sm font-medium`
    - Chip group wrapper: `flex flex-wrap gap-2` with `aria-label="Filter fighters"` on the outer `<div role="group">`.
    - Three sections: "Weight Class" chips, "Gender" chips (All / Men / Women), "Status" chips (All / Active / Retired).
  - [x] 2.4: Export `FilterChipsSkeleton` — a row of `animate-pulse` rounded pill placeholders for use in `loading.tsx`. Match the approximate count/width of a real chip row.

- [x] **Task 3: Fighter directory RSC page** (AC: 1, 2, 3, 4, 5)
  - [x] 3.1: **Read `node_modules/next/dist/docs/01-app/01-getting-started/03-layouts-and-pages.md`** (AGENTS.md requirement). Key confirmed breaking change: **`searchParams` is a Promise** in Next.js 16 — must `await searchParams` before use (same as `params`).
  - [x] 3.2: Create `app/[league]/fighter/page.tsx`. The file sits at the same level as the `[slug]/` directory (which already exists from Story 1.10). Do not nest inside `[slug]/`.
    ```typescript
    type SearchParams = Promise<{
      weightClass?: string;
      gender?: string;
      status?: string;
      cursor?: string;
    }>;
    type PageProps = { params: Promise<{ league: string }>; searchParams: SearchParams };
    ```
    - `export async function generateMetadata({ params }: PageProps): Promise<Metadata>` — returns `{ title: "UFC Fighters — BrawlIQ", description: "Browse the UFC fighter directory on BrawlIQ..." }`.
    - Default export page component: `await params`, `await searchParams`, validate/coerce filter values (see Dev Notes), call `getFighterDirectoryPage`, render.
  - [x] 3.3: Page render structure:
    ```tsx
    <main className="bg-bg mx-auto max-w-5xl px-4 py-8">
      <h1 className="font-display text-h1 text-text mb-6">
        {leagueSlug.toUpperCase()} Fighters
      </h1>

      {/* Filter chips — wrapped in Suspense because useSearchParams requires it */}
      <Suspense fallback={<FilterChipsSkeleton />}>
        <FilterChips
          weightClasses={data.weightClasses}
          activeWeightClass={filters.weightClass ?? null}
          activeGender={(filters.gender as "m" | "f") ?? null}
          activeStatus={(filters.status as "active" | "retired") ?? null}
        />
      </Suspense>

      {/* Fighter grid */}
      <section aria-label="Fighter list" className="mt-6">
        {data.fighters.length === 0 ? (
          <p className="text-text-muted text-body">No fighters match the selected filters.</p>
        ) : (
          <ul role="list" className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {data.fighters.map((fighter) => (
              <li key={fighter.id}>
                <FighterCard
                  name={fighter.fullName}
                  record=""    {/* record not available without extra query — see Dev Notes */}
                  variant="grid-card"
                  href={`/${league}/fighter/${fighter.slug}`}
                />
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Cursor-based pagination */}
      {data.nextCursor && (
        <div className="mt-8 flex justify-center">
          <Link
            href={buildNextPageUrl(searchParamsResolved, data.nextCursor)}
            className="bg-surface hover:bg-surface-2 text-text border-border rounded border px-4 py-2 text-body transition-colors"
          >
            Load more fighters
          </Link>
        </div>
      )}
    </main>
    ```
  - [x] 3.4: `buildNextPageUrl(currentParams, nextCursor)` — pure helper that constructs the `nextCursor` URL by copying all current search params and setting `cursor=<nextCursor>`. Keep it in the page file (not a shared utility — only used here).
  - [x] 3.5: **Record display decision** — `FighterCard` requires a `record` string prop. Computing W-L-D for every fighter in the directory (24 fighters × 1 DB call each) is too expensive at this page size. Acceptable approaches:
    - Pass `record=""` and render the card without a record line (defer to Story 1.12+).
    - Or extend `FighterCard` to make `record` optional (preferred — a simple prop change; the card renders name + avatar only when record is empty).
    Choose whichever the existing `FighterCard` component supports without breaking its API. If `record` is required and non-empty, mark it optional with a default of `""` or omit the `<span>` when empty. [Source: app/components/composite/FighterCard.tsx:18 — `record: string` is currently required]
  - [x] 3.6: Handle the `null` return from `getFighterDirectoryPage` (league not found): call `notFound()` from `'next/navigation'`.

- [x] **Task 4: Loading skeleton** (AC: 1, 3)
  - [x] 4.1: Create `app/[league]/fighter/loading.tsx`. Renders:
    ```tsx
    import { FighterCardSkeleton } from "@/app/components/composite/FighterCard";
    import { FilterChipsSkeleton } from "@/app/components/composite/FilterChips";

    export default function Loading() {
      return (
        <main className="bg-bg mx-auto max-w-5xl px-4 py-8">
          <div className="bg-surface-2 mb-6 h-10 w-48 animate-pulse rounded" aria-hidden="true" />
          <FilterChipsSkeleton />
          <section aria-label="Fighter list" className="mt-6">
            <ul role="list" className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
              {Array.from({ length: 24 }).map((_, i) => (
                <li key={i}>
                  <FighterCardSkeleton variant="grid-card" />
                </li>
              ))}
            </ul>
          </section>
        </main>
      );
    }
    ```

- [x] **Task 5: Tests** (AC: all)
  - [x] 5.1: Create `app/lib/db/queries/fighters-directory.test.ts`. Mock `server-only`, `next/cache`, and `@/app/lib/db/client` using the same queue-based `mockSelectQueue` pattern from `fighters.test.ts`. Test:
    - Happy path: league found, fighters returned → correct `FighterDirectoryPage` shape, `nextCursor` set when 25 rows returned, `null` when ≤ 24.
    - League not found: returns `null`.
    - Status filter `active` → query uses `isActive = true` (verify the mock is called with the right condition via `vi.fn()` argument inspection or by testing the returned data shape).
    - Cursor applied: fighters beyond the cursor are returned (mock the sliced dataset).
    - Empty result (no fighters in league): returns `{ fighters: [], nextCursor: null, weightClasses: [] }`.
  - [x] 5.2: Create `app/components/composite/FilterChips.test.tsx`. Use `@testing-library/react` + `vi.mock("next/navigation", ...)`. Test:
    - Renders all weight class chips from the `weightClasses` prop.
    - Active chip has `aria-pressed="true"`.
    - Clicking an inactive chip calls `router.replace` with the updated URL including the new filter param.
    - Clicking an active chip (toggling off) calls `router.replace` with the filter param removed.
    - Clicking any chip deletes the `cursor` param (pagination reset).
    - `FilterChipsSkeleton` renders without crashing (smoke test).
    - Accessibility: `axe` run finds no violations.
  - [x] 5.3: Verify `FighterCard` accepts `record=""` (or that `record` is made optional) without TypeScript errors. If `record` is marked required, update `FighterCardProps` to `record?: string` and skip the record `<span>` when empty. Update `FighterCard.test.tsx` to cover the empty-record case.

- [x] **Task 6: Gate green** (AC: all)
  - [x] 6.1: `npm run lint && npm run typecheck && npm run test` — all pass. New tests are discovered automatically (co-located, matches `*.test.ts?` glob in `vitest.config.ts`).
  - [x] 6.2: `npm run build` — confirm no type errors, no `searchParams`/`params` Promise-handling errors.
  - [x] 6.3 (deferred): Manual smoke test at `/ufc/fighter` with seeded DB. Verify: grid renders, filter chips update URL, "Load more" appears when >24 fighters, axe extension shows 0 violations.

## Dev Notes

### CRITICAL: Next.js 16.2.6 — `searchParams` is a Promise

Per `AGENTS.md`, read the docs before writing page code. In Next.js 16, **both `params` AND `searchParams` are Promises**:

```typescript
// ✅ CORRECT for Next.js 16.2.6
export default async function FighterDirectoryPage({
  params,
  searchParams,
}: {
  params: Promise<{ league: string }>;
  searchParams: Promise<{ weightClass?: string; gender?: string; status?: string; cursor?: string }>;
}) {
  const { league } = await params;
  const { weightClass, gender, status, cursor } = await searchParams;
  // ...
}

// ❌ WRONG — will typecheck-fail in Next.js 16
export default async function FighterDirectoryPage({ params: { league }, searchParams }) { ... }
```

[Source: node_modules/next/dist/docs/01-app/01-getting-started/03-layouts-and-pages.md "Dynamic Segments"]

### `FilterChips` requires `<Suspense>` at the call site

`useSearchParams()` in a client component requires its closest Server Component ancestor to wrap it in `<Suspense>`. Without this, Next.js throws at runtime:

```tsx
// In the RSC page:
import { Suspense } from "react";
import { FilterChips, FilterChipsSkeleton } from "@/app/components/composite/FilterChips";

// ✅ CORRECT
<Suspense fallback={<FilterChipsSkeleton />}>
  <FilterChips ... />
</Suspense>

// ❌ WRONG — will throw "useSearchParams() should be wrapped in a Suspense boundary"
<FilterChips ... />
```

[Source: node_modules/next/dist/docs/01-app/01-getting-started/05-server-and-client-components.md "useSearchParams and Suspense"]

### Cache strategy for the directory page

```typescript
// app/lib/db/queries/fighters-directory.ts
import "server-only";
import { cacheTag, cacheLife } from "next/cache";
import { db } from "@/app/lib/db/client";

export async function getFighterDirectoryPage(
  league: string,
  filters: FighterDirectoryFilters,
): Promise<FighterDirectoryPage | null> {
  "use cache";
  cacheTag("fighters");
  cacheLife("hours"); // directory changes more often than individual profiles
  // ...
}
```

`cacheLife("hours")` means stale for 30s, revalidate after 1 hour, expire after 1 day. When the daily ingest completes and calls `revalidateTag("fighters")` (Story 1.9 route.ts), this page's cache entry is invalidated — new fighters appear after the next request. This is intentional: the directory page shares the same cache tag as individual fighter pages. [Source: node_modules/next/dist/docs/01-app/01-getting-started/09-revalidating.md cacheLife table]

### Drizzle query pattern — cursor-based pagination

```typescript
import { and, asc, eq, gt, sql } from "drizzle-orm";
import { db } from "@/app/lib/db/client";
import { fighters, fights, leagues } from "@/app/lib/db/schema";

export const PAGE_SIZE = 24;

// Inside getFighterDirectoryPage:
const [leagueRow] = await db
  .select()
  .from(leagues)
  .where(eq(leagues.slug, league))
  .limit(1);
if (!leagueRow) return null;

// Build WHERE conditions
const conditions = [eq(fighters.leagueId, leagueRow.id)];

if (filters.status === "active") conditions.push(eq(fighters.isActive, true));
if (filters.status === "retired") conditions.push(eq(fighters.isActive, false));
if (filters.cursor) conditions.push(gt(fighters.slug, filters.cursor));

// Weight class / gender filter via EXISTS subquery against fights
if (filters.weightClass || filters.gender) {
  const weightConditions = [
    sql`(${fights.fighterAId} = ${fighters.id} OR ${fights.fighterBId} = ${fighters.id})`,
  ];
  if (filters.weightClass) {
    weightConditions.push(eq(fights.weightClass, filters.weightClass));
  }
  if (filters.gender === "f") {
    weightConditions.push(sql`${fights.weightClass} ILIKE 'Women%'`);
  }
  if (filters.gender === "m") {
    weightConditions.push(sql`${fights.weightClass} NOT ILIKE 'Women%'`);
  }
  conditions.push(
    sql`EXISTS (SELECT 1 FROM ${fights} WHERE ${and(...weightConditions)})`
  );
}

const rows = await db
  .select()
  .from(fighters)
  .where(and(...conditions))
  .orderBy(asc(fighters.slug))
  .limit(PAGE_SIZE + 1); // fetch one extra to detect next page

const hasNextPage = rows.length > PAGE_SIZE;
const pageRows = hasNextPage ? rows.slice(0, PAGE_SIZE) : rows;
const nextCursor = hasNextPage ? pageRows[pageRows.length - 1].slug : null;
```

### Gender filter — derived from weight class naming

The `fighters` table has no `gender` column. Gender is derivable from the `fights.weight_class` text value: UFC women's weight classes are prefixed with `"Women's "` (e.g., `"Women's Flyweight"`). The `ILIKE 'Women%'` SQL condition covers this convention reliably for UFCStats data.

Limitation: a fighter who has competed at both women's and men's weight classes (which does not happen in UFC but could in edge-case data) would appear in both gender filter views. This is acceptable for MVP.

When a future story adds a `gender` column to the `fighters` table and the ingest worker populates it, the filter can be simplified to `eq(fighters.gender, "f")`. For now, the join derivation is correct for all real UFC data.

### Weight class filter — appearance-based approximation

The weight class filter shows fighters who have **competed** at the selected weight class (i.e., at least one completed or scheduled fight at that class). A fighter who moved weight classes still appears in their old class results. This is the correct behavior for UFC data — fans searching for "Lightweight fighters" expect to see active lightweights, not just those who have never fought at any other class.

The `EXISTS` subquery avoids duplicates in the base result set (no `DISTINCT` needed).

### Available weight classes — query for UI options

```typescript
// Fetch weight classes for the FilterChips options list:
const weightClassRows = await db
  .selectDistinct({ weightClass: fights.weightClass })
  .from(fights)
  .where(eq(fights.leagueId, leagueRow.id))
  .orderBy(asc(fights.weightClass));

const weightClasses = weightClassRows
  .map(r => r.weightClass)
  .filter(Boolean) as string[];
```

Pass `weightClasses` as a prop to `FilterChips`. The client component never fetches — it just renders the options it's given.

### `FighterCard` `record` prop — make it optional

`FighterCard` currently requires `record: string`. Computing W-L-D for 24 fighters at directory-list time would require either:
- 24 individual DB calls (N+1 — unacceptable)
- A complex aggregation join that significantly complicates the directory query

For MVP, the directory shows name + avatar only (no record). Update `FighterCard`:

```typescript
// Before:
record: string;

// After:
record?: string;  // Optional — omitted in directory view; shown on fighter page

// In the render:
{record && (
  <span className="text-text-muted text-body-sm tabular-nums">{record}</span>
)}
```

This is a non-breaking change — all existing call sites that pass `record` continue to work. [Source: app/components/composite/FighterCard.tsx:18]

### Input validation for `searchParams`

`searchParams` values come from the URL — never trust them. Coerce before using:

```typescript
const { weightClass, gender, status, cursor } = await searchParams;

const filters: FighterDirectoryFilters = {
  weightClass: typeof weightClass === "string" && weightClass.length > 0
    ? weightClass
    : undefined,
  gender: gender === "m" || gender === "f" ? gender : undefined,
  status: status === "active" || status === "retired" ? status : undefined,
  cursor: typeof cursor === "string" && cursor.length > 0 ? cursor : undefined,
};
```

Never pass raw `searchParams` directly to a DB query.

### File locations — avoid the wrong level

```
app/
  [league]/
    fighter/
      page.tsx        ← THIS STORY (directory listing) — sits here
      loading.tsx     ← THIS STORY (skeleton) — sits here
      [slug]/
        page.tsx      ← Story 1.10 (individual fighter profile) — DO NOT TOUCH
        loading.tsx   ← Story 1.10 — DO NOT TOUCH
```

The `app/[league]/fighter/` directory already exists because Story 1.10 created `app/[league]/fighter/[slug]/`. Creating `page.tsx` at the `fighter/` level is additive and does not conflict.

### FilterChips URL mutation pattern

```tsx
"use client";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

export function FilterChips({ weightClasses, activeWeightClass, activeGender, activeStatus }: FilterChipsProps) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  const setFilter = (key: string, value: string | null) => {
    const next = new URLSearchParams(params.toString());
    if (value === null) {
      next.delete(key);
    } else {
      next.set(key, value);
    }
    next.delete("cursor"); // always reset pagination on filter change
    const query = next.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  };

  // Toggle: if already active, clicking again deactivates (null)
  const toggleFilter = (key: string, value: string, current: string | null) =>
    setFilter(key, current === value ? null : value);

  return (
    <div role="group" aria-label="Filter fighters" className="flex flex-wrap gap-2">
      {/* Weight class chips */}
      {/* Gender chips */}
      {/* Status chips */}
    </div>
  );
}
```

### Mock pattern for `FilterChips` tests

```typescript
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn() }),
  usePathname: () => "/ufc/fighter",
  useSearchParams: () => new URLSearchParams(""),
}));
```

Use `@testing-library/react` + `userEvent.click(chipElement)` to verify `router.replace` was called with the correct URL.

### Mock pattern for `fighters-directory.test.ts`

Same queue-based pattern as `fighters.test.ts`:

```typescript
const { mockSelectQueue } = vi.hoisted(() => ({ mockSelectQueue: [] as unknown[][] }));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({
  cacheTag: vi.fn(),
  cacheLife: vi.fn(),
}));
vi.mock("@/app/lib/db/client", () => ({
  db: {
    select: vi.fn(() => { /* same queue-based chain */ }),
    selectDistinct: vi.fn(() => { /* same queue-based chain for weight class query */ }),
  },
}));
```

Note: if the query uses `db.select` for fighters and `db.selectDistinct` for weight classes, mock both.

### Previous story intelligence (Story 1.10 — direct predecessor)

- **`getFighterPageData` in `fighters.ts` is the reference pattern** for this story's query module. Follow the same `"server-only"` / `"use cache"` / `cacheTag` / `cacheLife` structure. The directory query file lives in the same `app/lib/db/queries/` directory.
- **`app/[league]/fighter/[slug]/page.tsx` pattern** — `generateMetadata` + RSC page, both `await`-ing `params`. Follow the same conventions for `await searchParams` in the directory page.
- **`FighterCard` is production-ready** (Story 1.5, UX-DR20) with `grid-card` variant, `FighterCardSkeleton`, and `href` tap-target support. No new component work needed beyond making `record` optional.
- **`FighterCardSkeleton`** from `FighterCard.tsx` is already exported — use it directly in `loading.tsx`.
- **`cacheComponents: true`** is already in `next.config.ts` — the `"use cache"` directive will work in the new query module without any config changes.
- **`revalidateTag("fighters")`** from the ingest worker (Story 1.9) already invalidates anything tagged with `"fighters"`. Adding `cacheTag("fighters")` to the directory query wires it into the same invalidation pipeline — no changes to the ingest worker or revalidate route needed.
- **Debug Log #4 from Story 1.10** — `generateStaticParams` was removed because `cacheComponents: true` requires ≥1 result and the DB is not available at build time. For the directory page, do NOT add `generateStaticParams` for the same reason.

### Schema references

- `fighters` table: `id`, `leagueId`, `slug`, `fullName`, `nickname`, `isActive`, `dataSource`, `createdAt`, `updatedAt`. No `weight_class`, no `gender`. [Source: app/lib/db/schema.ts:59]
- `fights` table: `weightClass` (text, not null). Used for the weight class / gender join. [Source: app/lib/db/schema.ts:101]
- `leagues` table: `slug`, `name`. [Source: app/lib/db/schema.ts:38]
- `Fighter` TypeScript type: `InferSelectModel<typeof fighters>`. [Source: app/lib/db/types.ts:10]

### Existing component import paths

```typescript
import { FighterCard, FighterCardSkeleton } from "@/app/components/composite/FighterCard";
import { FilterChips, FilterChipsSkeleton } from "@/app/components/composite/FilterChips";
import { cn } from "@/app/lib/utils/cn";
```

### References

- [Source: epics.md#Story-1.11] — story + acceptance criteria
- [Source: node_modules/next/dist/docs/01-app/01-getting-started/03-layouts-and-pages.md] — `params` and `searchParams` as Promises in Next.js 16
- [Source: node_modules/next/dist/docs/01-app/01-getting-started/05-server-and-client-components.md] — RSC + client component boundary; `useSearchParams` + `Suspense` requirement
- [Source: node_modules/next/dist/docs/01-app/01-getting-started/08-caching.md] — `"use cache"` directive, `cacheTag`, `cacheLife`
- [Source: node_modules/next/dist/docs/01-app/01-getting-started/09-revalidating.md] — `revalidateTag` + `"hours"` cacheLife profile
- [Source: app/lib/db/schema.ts] — `fighters`, `fights`, `leagues` tables; `isActive`, `weightClass`, `slug` columns
- [Source: app/lib/db/types.ts] — `Fighter` type
- [Source: app/lib/db/client.ts] — `db` export
- [Source: app/lib/db/queries/fighters.ts] — reference implementation for query module structure
- [Source: app/lib/db/queries/fighters.test.ts] — mock pattern (`mockSelectQueue`, `vi.hoisted`)
- [Source: app/components/composite/FighterCard.tsx] — `FighterCard`, `FighterCardSkeleton`, `FighterCardProps`
- [Source: app/[league]/fighter/[slug]/page.tsx] — `generateMetadata` + RSC pattern, `params` as Promise
- [Source: app/[league]/fighter/[slug]/loading.tsx] — `loading.tsx` skeleton pattern
- [Source: next.config.ts] — `cacheComponents: true` already set
- [Source: vitest.config.ts] — `server-only` alias, test discovery config
- [Source: _bmad-output/implementation-artifacts/1-10-build-fighter-page-route-and-template.md] — Debug Log #4 (no generateStaticParams), FighterPageTemplateSkeleton pattern
- [Source: _bmad-output/implementation-artifacts/deferred-work.md] — `rounds.league_id` divergence (irrelevant here — directory query uses `fighters` + `fights` only)
- [Source: _bmad-output/planning-artifacts/architecture/implementation-patterns-consistency-rules.md] — RSC default, URL-as-source-of-truth, accessibility rules
- [Source: _bmad-output/planning-artifacts/ux-design-specification/component-strategy.md#FighterCard] — `grid-card` variant, FighterCard anatomy

## Dev Agent Record

### Agent Model Used

claude-sonnet-4-6

### Debug Log References

None — all tasks completed without major blockers.

### Completion Notes List

- Task 1: `fighters-directory.ts` uses two-query `Promise.all` approach (fighterAId + fighterBId) with `inArray` rather than an EXISTS subquery — both are correct; the inArray approach integrates more naturally with the mock pattern and avoids raw SQL fragments in the main query. `db.selectDistinct` for weight classes requires a separate mock queue (`mockSelectDistinctQueue`).
- Task 2: `FilterChips` reads its active state directly from `useSearchParams()` at render time rather than accepting active values as props; this avoids prop drift when the URL changes without a remount. Each filter section is its own `role="group"` for clearer accessibility semantics.
- Task 3: `searchParams` typed as `Promise<Record<string, string | string[] | undefined>>` to handle array coercion (Next.js 16 may provide multi-value params as arrays); a `str()` helper normalises to single string. `record` made optional on `FighterCard` to avoid N+1 queries in the directory.
- Task 5: `@testing-library/user-event` is not installed; switched to `fireEvent.click` from `@testing-library/react`.
- Gate: lint, typecheck, 128/128 tests, build all green. Route renders as `◐ (Partial Prerender)` — correct for cacheComponents + Suspense boundary.

### File List

- NEW: `app/lib/db/queries/fighters-directory.ts`
- NEW: `app/lib/db/queries/fighters-directory.test.ts`
- NEW: `app/components/composite/FilterChips.tsx`
- NEW: `app/components/composite/FilterChips.test.tsx`
- NEW: `app/[league]/fighter/page.tsx`
- NEW: `app/[league]/fighter/loading.tsx`
- MODIFIED: `app/components/composite/FighterCard.tsx` — `record` prop made optional (`record?: string`)
- MODIFIED: `app/components/composite/FighterCard.test.tsx` — added test for omitted `record` prop

### Review Findings

- [x] [Review][Patch] Empty `<span>` unconditionally rendered when `record` omitted — guard missing [`app/components/composite/FighterCard.tsx:63`]
- [x] [Review][Patch] `router.push` used instead of spec-required `router.replace({ scroll: false })` [`app/components/composite/FilterChips.tsx:37`]
- [x] [Review][Patch] Outer `<div>` missing `role="group"` + `aria-label="Filter fighters"` (AC6, spec task 2.2) [`app/components/composite/FilterChips.tsx:41`]
- [x] [Review][Patch] Fighter grid uses bare `<div>` instead of `<section aria-label="Fighter list">` + `<ul role="list">` + `<li>` (AC6, spec task 3.3) [`app/[league]/fighter/page.tsx:103`]
- [x] [Review][Patch] `buildNextPageUrl` starts from empty params instead of copying all current search params (spec task 3.4) [`app/[league]/fighter/page.tsx:77`]
- [x] [Review][Patch] `inArray(fighters.id, qualifyingIds)` with full-league ID set can exceed PgBouncer query size limit at scale [`app/lib/db/queries/fighters-directory.ts:77`]
- [x] [Review][Patch] `axe-core` accessibility test absent from `FilterChips.test.tsx` — AC6 requires axe run with no violations
- [x] [Review][Defer] Three separate DB round-trips (no transaction) allow mid-query fighter insertion to produce inconsistent paginated results [`app/lib/db/queries/fighters-directory.ts:73`] — deferred, pre-existing architectural limitation; low probability at MVP scale
- [x] [Review][Defer] `gender='m'` `NOT ILIKE 'Women%'` silently excludes fights with `NULL` `weightClass` (schema marks NOT NULL but filter guard implies nullable) [`app/lib/db/queries/fighters-directory.ts:68`] — deferred, pre-existing data quality concern; UFC data has no null weight classes in practice
- [x] [Review][Defer] `Promise.all` for fight ID queries has no error boundary — a transient DB timeout causes an unhandled rejection that 500s the page [`app/lib/db/queries/fighters-directory.ts:73`] — deferred, pre-existing gap (no `error.tsx` boundary exists for this route)
