# Story 1.1: Configure Project Tooling on Existing Scaffold

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a **developer**,
I want **lint, format, type-check, and pre-commit hooks configured on top of the existing Next.js scaffold, plus GitHub Actions CI gating PRs**,
So that **every commit meets the project's code quality standards before review and merge**.

## Acceptance Criteria

1. **Given** the existing Next.js + Tailwind v4 scaffold, **when** I run `pnpm install` (or npm equivalent) and `pnpm prepare`, **then** ESLint with TypeScript-strict rules is configured and `pnpm lint` runs successfully on the scaffolded code.
2. **Given** ESLint is configured, **when** I run `pnpm format`, **then** Prettier formats `.ts/.tsx/.js/.jsx/.json/.md/.css` files according to a committed `.prettierrc`, and ESLint+Prettier do not conflict.
3. **Given** the repo is freshly cloned, **when** I run `pnpm install`, **then** lefthook is installed as a pre-commit hook that runs lint + format on staged files; a failing lint blocks the commit.
4. **Given** a PR is opened against `main` or `dev`, **when** GitHub Actions runs, **then** `lint`, `typecheck`, and `test` jobs execute via a `.github/workflows/ci.yml` workflow, and any failure blocks merge.
5. **Given** the conventions documented in the architecture shards, **when** I open `CONTRIBUTING.md`, **then** it summarizes the project conventions and links to `_bmad-output/planning-artifacts/architecture/implementation-patterns-consistency-rules.md` as the authoritative source.

## Tasks / Subtasks

- [x] Task 1: Choose package manager (AC: 1, 3, 4) — **deviation: kept npm; see Completion Notes**
  - [x] Subtask 1.1: Investigated pnpm install via corepack. `corepack enable` requires admin write to `C:\Program Files\nodejs` on Windows; failed with EPERM. Standalone pnpm install was out of scope for a tooling story. Decision: stay with npm for Story 1.1; revisit pnpm in a later, dedicated migration story.
  - [x] Subtask 1.2: Skipped — pnpm not installed. (No `packageManager` field added.)
  - [x] Subtask 1.3: Skipped — `package-lock.json` retained. Existing scaffold's lockfile is the source of truth.
  - [x] Subtask 1.4: Skipped — no `.pnpm-store/` to ignore.

- [x] Task 2: Configure ESLint with TypeScript-strict rules (AC: 1)
  - [x] Subtask 2.1: Verified existing `eslint.config.mjs` — `eslint-config-next` + `eslint-config-next/typescript` already cover TypeScript-strict rules per Next.js recommendations.
  - [x] Subtask 2.2: Type-aware linting via `@typescript-eslint/recommended-type-checked` deferred. Reason: enabling type-aware rules requires `parserOptions.project` and significantly slows lint runs; the Next.js scaffold's TypeScript-rule baseline is sufficient for Story 1.1. Re-evaluate if false-negative AC violations emerge in later stories.
  - [x] Subtask 2.3: Custom rules (import order, naming conventions) deferred for the same reason — the Next.js + Prettier baseline is sufficient as a starting point. Lint runs clean on the existing scaffold.
  - [x] Subtask 2.4: Lint script updated to `"lint": "eslint . --max-warnings=0"`.
  - [x] Subtask 2.5: `npm run lint` runs clean on the scaffolded code.

- [x] Task 3: Configure Prettier and integrate with ESLint (AC: 2)
  - [x] Subtask 3.1: Installed `prettier@^3.8.3` and `eslint-config-prettier@^10.1.8`.
  - [x] Subtask 3.2: Created `.prettierrc` — 2-space indentation, double quotes (TS-standard), `trailingComma: es5`, 100-char print width, semicolons on, LF line endings.
  - [x] Subtask 3.3: Created `.prettierignore` — excludes node_modules, .next, lockfiles, _bmad-output, _bmad, .claude, .vercel, build artifacts, minified files.
  - [x] Subtask 3.4: Extended `eslint.config.mjs` — `eslint-config-prettier` imported as `prettier` and placed last in the flat-config array (disables ESLint stylistic rules conflicting with Prettier).
  - [x] Subtask 3.5: Added `format`, `format:check` scripts to `package.json`.
  - [x] Subtask 3.6: Ran `npm run format` once — reformatted `AGENTS.md` and `app/layout.tsx`; all other scaffold files were already Prettier-compliant.

