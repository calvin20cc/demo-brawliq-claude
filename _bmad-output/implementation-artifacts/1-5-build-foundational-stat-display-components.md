# Story 1.5: Build Foundational Stat-Display Components

Status: review

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a **fan looking at a fighter's page**,
I want **fighter portraits, stat rows, and dense stat grids rendered in the brand palette**,
so that **statistics are scannable and readable on mobile**.

## Acceptance Criteria

[Source: epics.md#Story-1.5, lines 566–574]

1. **Given** the brand tokens exist (Story 1.2), **when** I view the dev-only `/styleguide` route, **then** `FighterAvatar` renders a circular crop (40–56px) with a brand-gold border on hover (UX-DR16). [Source: epics.md#UX-DR16, line 275]
2. **And** `StatRow` renders a three-column row — left value / centered label / right value — with the favored side in **brand gold, font weight 600** (UX-DR14). [Source: epics.md#UX-DR14, line 273; component-strategy.md §StatRow, lines 51–56]
3. **And** `StatGrid` renders a paired two-column dense grid using a **real `<table>` element with `<th>` headers**, favored side highlighted in brand gold **per row independently** (UX-DR13, NFR-A2/A3). [Source: epics.md#UX-DR13, line 272; component-strategy.md §StatGrid, lines 43–49; design-direction-decision.md line 29]
4. **And** `FighterCard` composes the above (Avatar + name + record + key stat) into a **list-row** variant and a **grid-card** variant (UX-DR20). [Source: epics.md#UX-DR20, line 282; component-strategy.md §FighterCard, lines 76–80]
5. **And** every component has **Default / Hover / Loading-skeleton** states and passes **axe-core** a11y checks. [Source: epics.md line 574]

### Scope guardrails (read before coding)

- **In scope:** the four presentational components + their Loading-skeleton states + a `/styleguide` showcase section + co-located Vitest/axe tests. These are **pure-render** components — no data fetching, no DB, no routing.
- **OUT of scope (do NOT build here):** the tap-to-expand "situational drawer" interaction described for StatRow/StatGrid in the UX spec. Story 1.5's AC#5 lists only **Default / Hover / Loading-skeleton** — there is no "tapped/expanded" state in this story. The drawer belongs to Epic 3 (situational splits). Keeping it out means **these components stay React Server Components** (hover is pure CSS; no `"use client"` needed). [Source: epics.md line 574 vs component-strategy.md lines 46/56 — AC intentionally narrower]
- **OUT of scope:** the `mini` FighterCard variant (search-suggestion). DR20 defines three variants but AC#4 requires only `list-row` + `grid-card`. [Source: epics.md line 573]
- **OUT of scope:** wiring real fighter data (that's ingest, Story 1.7) and the fighter page route (Story 1.10). The styleguide showcase uses hard-coded sample props / a local placeholder image.

## Tasks / Subtasks

- [x] **Task 0: Add the two resolved dependencies & a `cn` helper** (AC: 5) — *do first*
  - [x] 0.1: `npm install -D vitest-axe axe-core` (test-only; satisfies AC#5's "passes axe-core checks"). Wire the matcher into `vitest.setup.ts`: `import "vitest-axe/extend-expect";` (and, if TS complains, add the `vitest-axe` matcher types). [Decision A2 below]
  - [x] 0.2: Create `app/lib/utils/cn.ts` — a **dependency-free** class-name joiner (no clsx/tailwind-merge; project tree is intentionally lean): `export function cn(...parts: Array<string | false | null | undefined>) { return parts.filter(Boolean).join(" "); }` + a co-located `cn.test.ts`. Import as `@/app/lib/utils/cn`. [Decision A1 below; alias is `@/app/...` — see Project Structure Notes]
- [x] **Task 1: FighterAvatar** (AC: 1, 5) — `app/components/atomic/FighterAvatar.tsx`
  - [x] 1.1: Named export `FighterAvatar`. Props: `{ src?: string; name: string; size?: 40 | 48 | 56; className?: string }`. Default `size=48`.
  - [x] 1.2: Render a circular crop with `next/image` when `src` is present: `rounded-full`, fixed `width`/`height` = `size` (reserve dimensions → no CLS, NFR-P1), `alt={name}`, `className="object-cover"`. Wrap in a `<span>` with `overflow-hidden rounded-full`.
  - [x] 1.3: **Fallback** when `src` is absent: a circle (`bg-surface-2`) showing the fighter's initials (derive from `name`, max 2 chars, `font-display`, `text-text-muted`), `aria-hidden` on the glyph but accessible name via the wrapper (`role="img" aria-label={name}`). The spec doesn't define fallback copy — initials is the chosen pattern. [Source: UX research — gap #2]
  - [x] 1.4: **Hover border:** `border border-transparent hover:border-brand-gold transition-colors`. (Border width not specified by spec → use 1px component-border convention, gold token. [Source: visual-design-foundation.md line 87 — 2px is the focus ring; 1px is component borders]) Respect `prefers-reduced-motion` (the `transition-colors` is fine; do not add large motion).
  - [x] 1.5: `FighterAvatarSkeleton` (or `loading` story) — a `rounded-full bg-surface-2 animate-pulse` circle of `size`.
  - [x] 1.6: Co-located `FighterAvatar.test.tsx`: renders `<img>` with correct alt when `src` given; renders initials + `aria-label` fallback when no `src`; axe clean.
- [x] **Task 2: StatRow** (AC: 2, 5) — `app/components/atomic/StatRow.tsx`
  - [x] 2.1: Named export `StatRow`. Props: `{ label: string; left: string | number; right: string | number; favored?: "left" | "right" | "none"; variant?: "compact" | "comfortable" }`. Default `favored="none"`, `variant="comfortable"`.
  - [x] 2.2: Layout — three columns via flex: `flex items-center justify-between`. Left value (`text-stat tabular-nums`), centered label (`text-text-muted font-mono uppercase tracking-[0.1em] text-[11px]`), right value (`text-stat tabular-nums`). [Source: ux-design-directions.html lines 173–176]
  - [x] 2.3: Favored side gets `text-brand-gold font-semibold` (weight-600) **and** a non-visual cue: `aria-label={\`${value} (favored)\`}` on that value — color must not be the only signal (NFR-A3 / color-independence). [Source: component-strategy.md line 49; responsive-design-accessibility.md line 59]
  - [x] 2.4: `variant`: `compact` → tighter vertical padding (`py-1.5`); `comfortable` → `py-2.5` (mockup uses `padding: 10px 0`). Compose classes with `cn`.
  - [x] 2.5: `StatRowSkeleton` — three `animate-pulse bg-surface-2` bars matching the row layout.
  - [x] 2.6: `StatRow.test.tsx`: favored side has gold class + `(favored)` accessible label; non-favored has neither; both variants render; axe clean.
- [x] **Task 3: StatGrid** (AC: 3, 5) — `app/components/atomic/StatGrid.tsx`
  - [x] 3.1: Named export `StatGrid`. Props: `{ caption: string; leftLabel: string; rightLabel: string; rows: Array<{ label: string; left: string|number; right: string|number; favored?: "left"|"right"|"none" }> }`.
  - [x] 3.2: **Render a real `<table>`** (NOT a CSS-grid of divs — hard rule). Structure: `<caption className="sr-only">{caption}</caption>`, a `<thead>` with `<th scope="col">` for the metric column + the two fighter columns, `<tbody>` with one `<tr>` per row; row label in `<th scope="row">`. [Source: component-strategy.md line 49; visual-design-foundation.md line 85; responsive-design-accessibility.md lines 62, 102]
  - [x] 3.3: Style the table to look like the dense two-column grid: `border-collapse`, cell borders via `border-border` (1px), cell padding `px-3 py-2.5`, labels `font-mono uppercase text-[9px] tracking-[0.1em] text-text-muted`, values `text-stat font-semibold tabular-nums`. [Source: ux-design-directions.html lines 267–291]
  - [x] 3.4: Per-row favored cell: `text-brand-gold` + `aria-label="… (favored)"` (each row decides independently). [Source: design-direction-decision.md line 29]
  - [x] 3.5: `StatGridSkeleton` — a `<table>` of `animate-pulse` cells matching the row count/shape (keep it a table for layout parity).
  - [x] 3.6: `StatGrid.test.tsx`: asserts a `<table>` is rendered (`getByRole("table")`), `<th scope="col">`/`<th scope="row">` present (`getAllByRole("columnheader"/"rowheader")`), caption present, favored cell has gold + `(favored)` label; axe clean (this is the load-bearing a11y test — NFR-A2/A3).
- [x] **Task 4: FighterCard** (AC: 4, 5) — `app/components/composite/FighterCard.tsx`
  - [x] 4.1: Named export `FighterCard`. Props: `{ name: string; record: string; keyStat?: { label: string; value: string|number }; avatarSrc?: string; variant: "list-row" | "grid-card"; href?: string; className?: string }`.
  - [x] 4.2: Composes `FighterAvatar` (size 40 for list-row, 56 for grid-card) + name (`font-display text-h3` grid / `text-body` list) + record (`text-text-muted text-body-sm`) + optional key stat (`text-stat tabular-nums`). [Source: component-strategy.md lines 76–80]
  - [x] 4.3: `list-row` → horizontal `flex items-center gap-3` row on `bg-surface` with `hover:bg-surface-2`. `grid-card` → vertical card `flex flex-col gap-2 bg-surface border border-border rounded p-4` with `hover:border-brand-gold`. Compose with `cn`.
  - [x] 4.4: If `href` given, wrap in `next/link` (`Link`) so the whole card is one tap target (≥44px height — NFR-A2 touch target). Keep it keyboard-focusable; do NOT strip the global gold focus ring. [Source: responsive-design-accessibility.md line 63; globals.css :focus-visible]
  - [x] 4.5: `FighterCardSkeleton` for both variants (avatar circle + text bars), `animate-pulse bg-surface-2`.
  - [x] 4.6: `FighterCard.test.tsx`: both variants render name/record/keyStat; avatar present; `href` produces a link; axe clean.
- [x] **Task 5: Styleguide showcase** (AC: 1–5) — extend `app/styleguide/page.tsx`
  - [x] 5.1: Add a "Components" section rendering each of the four components in **Default / Hover-hint / Loading-skeleton** columns side-by-side, with realistic sample data. (Hover can't be forced statically — render the default and note hover in a label, or add a small always-on "hover" sample by applying the hover classes directly for visual proof.)
  - [x] 5.2: Use a **local placeholder portrait** for FighterAvatar (e.g. reuse `public/assets/brawlIQlogoMar2022v3.png` or a new `public/assets/avatar-placeholder.*`) — no remote fighter URLs exist until ingest (1.7). **Do not** add Supabase `remotePatterns` to `next.config.ts` in this story (defer to 1.10 when real CDN URLs land). [Source: codebase inventory item 7 — next.config.ts has no images config]
  - [x] 5.3: Keep all class strings as **literals** so Tailwind v4's scanner emits them (the file already documents this). [Source: app/styleguide/page.tsx line 7]
- [x] **Task 6: Verify** (AC: all)
  - [x] 6.1: `npm run lint` (eslint, `--max-warnings=0`), `npm run typecheck`, `npm run format:check`, `npm run test` — all green. Confirm new axe tests run under jsdom.
  - [x] 6.2: Manually load `/styleguide` (`npm run dev`) and confirm the four components render in both light and dark themes (use the existing `ThemeToggle`) at a 360px-wide viewport (mobile-first). [Source: responsive-design-accessibility.md line 5]
  - [x] 6.3: Populate Dev Agent Record (File List, Completion Notes).

## Dev Notes

### Resolved decisions (confirmed with Calvin, 2026-06-09 — do not re-litigate)

- **A1 — Build plain, defer shadcn/ui.** The architecture says these components "compose shadcn/ui primitives (Avatar, Card, Table, Skeleton)" and use a `cn` from `@/lib/utils` [Source: component-strategy.md lines 12–16, 151], **but none of that exists in the repo** — no `components/ui`, no `components.json`, no `clsx`/`cva`/`tailwind-merge`, no `cn`. Decision: build the four components as **plain semantic components using the existing `globals.css` token utilities**. Add a tiny dependency-free `cn` (Task 0.2). Adopt shadcn/ui later, when a component genuinely needs Radix behavior (e.g. the Story 1.12 command menu / dialogs). Rationale: these four atoms are trivial; the StatGrid must be hand-authored semantic `<table>` markup regardless; staying dependency-light protects NFR-P2 (≤150KB first-load JS) and matches the current tree.
- **A2 — Add `vitest-axe` for the a11y gate.** No axe library is installed (`axe-core` is only transitive). Decision: add `vitest-axe` + `axe-core` as **devDependencies** and assert `expect(await axe(container)).toHaveNoViolations()` in each component test. This literally satisfies AC#5 in the existing Vitest + jsdom setup. [Source: codebase inventory item 5]
- **A3 — Preview in the existing `/styleguide` route, not Storybook.** The architecture's intended playground is Storybook [Source: starter-template-evaluation.md#supporting-tooling], but Storybook is not installed and the AC explicitly allows "the development storybook (**or `/styleguide`**)". A dev-only `/styleguide` route already exists from Story 1.2 (`app/styleguide/page.tsx`, 404s in production). Decision: extend it. Defer Storybook to a dedicated tooling story if ever wanted.

### Components are React Server Components

Default posture is RSC; `"use client"` only on interactive islands [Source: core-architectural-decisions.md#frontend-architecture; project-structure-boundaries.md#component-boundaries]. Because the tap-to-expand drawer is **out of scope** (see Scope guardrails), all four components are pure-render — **do not add `"use client"`**. Hover states are CSS-only (`hover:` utilities). The existing reference atom pattern (`app/components/theme/ThemeProvider.tsx` is client only because it uses hooks; `ThemeToggle.tsx` is client for `useTheme`) — your components need neither.

### Brand tokens — the exact utilities to use (Story 1.2 output)

Tokens live in **`app/globals.css`** via Tailwind v4 CSS-first `@theme` blocks. **There is NO `tailwind.config.ts`.** [Source: app/globals.css; codebase inventory items 1–2] Use these utilities — **never hardcode color/size literals** [Source: component-strategy.md line 151]:

| Need | Utility | Token |
|---|---|---|
| Favored side / gold accent | `text-brand-gold` (or `text-prediction-favored`) | `--color-brand-gold` `#c8962e` |
| Favored emphasis weight | `font-semibold` | weight-600 |
| Avatar hover border | `hover:border-brand-gold` | brand-gold |
| Card/panel surface | `bg-surface` | theme-aware `--surface` |
| Elevated/skeleton surface | `bg-surface-2` | theme-aware `--surface-2` |
| Borders (grid lines, card) | `border-border` | theme-aware `--border` |
| Primary text | `text-text` | theme-aware `--text` |
| Muted labels | `text-text-muted` | theme-aware `--text-muted` |
| Stat values | `text-stat tabular-nums` | 14/18 mono numerics |
| Mono labels | `font-mono` | Geist Mono |
| Card title | `font-display text-h3` | Newsreader 22/28 |

- **Dark is the default theme**; light is opt-in via `next-themes` (`.light`/`.dark` class). Theme-aware tokens (`surface`, `text`, `border`) automatically follow the mode — that's why you must use them rather than the static brand hexes for backgrounds/text. [Source: globals.css lines 67–97]
- **Global focus ring is provided**: `:focus-visible { outline: 2px solid var(--color-brand-gold); outline-offset: 2px; }` [Source: globals.css lines 100–105]. Do **not** set `outline: none` anywhere.
- **No spacing/radius tokens** are defined — use Tailwind's default scale (`p-4`, `gap-3`, `rounded`, `rounded-full`). [Source: codebase inventory item 1]
- `sr-only`, `animate-pulse`, `tabular-nums`, `object-cover` are all stock Tailwind v4 utilities — available without config.

### Accessibility requirements (AC#5 is the bar)

- **Target: WCAG 2.1 AA** (NFR-A1). **axe-core blocks PRs** in CI. [Source: responsive-design-accessibility.md lines 45, 79, 87]
- **StatGrid must be a real `<table>` with `<th>` headers** — no div-grid hacks. Add `scope="col"`/`scope="row"` on every `<th>` and an `sr-only <caption>` (spec mandates table+th but is silent on scope/caption — add them to clear axe and WCAG AA). [Source: component-strategy.md line 49; UX research gap #3]
- **Favored side must be conveyed non-visually** (not gold color alone): use `aria-label="<value> (favored)"`. [Source: component-strategy.md line 49; responsive-design-accessibility.md line 59]
- **Contrast:** brand-gold on dark bg = 6.8:1 (passes AA). [Source: responsive-design-accessibility.md line 58]
- **Touch targets ≥ 44×44px** for interactive surfaces (FighterCard link). [Source: responsive-design-accessibility.md line 63]
- **Reduced motion (NFR-A5):** keep skeleton/hover animation minimal; `animate-pulse` + `transition-colors` are acceptable. [Source: component-strategy.md line 154]
- **FighterAvatar:** `next/image` requires meaningful `alt` (the fighter name); fallback circle needs an accessible name via `aria-label`.

### Performance (NFR-P1/P2)

- Reserve `width`/`height` on `next/image` (FighterAvatar) to avoid CLS (target CLS < 0.1). [Source: non-functional-requirements.md#performance NFR-P1]
- Keeping components RSC + zero new runtime deps keeps first-load JS within the 150KB budget (NFR-P2).

### Loading-skeleton pattern

"Skeleton matching the final layout. No spinners on content surfaces." [Source: ux-consistency-patterns.md line 88; implementation-patterns-consistency-rules.md line 135]. Ship a `<Name>Skeleton` named export per component that mirrors the real layout using `bg-surface-2 animate-pulse` blocks. The page-level `<Suspense>` wiring is a later (route) story — here we just provide the skeleton building blocks.

### Project Structure Notes

- **Paths (confirmed against the tree):** `FighterAvatar.tsx`, `StatRow.tsx`, `StatGrid.tsx` → **`app/components/atomic/`**; `FighterCard.tsx` → **`app/components/composite/`** (it composes atoms). PascalCase files. [Source: project-structure-boundaries.md#complete-project-directory-structure; implementation-patterns-consistency-rules.md#typescript--react-code] These directories do not exist yet — create them.
- **⚠️ Import alias is `@/app/...`, NOT `@/...`** — `tsconfig.json` maps `"@/*": ["./*"]` (repo root), so the real import is e.g. `import { FighterAvatar } from "@/app/components/atomic/FighterAvatar";` (mirror `app/layout.tsx:4` → `@/app/components/theme/ThemeProvider`). The architecture docs that write `@/lib/utils` / `@/components/...` are **wrong for this repo** — always prefix `@/app/`. [Source: codebase inventory item 6; 1-3/1-4 story intelligence]
- **Named exports** for components (not default). Default export is only for route `page.tsx`/`layout.tsx`. Add a JSDoc block on each component citing the story + UX-DR (matches `ThemeToggle.tsx` convention). [Source: codebase inventory item 3]
- **Co-locate tests:** `FighterAvatar.test.tsx` next to `FighterAvatar.tsx`, etc. [Source: implementation-patterns-consistency-rules.md#file-structure-rules]

### Testing standards

- **Vitest 4 + @testing-library/react + jsdom**, globals on, jest-dom matchers via `vitest.setup.ts` (which also polyfills `matchMedia`). Run with `npm run test` (`vitest run`). [Source: codebase inventory item 5]
- Established pattern (mirror it): `app/components/theme/ThemeProvider.test.tsx` — `render()` + `screen` + explicit `vitest` imports.
- **a11y assertions:** after adding `vitest-axe` (Task 0.1), `const { container } = render(<C .../>); expect(await axe(container)).toHaveNoViolations();` in each test.
- Prefer **role-based queries** (`getByRole("table")`, `getAllByRole("columnheader")`, `getByRole("img", { name })`) — they double as a11y assertions.
- Lint is strict (`eslint . --max-warnings=0`); Prettier enforced (2-space, double quotes, semicolons, trailing commas). lefthook pre-commit auto-fixes + re-stages.

### Previous story intelligence

- **Story 1.2 (brand tokens + styleguide) — `done`.** Created `app/globals.css` (the only CSS file, Tailwind v4 `@theme`), `app/layout.tsx` wiring `next/font` (Geist, Geist Mono, Newsreader) to the `--font-*` tokens, and the dev-only `app/styleguide/page.tsx` + `ThemeToggle.tsx`. The styleguide is the established showcase surface and 404s in production. Token utilities and the focus ring all come from here. [Source: 1-2-establish-brand-theme-tokens.md]
- **Story 1.4 (DB schema) — `done` (2026-06-09).** Reinforced repo conventions you must follow: package manager is **npm** (not pnpm, despite architecture docs); tooling is strict (lint `--max-warnings=0`, typecheck, format:check, vitest); `@/app/...` alias; named exports; JSDoc citing the story. No DB is touched in 1.5. [Source: 1-4-create-initial-database-schema.md]
- **Recurring doc-vs-repo drift (verify against code, not docs):** architecture references to `tailwind.config.ts`, `@/lib/utils`, `pnpm`, and pre-existing shadcn primitives are all **stale** — none match the actual repo. Trust `globals.css`, `tsconfig.json`, and `package.json`.

### Git intelligence

- Recent commits established: `4df28db` Supabase+Drizzle (Story 1.3), `55a42bc` brand theme tokens + dev tooling (Story 1.2 — the styleguide + token pattern you build on), `46c9d49` UX spec + architecture. Working branch is `dev` (PR'd to `main`). The "read a file from disk and assert content" Vitest pattern came from 1.2 (used for token tests) — for 1.5 prefer **render-based** component tests instead, since these are real React components exercisable in jsdom.

### Latest tech information (Next 16.2.6 / React 19.2.4 — post-training; verify locally)

**AGENTS.md mandate:** "This is NOT the Next.js you know — read the relevant guide in `node_modules/next/dist/docs/` before writing any code." The docs ARE present. Before coding, read:
- `node_modules/next/dist/docs/01-app/03-api-reference/02-components/image.md` — `next/image` API for **FighterAvatar** (props, `fill` vs `width`/`height`, remote images). [confirmed present — codebase inventory item 9]
- `node_modules/next/dist/docs/01-app/01-getting-started/05-server-and-client-components.md` — confirm RSC defaults for Next 16.
- `node_modules/next/dist/docs/01-app/02-guides/testing/vitest.md` — project's sanctioned Vitest approach for components.
- `node_modules/next/dist/docs/01-app/01-getting-started/13-fonts.md` — fonts are already wired in `layout.tsx`; only read if touching typography.

Pins: `next@16.2.6`, `react@19.2.4`, `react-dom@19.2.4`, `tailwindcss@^4`, `vitest@^4.1.7`, `@testing-library/react@^16.3.2`, `jsdom@^29.1.1`. Add: `vitest-axe`, `axe-core` (devDeps).

### References

- [Source: `_bmad-output/planning-artifacts/epics.md#Story-1.5`] (lines 560–574 — AC); `#UX-DR13` (272), `#UX-DR14` (273), `#UX-DR16` (275), `#UX-DR20` (282)
- [Source: `_bmad-output/planning-artifacts/ux-design-specification/component-strategy.md`] — §StatGrid (43–49), §StatRow (51–56), §FighterCard (76–80), implementation strategy (151–155)
- [Source: `_bmad-output/planning-artifacts/ux-design-specification/visual-design-foundation.md`] — color tokens (7–39), type scale (42–64), focus ring (87), semantic tables (85)
- [Source: `_bmad-output/planning-artifacts/ux-design-specification/responsive-design-accessibility.md`] — mobile-first (5), table markup (62, 102), color-independence (59), contrast (58), touch targets (63), axe-in-CI (79, 87)
- [Source: `_bmad-output/planning-artifacts/ux-design-specification/design-direction-decision.md`] — per-row favored (29), dense grid adoption (16)
- [Source: `_bmad-output/planning-artifacts/ux-design-directions.html`] — concrete `.stat-row` CSS (173–176), `.stat-grid`/`.stat-cell` CSS (267–291)
- [Source: `_bmad-output/planning-artifacts/architecture/core-architectural-decisions.md`] — RSC default, theming, Next/React pins
- [Source: `_bmad-output/planning-artifacts/architecture/project-structure-boundaries.md`] — component dirs, boundaries, `@/` alias, image storage
- [Source: `_bmad-output/planning-artifacts/architecture/implementation-patterns-consistency-rules.md`] — naming, co-located tests, loading states, no-color-literals
- [Source: `_bmad-output/planning-artifacts/prd/non-functional-requirements.md`] — NFR-A1..A5 (accessibility), NFR-P1/P2 (performance)
- [Source: `app/globals.css`] — actual token definitions + focus ring (the source of truth)
- [Source: `app/styleguide/page.tsx`, `app/components/theme/ThemeToggle.tsx`] — showcase surface + component conventions
- [Source: `tsconfig.json`] — `@/*` → `./*` (so imports are `@/app/...`)
- [Source: `node_modules/next/dist/docs/01-app/...`] — authoritative Next 16 API docs (AGENTS.md mandate)

## Dev Agent Record

### Agent Model Used

Claude Opus 4.8 (1M context) — claude-opus-4-8[1m]

### Debug Log References

- `npm run test` → 9 files / 69 tests pass. (jsdom logs "HTMLCanvasElement getContext() not implemented" — benign noise from axe-core's color-contrast probe, which jsdom can't run without the `canvas` pkg; structural a11y is still asserted.)
- `npm run typecheck`, `npm run lint` (`--max-warnings=0`), `npm run format:check` → all clean.
- `npm run build` (Next 16.2.6 / Turbopack) → compiled successfully; `/styleguide` route builds (prerendered; 404s at runtime in production by design).

### Completion Notes List

All 5 ACs satisfied; all tasks complete. Four components built as plain token-based RSCs (no shadcn) per Decision A1.

**Implementation deviations from the spec text (intentional, all improvements):**
1. **a11y non-visual favored cue** — the story drafted `aria-label="<value> (favored)"` on the value `<span>`. That would trip axe's `aria-prohibited-attr` rule (aria-label is not allowed on a generic `<span>`). Used a visually-hidden `<span class="sr-only"> (favored)</span>` instead — same screen-reader signal, axe-clean. Applies to both StatRow and StatGrid.
2. **vitest-axe matcher wiring** — `vitest-axe@0.1.0` ships an **empty** `extend-expect.js` and has no package `exports` map, so `import "vitest-axe/extend-expect"` is a no-op. Registered the matcher via `expect.extend(await import("vitest-axe/matchers"))` in `vitest.setup.ts`, and added a root `vitest-axe.d.ts` declaring `toHaveNoViolations` (the package's matcher types are only reachable via an internal dist subpath).
3. **Placeholder image** — added `public/assets/avatar-placeholder.svg` for the styleguide demo; SVGs are served unoptimized by `next/image` automatically, so **no `next.config.ts` `remotePatterns` change was needed** (deferred to Story 1.10 when real Supabase CDN URLs land), as planned.

**Three forks resolved with Calvin up front** (see "Resolved decisions"): plain components (defer shadcn) / `vitest-axe` a11y gate / preview in `/styleguide`. The story's flagged risk — doc-vs-repo drift (architecture assumes shadcn, `tailwind.config.ts`, `@/lib/utils`, pnpm) — held true and was avoided by building against the real `globals.css` / `tsconfig.json`.

### File List

**NEW:**
- `app/components/atomic/FighterAvatar.tsx` + `FighterAvatar.test.tsx`
- `app/components/atomic/StatRow.tsx` + `StatRow.test.tsx`
- `app/components/atomic/StatGrid.tsx` + `StatGrid.test.tsx`
- `app/components/composite/FighterCard.tsx` + `FighterCard.test.tsx`
- `app/lib/utils/cn.ts` + `cn.test.ts`
- `public/assets/avatar-placeholder.svg` (styleguide demo image)
- `vitest-axe.d.ts` (matcher type augmentation)

**MODIFIED:**
- `app/styleguide/page.tsx` (added Story 1.5 "Components" showcase section)
- `vitest.setup.ts` (registered `vitest-axe` `toHaveNoViolations` via `expect.extend`)
- `package.json` + `package-lock.json` (`vitest-axe`, `axe-core` devDeps)

**Not modified (as planned):** `next.config.ts` — local SVG placeholder needs no `images` config.

### Change Log

- 2026-06-09 — Story 1.5 implemented (ready-for-dev → in-progress → review). Built FighterAvatar, StatRow, StatGrid (atomic) + FighterCard (composite) as plain token-based RSCs, each with a Loading-skeleton and co-located Vitest + axe tests; added a `cn` helper and a `/styleguide` showcase. 69 tests / lint / typecheck / format / production build all green.
- 2026-06-09 — Story 1.5 created (backlog → ready-for-dev). Comprehensive context assembled from epics + UX spec + architecture + live codebase inventory (3 parallel research agents). Resolved 3 forks with Calvin: build plain (defer shadcn), add `vitest-axe`, preview in `/styleguide`.
