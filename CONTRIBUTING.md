# Contributing to BrawlIQ Redesign

This is the day-to-day developer guide for the BrawlIQ website redesign repo. The authoritative source for all naming, structure, formats, communication, and process patterns is **`_bmad-output/planning-artifacts/architecture/implementation-patterns-consistency-rules.md`** — refer to it when in doubt.

## Local Dev Quick-Start

```bash
# Install dependencies (also runs `lefthook install` via the prepare script).
npm install

# Start the Next.js dev server on http://localhost:3000.
npm run dev

# Run the full check suite that CI runs.
npm run lint          # ESLint with TypeScript-strict rules
npm run format:check  # Prettier — does NOT modify files
npm run typecheck     # tsc --noEmit
npm test              # Vitest in run mode

# Format files in place.
npm run format
```

Node version is pinned via `.node-version` (currently `22.14.0`). Use `nvm`, `fnm`, or `volta` to honor it.

## Conventions

A short, hand-wavy summary of the conventions enforced by lint + format. Read the architecture shard for the full set.

- **Files:** `PascalCase.tsx` for React components; `kebab-case.ts` for utilities/hooks/libs; Next.js convention files (`page.tsx`, `layout.tsx`, `route.ts`, etc.) verbatim.
- **Identifiers:** `camelCase` for variables and functions, `PascalCase` for types and components, `SCREAMING_SNAKE_CASE` for constants. Booleans prefix with `is/has/can/should`.
- **Types/interfaces:** `PascalCase`. **Never** use the `I` prefix (`Fighter`, not `IFighter`).
- **Hooks:** prefix `use`. **Event handlers:** prop `onX`, internal `handleX`.
- **Database:** `snake_case` table and column names, plural tables (`fighters`, `fights`). The DB stays `snake_case`; the wire is `camelCase`; the translation happens at the I/O layer.
- **API responses:** unwrapped success responses (no `{ data: ... }` envelope). Errors follow RFC 7807 problem-details.
- **Component layering:** `app/components/ui/` (shadcn primitives) → `app/components/atomic/` (BrawlIQ atoms) → `app/components/composite/` → `app/components/templates/`. Sub-components used by only one feature live next to their parent.

## Environment & Secrets

- **Local env lives in `.env.local`** (gitignored). Copy `.env.example` (the committed shape) and fill in real values. Never commit real secrets; `.env.example` holds placeholders only.
- **Supabase API keys:** use the new **publishable** (`sb_publishable_…`, client-safe) and **secret** (`sb_secret_…`, server-only) keys — not the legacy `anon`/`service_role` keys.
  - Client-safe values are prefixed `NEXT_PUBLIC_` (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`) and may be read in browser code.
  - `SUPABASE_SECRET_KEY` and `DATABASE_URL` are **server-only**. A module that reads either MUST `import "server-only"` at the top so a `"use client"` import fails the build. The secret key bypasses Row-Level Security and must never reach the browser bundle or anything reachable from it.
- **`DATABASE_URL` vs `DIRECT_URL`:** `DATABASE_URL` is the **runtime** connection (Supabase transaction pooler, port 6543 — `prepare: false` required). `DIRECT_URL` is a **migrations-only** direct/session connection (port 5432) used by `drizzle-kit` for DDL, which the transaction pooler handles unreliably. `drizzle.config.ts` reads `DIRECT_URL` and falls back to `DATABASE_URL`. Both are server-only and never bundled to the client.
- The Drizzle client (`app/lib/db/client.ts`) follows this rule and is the reference example.

## Pre-commit Hooks

`lefthook.yml` configures these hooks on `git commit`:

- **lint:** runs `eslint --fix --max-warnings=0` on staged `.ts/.tsx/.js/.jsx` files.
- **format:** runs `prettier --write` on staged `.ts/.tsx/.js/.jsx/.json/.md/.css/.yml/.yaml` files.

Both hooks **stage their fixes** automatically — so if Prettier reformats a file you've staged, the formatted version becomes part of the commit.

If a hook fails (e.g., ESLint can't auto-fix an issue), the commit is blocked. Resolve the error, re-stage, and re-commit.

The `prepare` script installs these hooks on `npm install`. If you ever need to reinstall: `npx lefthook install`.

## Continuous Integration

`.github/workflows/ci.yml` runs on every pull request to `main` or `dev` and on every push to those branches. The CI job runs:

1. `npm run lint`
2. `npm run format:check`
3. `npm run typecheck`
4. `npm test`

Any failure fails the job.

### Branch protection (repo-owner setup)

The CI workflow file alone does **not** block merge. To actually gate merges, the repo owner must enable **branch protection** on `main` (and `dev` if desired) with **"Require status checks to pass before merging"** and select the `Lint · Typecheck · Format · Test` check as required.

Path: GitHub → Repo Settings → Branches → Add rule.

## Where to Read More

- **Conventions (authoritative):** [`_bmad-output/planning-artifacts/architecture/implementation-patterns-consistency-rules.md`](_bmad-output/planning-artifacts/architecture/implementation-patterns-consistency-rules.md)
- **Project structure:** [`_bmad-output/planning-artifacts/architecture/project-structure-boundaries.md`](_bmad-output/planning-artifacts/architecture/project-structure-boundaries.md)
- **Architectural decisions:** [`_bmad-output/planning-artifacts/architecture/core-architectural-decisions.md`](_bmad-output/planning-artifacts/architecture/core-architectural-decisions.md)
- **Product requirements:** [`_bmad-output/planning-artifacts/prd/index.md`](_bmad-output/planning-artifacts/prd/index.md)
- **UX design specification:** [`_bmad-output/planning-artifacts/ux-design-specification/index.md`](_bmad-output/planning-artifacts/ux-design-specification/index.md)
- **Story backlog:** [`_bmad-output/planning-artifacts/epics.md`](_bmad-output/planning-artifacts/epics.md)
- **Active story specs:** [`_bmad-output/implementation-artifacts/`](_bmad-output/implementation-artifacts/)