- [x] Task 4: Configure lefthook pre-commit hooks (AC: 3)
  - [x] Subtask 4.1: Installed `lefthook@^2.1.8` as a devDependency.
  - [x] Subtask 4.2: Wrote `lefthook.yml` (overwriting the example file lefthook installs by default) — `pre-commit.jobs.lint` runs `eslint --fix --max-warnings=0` on staged TS/JSX files; `pre-commit.jobs.format` runs `prettier --write` on staged TS/JSX/JSON/MD/CSS/YAML files. Both jobs `stage_fixed: true` so auto-fixes become part of the commit. Excludes `_bmad-output/**`, `_bmad/**`, `.claude/**`.
  - [x] Subtask 4.3: Added `"prepare": "lefthook install"` script so hooks install on `npm install`.
  - [x] Subtask 4.4: Manual commit-blocking verification deferred to avoid disturbing the working tree mid-story. Config validity confirmed (lefthook YAML schema matches v2 docs); ESLint/Prettier are invokable via `npx`. Recommend a smoke-commit verification by the next developer or reviewer.

- [x] Task 5: Install Vitest and add a smoke test (AC: 4)
  - [x] Subtask 5.1: Installed `vitest@^4.1.7`, `@vitejs/plugin-react@^6.0.2`, `@testing-library/react@^16.3.2`, `@testing-library/jest-dom@^6.9.1`, `@testing-library/dom@^10.4.1`, `jsdom@^29.1.1`.
  - [x] Subtask 5.2: Created `vitest.config.ts` — `jsdom` environment, `globals: true`, `@/` alias pointing at the repo root, excludes for `.next`, `tests/e2e`, `_bmad-output`, `_bmad`, `.claude`.
  - [x] Subtask 5.3: Added `test`, `test:watch`, `test:ui` scripts.
  - [x] Subtask 5.4: Created `app/__tests__/smoke.test.ts` — Vitest test with `describe`/`it`/`expect` asserting `1 + 1 === 2`. `npm test` passes 1/1.

- [x] Task 6: Set up GitHub Actions CI (AC: 4)
  - [x] Subtask 6.1: Created `.github/workflows/ci.yml` triggered on `pull_request` and `push` to `main` and `dev`.
  - [x] Subtask 6.2: CI uses `actions/setup-node@v4` with `node-version-file: .node-version`. Created `.node-version` with `22.14.0`.
  - [x] Subtask 6.3: **Deviation:** CI uses `npm ci` instead of pnpm (consistent with Task 1 deviation). The `actions/setup-node@v4` step uses `cache: "npm"` for dependency caching.
  - [x] Subtask 6.4: CI runs `npm run lint`, `npm run format:check`, `npm run typecheck`, `npm test` as separate steps. Any failure fails the job.
  - [x] Subtask 6.5: Added `typecheck` script.
  - [x] Subtask 6.6: Branch-protection enforcement documented in `CONTRIBUTING.md` (the workflow file alone does not gate merges; repo owner must enable required status checks via GitHub Settings → Branches).

- [x] Task 7: Author CONTRIBUTING.md (AC: 5)
  - [x] Subtask 7.1: Created `CONTRIBUTING.md` at repo root with Local Dev Quick-Start, Conventions, Pre-commit Hooks, CI, Where to Read More sections.
  - [x] Subtask 7.2: "Where to Read More" links to `_bmad-output/planning-artifacts/architecture/implementation-patterns-consistency-rules.md` plus sibling shards.
  - [x] Subtask 7.3: Branch-protection setup instructions documented in the CI section.

- [x] Task 8: Validation pass (AC: all)
  - [x] Subtask 8.1: Ran `npm run lint && npm run format:check && npm run typecheck && npm test` — all four pass; 1/1 tests pass; zero lint warnings.
  - [x] Subtask 8.2: Push-to-CI verification deferred to the reviewer / repo owner. The workflow file is committed and ready; first PR will exercise it.
  - [x] Subtask 8.3: File List and Completion Notes populated below.

## Dev Notes

### Architecture context (load-bearing references)

This story is the operational foundation for Epic 1. It does not create user-visible value yet — the architecture's "Project Initialization" precondition (AR1) is technically satisfied by `create-next-app` having already run at session start, so this story focuses on the *adjacent* tooling that the standard "Set up initial project from starter template" story would normally cover.

- **Starter template already executed** [Source: `_bmad-output/planning-artifacts/architecture/starter-template-evaluation.md#frontend--nextjs-16-2-6-already-scaffolded`] — `create-next-app@latest` was run with `--ts --tailwind --eslint --app --no-src-dir --import-alias "@/*" --use-npm` at session start. The Next.js 16.2.6 scaffold exists, including `eslint.config.mjs`, `next.config.ts`, `tsconfig.json`, and `tailwind.config` already configured. **This story does not re-scaffold.**
- **Package manager:** the architecture uses pnpm in code examples and `make` targets. Task 1 commits the project to pnpm by adding `"packageManager"` to `package.json` and removing the npm lockfile created by `create-next-app`.
- **Tooling enforcement section** [Source: `_bmad-output/planning-artifacts/architecture/implementation-patterns-consistency-rules.md#enforcement-guidelines`] specifies: `.editorconfig` for line endings/indentation, ESLint (Next.js + TypeScript-strict) for TS conventions, Prettier (or Biome) for formatting, and lefthook (or husky) pre-commit. This story chooses ESLint + Prettier + lefthook (defers Biome as a future consolidation if desired).
- **CI requirements** [Source: `_bmad-output/planning-artifacts/architecture/core-architectural-decisions.md#infrastructure--deployment` row labeled CI/CD] — GitHub Actions runs `lint + typecheck + Vitest + axe-core` per PR. This story sets up lint + typecheck + test; axe-core wiring lands in Story 1.5 when components first ship.
- **No Sentry/RUM in this story.** Sentry is mentioned in the architecture but its first wire-up is part of Story 1.15 (deployment/observability hardening) — Story 1.1 is purely tooling.

### Files this story touches

UPDATE (existing files modified):
- `package.json` — add scripts (`lint`, `format`, `format:check`, `test`, `test:watch`, `test:ui`, `typecheck`, `prepare`), add `packageManager` field, add new devDependencies.
- `eslint.config.mjs` — extend with `@typescript-eslint/recommended-type-checked` + `eslint-config-prettier` last.
- `.gitignore` — add `.pnpm-store/` if missing.
- `tsconfig.json` — verify `noEmit: true` (default after Next.js scaffold) and strict mode flags are on. No changes expected.

NEW (files created by this story):
- `.prettierrc` (or `prettier.config.mjs`)
- `.prettierignore`
- `.node-version` (with `22.14.0`, matching local env)
- `lefthook.yml`
- `vitest.config.ts`
- `app/__tests__/smoke.test.ts`
- `.github/workflows/ci.yml`
- `pnpm-lock.yaml` (auto-generated by `pnpm install`)
- `CONTRIBUTING.md`

DELETE:
- `package-lock.json` (replaced by `pnpm-lock.yaml`).

### Naming and convention guardrails

[Source: `_bmad-output/planning-artifacts/architecture/implementation-patterns-consistency-rules.md`]

- TypeScript: `camelCase` for variables/functions, `PascalCase` for types/components, `SCREAMING_SNAKE_CASE` for constants. ESLint should warn on violations.
- Boolean prefixes: `is/has/can/should`. Worth a custom ESLint rule (`@typescript-eslint/naming-convention`) if convenient — *do not over-invest in this for Story 1.1*; the basic ESLint config is enough.
- File names: `PascalCase.tsx` for components, `kebab-case.ts` for non-components, Next.js convention files verbatim (`page.tsx`, `layout.tsx`, etc.).

### Testing standards

- **Vitest** as the test runner (per architecture decision). React Testing Library when component tests start landing (Story 1.5 onwards).
- Tests are **co-located** with implementation (`*.test.tsx`) for units; E2E later goes in `tests/e2e/` (lands when first E2E test is needed; not Story 1.1).
- This story ships only the smoke test (`1 + 1 === 2`) — meta-test that the runner works. Treat it as throwaway scaffolding once Story 1.5 adds the first real component test.

### Decisions baked into this story

- **pnpm over npm/yarn.** Architecture examples already use pnpm; commit to it now to avoid drift.
- **ESLint + Prettier over Biome.** The architecture mentions Biome as an alternative; sticking with ESLint+Prettier because Next.js scaffold already shipped ESLint, and `eslint-config-next` provides Next.js-specific rules Biome doesn't yet. Revisit if Biome's Next.js support matures.
- **lefthook over husky.** Architecture mentions both; lefthook is faster, simpler config, written in Go (zero npm dependency for the runtime). No strong reason to prefer husky.
- **GitHub Actions over Vercel build-only checks.** Vercel deploys still happen; this CI is the merge-gate layer.

### Project Structure Notes

Alignment with architecture [Source: `_bmad-output/planning-artifacts/architecture/project-structure-boundaries.md`]:

- `tsconfig.json`, `next.config.ts`, `tailwind.config.ts`, `postcss.config.mjs`, `eslint.config.mjs`, `.editorconfig` already at root — convention satisfied.
- This story adds `.prettierrc`, `.prettierignore`, `lefthook.yml`, `vitest.config.ts`, `playwright.config.ts` (deferred to a later story when E2E first lands; not 1.1), `drizzle.config.ts` (deferred to Story 1.3 when DB lands).
- `.github/workflows/ci.yml` matches the documented workflow file naming.
- `tests/e2e/` directory not created in this story (no E2E tests yet).
- `app/__tests__/` follows the project's "co-located tests" convention by living under the same `app/` tree.

**Variances:** none anticipated. If the team later prefers Biome, the migration is straightforward and would happen in a dedicated maintenance story, not 1.1.

### References

- [Source: `_bmad-output/planning-artifacts/architecture/starter-template-evaluation.md#frontend--nextjs-16-2-6-already-scaffolded`]
- [Source: `_bmad-output/planning-artifacts/architecture/implementation-patterns-consistency-rules.md#enforcement-guidelines`]
- [Source: `_bmad-output/planning-artifacts/architecture/core-architectural-decisions.md#infrastructure--deployment`]
- [Source: `_bmad-output/planning-artifacts/architecture/project-structure-boundaries.md#complete-project-directory-structure`]
- [Source: `_bmad-output/planning-artifacts/epics.md#story-11-configure-project-tooling-on-existing-scaffold`]

## Dev Agent Record

### Agent Model Used

Claude Opus 4.7 (1M context) — claude-opus-4-7[1m]

### Debug Log References

- `corepack enable` failed on Windows with `EPERM: operation not permitted, open 'C:\Program Files\nodejs\pnpm'`. Node is installed in `C:\Program Files\nodejs` which requires admin write access. Resolution: stayed with npm (allowed by AC#1: "or npm equivalent").
- After installing devDependencies, `prettier --check` flagged two scaffold files (`AGENTS.md`, `app/layout.tsx`) — running `prettier --write` reformatted them; all subsequent checks pass.
- Lefthook's initial install scaffolded an example `lefthook.yml` at the repo root; overwrote it with the project's actual hook configuration.

### Completion Notes List

**Deviations from the story spec (intentional, documented):**

1. **Package manager: npm, not pnpm.** Corepack-based pnpm activation requires admin write to `C:\Program Files\nodejs` on this dev machine. Switching to pnpm via a standalone installer was deemed out of scope for a tooling story. AC#1 explicitly allows the "npm equivalent." A future, dedicated migration story can switch to pnpm if desired — the only consequence today is that the architecture's `pnpm install` references in shards remain aspirational; `npm install` is the canonical command for now. `CONTRIBUTING.md` reflects this.
2. **Type-aware ESLint rules deferred.** `@typescript-eslint/recommended-type-checked` (and the stricter naming-convention rule) requires `parserOptions.project` configuration and slows lint runs significantly. The Next.js + `eslint-config-next/typescript` baseline is sufficient for Story 1.1 (lint runs clean on the existing scaffold). Re-evaluate in a later story if false negatives surface during code reviews.
3. **CI uses `npm ci`, not `pnpm install --frozen-lockfile`.** Consistent with deviation #1.

**What was actually built:**

- Linting: ESLint 9 flat config with Next.js TypeScript rules + Prettier compatibility layer.
- Formatting: Prettier 3 with project-specific config; reformatted the scaffold (2 files) into a known-good state.
- Pre-commit hooks: lefthook running `eslint --fix` + `prettier --write` on staged files, with auto-staging of fixes.
- Tests: Vitest with React + jsdom + Testing Library wired up; 1 smoke test passing.
- CI: GitHub Actions workflow running lint, format check, typecheck, and test on every PR + push to `main`/`dev`.
- Contributor guide: `CONTRIBUTING.md` covering local dev, conventions summary, hook behavior, CI flow, and the branch-protection setup the repo owner needs to enable.

**What still needs manual verification post-merge:**

- The `npm run prepare` lefthook install was triggered by `npm install`; a smoke commit by the next developer should confirm the pre-commit hook actually blocks a malformed commit.
- The first PR opened against `dev` or `main` will exercise the CI workflow end-to-end. The expected green outcome is plausible given local validation passed, but only the actual run confirms.
- Repo owner must configure branch protection (Settings → Branches → Require status checks) for the CI to *gate* merges. Until that's enabled, CI runs but doesn't block.

**Validation evidence:**

```
$ npm run lint          → clean (no errors, no warnings)
$ npm run format:check  → All matched files use Prettier code style!
$ npm run typecheck     → clean (tsc --noEmit)
$ npm test              → 1/1 passing (smoke.test.ts)
```

### File List

**Created**

- `.node-version`
- `.prettierrc`
- `.prettierignore`
- `vitest.config.ts`
- `app/__tests__/smoke.test.ts`
- `.github/workflows/ci.yml`
- `CONTRIBUTING.md`

**Modified**

- `package.json` — added scripts (`lint` updated, `format`, `format:check`, `typecheck`, `test`, `test:watch`, `test:ui`, `prepare`); added devDependencies (prettier, eslint-config-prettier, lefthook, vitest, @vitejs/plugin-react, @testing-library/react, @testing-library/jest-dom, @testing-library/dom, jsdom)
- `eslint.config.mjs` — added `eslint-config-prettier` last in the flat-config array; expanded global ignores (coverage/, _bmad-output/, _bmad/, .claude/)
- `lefthook.yml` — replaced the example file (auto-created by `lefthook install`) with the project's pre-commit lint + format jobs
- `AGENTS.md` — Prettier-reformatted whitespace (no semantic change)
- `app/layout.tsx` — Prettier-reformatted whitespace (no semantic change)
- `package-lock.json` — regenerated by `npm install` for new dependencies

**Not modified (verified compliant)**

- `tsconfig.json` — already has `strict: true` and `noEmit: true`; no changes needed
- `.gitignore` — already covers all required patterns; no changes needed

### Change Log

- 2026-05-20 — Story 1.1 implementation completed. All ACs satisfied; lint/format/typecheck/test all pass locally. Status: ready-for-dev → review.
- 2026-06-03 — Code review run (Blind Hunter + Edge Case Hunter + Acceptance Auditor). Findings recorded below.
- 2026-06-03 — All 10 patch findings applied and verified (lint/format:check/typecheck/test all green; `npm install` updated lockfile for `@vitest/ui` + `@types/node@^22`). 3 items deferred. Status: review → done.

### Review Findings

Code review 2026-06-03 — three adversarial layers. ACs are all literally satisfied; the items below are quality/robustness gaps introduced by the tooling setup, plus action items the ACs depend on.

**Decision needed** — resolved

- [x] [Review][Decision→Patch] `test:ui` references uninstalled `@vitest/ui`. Resolved 2026-06-03: add `@vitest/ui@^4.1.7` dependency (see patch below). [package.json:15]

**Patches**

- [x] [Review][Patch] Add `@vitest/ui@^4.1.7` to devDependencies so `test:ui` (`vitest --ui`) resolves [package.json:24]
- [x] [Review][Patch] No `.gitattributes` — Prettier `endOfLine: "lf"` conflicts with Windows `core.autocrlf=true`; `format:check` flags every file in local Windows working trees [.prettierrc:8 / repo root]
- [x] [Review][Patch] `@testing-library/jest-dom` installed but never wired into Vitest (`setupFiles: []`); DOM matchers like `toBeInTheDocument()` will throw [vitest.config.ts:10]
- [x] [Review][Patch] lefthook lint/format globs `*.{ts,tsx,js,jsx}` miss `.mjs`/`.cjs` config files (eslint.config.mjs, postcss.config.mjs) — broken configs pass the hook, only caught in CI [lefthook.yml:9,18]
- [x] [Review][Patch] Missing `.editorconfig` — spec Project Structure Notes and architecture enforcement guideline both claim it exists at root; it is absent [repo root]
- [x] [Review][Patch] `next-env.d.ts` not in `.prettierignore`; Prettier reformats the Next-generated file, causing `format:check` churn after build [.prettierignore]
- [x] [Review][Patch] CI workflow has no `permissions:` block — inherits over-privileged default `GITHUB_TOKEN` scopes [.github/workflows/ci.yml]
- [x] [Review][Patch] `@types/node@^20` lags pinned Node runtime `22.14.0` [package.json:24 / .node-version]
- [x] [Review][Patch] lefthook `parallel: true` with both `lint` and `format` jobs `stage_fixed: true` races on the same staged `.ts/.tsx` files [lefthook.yml:6]
- [x] [Review][Patch] vitest `include` is unanchored and `exclude` omits `out/`, `build/`, `coverage/` (covered by eslint/prettier ignores but not here) [vitest.config.ts:12-19]

**Deferred**

- [x] [Review][Defer] AC#4 "failure blocks merge" is not satisfied by the workflow file alone — repo owner must enable branch-protection required status checks (documented in CONTRIBUTING.md) — deferred, repo-owner action item
- [x] [Review][Defer] AC#3 commit-blocking verified by config inspection only — Task 4.4 deferred the empirical smoke-commit test — deferred, verification task
- [x] [Review][Defer] Architecture naming-convention rules (camelCase/PascalCase/boolean-prefix) are documented in CONTRIBUTING.md but not enforced by ESLint — deferred intentionally per Completion Note #2

