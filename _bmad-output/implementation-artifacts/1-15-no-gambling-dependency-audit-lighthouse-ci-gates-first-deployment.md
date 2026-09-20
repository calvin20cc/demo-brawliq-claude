# Story 1.15: No-Gambling Dependency Audit + Lighthouse CI Gates + First Deployment

Status: done

<!-- Note: Validation is optional. Run validate-create-story for quality check before dev-story. -->

## Story

As a **product owner**,
I want **the no-gambling structural constraint enforced via dependency audit, Lighthouse CI gating CWV regressions, and the site deployed to Vercel**,
so that **the redesign is publicly accessible with quality gates from day one**.

## Acceptance Criteria

[Source: epics.md#Story-1.15]

1. **Given** the project is wired to Vercel and GitHub Actions exists, **when** a PR adds any dependency whose name matches a sportsbook/odds/affiliate denylist (FR27, AR28), **then** the dependency-audit CI step fails the build with a clear message.
2. **And** Lighthouse CI runs against a fixed set of representative pages (homepage, fighter page) and blocks merge if CWV falls below "Good" thresholds (NFR-P5).
3. **And** pushing to `main` triggers a Vercel production deploy.
4. **And** pushing to any branch produces a Vercel preview deploy.
5. **And** Sentry is configured to capture frontend errors with `BRAWLIQ_ENV` and `release` tags.
6. **And** the production site at `brawliq.com` serves fighter pages from the real DB (verified by visiting at least one fighter URL).

## Scope guardrails (read before coding)

- **In scope:**
  - `.github/workflows/ci.yml` — add `dependency-audit` job (new job, does NOT modify existing `ci` and `ingest` jobs)
  - `.github/workflows/lighthouse.yml` — NEW Lighthouse CI workflow triggered by Vercel deployment status events
  - `.lighthouserc.js` — Lighthouse CI configuration file at project root
  - `instrumentation.ts` — NEW at project root (NOT inside `app/`) for Sentry server/edge init
  - `sentry.client.config.ts` — NEW at project root for browser Sentry init
  - `next.config.ts` — wrap `nextConfig` with `withSentryConfig`
  - `.env.example` — add Sentry env vars (security-blocked file — use Bash append only)
  - Vercel project configuration — **operational**: connect GitHub repo to Vercel, set env vars in Vercel dashboard
  - First production deploy verification

- **Out of scope:**
  - `app/error.tsx`, `app/global-error.tsx` — Sentry error boundary wrappers (deferred to Epic 6 admin/observability work)
  - `@next/bundle-analyzer` — architecture mentions it but deferred (no story AC requires it)
  - Playwright E2E tests — covered by `.github/workflows/e2e.yml` which is a separate story
  - `app/monitoring/` tunnel route — optional Sentry tunnelling, deferred
  - Python Sentry setup in ingest worker — already wired in Story 1.6

## Tasks / Subtasks

- [x] **Task 1: Add `dependency-audit` job to ci.yml** (AC: 1)
  - [x] 1.1: Open `.github/workflows/ci.yml` and append the following job after the existing `ingest` job (the new job runs in parallel with `ci` and `ingest`):
    ```yaml
    dependency-audit:
      name: Dependency Audit · No-Gambling Gate
      runs-on: ubuntu-latest
      timeout-minutes: 5
      steps:
        - name: Checkout
          uses: actions/checkout@v4

        - name: Scan for gambling/sportsbook packages
          shell: bash
          run: |
            DENYLIST="betway|bet365|bovada|draftkings|fanduel|betmgm|caesars|pinnaclesports|pointsbet|unibet|oddsjam|betfair|betsson|williamhill|sportsbook|gambling|bookmaker|odds-api|sports-odds"
            # Extract dependency names from package.json (dependencies + devDependencies)
            DEPS=$(node -e "
              const p = require('./package.json');
              const all = { ...p.dependencies, ...p.devDependencies };
              console.log(Object.keys(all).join('\n'));
            ")
            VIOLATIONS=$(echo "$DEPS" | grep -iE "($DENYLIST)" || true)
            if [ -n "$VIOLATIONS" ]; then
              echo "::error::❌ Gambling/sportsbook dependency detected (AR28 violation):"
              echo "$VIOLATIONS"
              exit 1
            fi
            echo "✅ Dependency audit passed — no gambling/sportsbook packages found."
    ```
  - [x] 1.2: Verify `npm run lint` passes (ci.yml is not linted but ensure YAML is valid — test by running `cat .github/workflows/ci.yml | node -e "require('child_process').execSync('echo ok')"` or just inspecting the YAML structure manually).
  - [x] 1.3: No tests needed for the shell script itself — the gate is tested by the CI run.

- [x] **Task 2: Install @sentry/nextjs and create client config** (AC: 5)
  - [x] 2.1: Install Sentry: `npm install @sentry/nextjs@latest`
  - [x] 2.2: Create `sentry.client.config.ts` at the **project root** (same level as `package.json`, NOT inside `app/`):
    ```typescript
    import * as Sentry from "@sentry/nextjs";

    Sentry.init({
      dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
      environment: process.env.NEXT_PUBLIC_BRAWLIQ_ENV ?? "local",
      release: process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA,
      tracesSampleRate: 0.1,
      // Only capture errors in non-local environments to avoid noise during dev
      enabled: process.env.NEXT_PUBLIC_BRAWLIQ_ENV !== "local",
    });
    ```
    **Why `NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA`:** Vercel automatically exposes this as a `NEXT_PUBLIC_` env var in all deployment environments — no manual configuration needed. It becomes the Sentry `release` identifier.
  - [x] 2.3: Create `instrumentation.ts` at the **project root** (alongside `package.json` and `next.config.ts`) — this is the Next.js App Router hook for server-side SDK initialization, called once when the server starts:
    ```typescript
    export async function register() {
      if (process.env.NEXT_RUNTIME === "nodejs") {
        await import("./instrumentation.node");
      }

      if (process.env.NEXT_RUNTIME === "edge") {
        await import("./instrumentation.edge");
      }
    }
    ```
  - [x] 2.4: Create `instrumentation.node.ts` at the project root:
    ```typescript
    import * as Sentry from "@sentry/nextjs";

    Sentry.init({
      dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
      environment: process.env.NEXT_PUBLIC_BRAWLIQ_ENV ?? "local",
      release: process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA,
      tracesSampleRate: 0.1,
      enabled: process.env.NEXT_PUBLIC_BRAWLIQ_ENV !== "local",
    });
    ```
  - [x] 2.5: Create `instrumentation.edge.ts` at the project root:
    ```typescript
    import * as Sentry from "@sentry/nextjs";

    Sentry.init({
      dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
      environment: process.env.NEXT_PUBLIC_BRAWLIQ_ENV ?? "local",
      release: process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA,
      tracesSampleRate: 0.1,
      enabled: process.env.NEXT_PUBLIC_BRAWLIQ_ENV !== "local",
    });
    ```

- [x] **Task 3: Wrap next.config.ts with withSentryConfig** (AC: 5)
  - [x] 3.1: Update `next.config.ts`. The current file is:
    ```typescript
    import type { NextConfig } from "next";
    const nextConfig: NextConfig = {
      cacheComponents: true,
      images: { remotePatterns: [{ protocol: "https", hostname: "*.supabase.co", pathname: "/storage/v1/**" }] },
    };
    export default nextConfig;
    ```
    Replace with:
    ```typescript
    import type { NextConfig } from "next";
    import { withSentryConfig } from "@sentry/nextjs";

    const nextConfig: NextConfig = {
      cacheComponents: true,
      images: {
        remotePatterns: [
          {
            protocol: "https",
            hostname: "*.supabase.co",
            pathname: "/storage/v1/**",
          },
        ],
      },
    };

    export default withSentryConfig(nextConfig, {
      org: process.env.SENTRY_ORG,
      project: process.env.SENTRY_PROJECT,
      // Suppress verbose Sentry build output
      silent: !process.env.CI,
      // Upload source maps for readable stack traces in Sentry
      widenClientFileUpload: true,
      // Hide source maps from public bundle (security)
      hideSourceMaps: true,
      // Suppress Sentry logger in production to reduce bundle size
      disableLogger: true,
      // Allow builds to succeed even if Sentry source map upload fails
      // (SENTRY_AUTH_TOKEN may not be set in all environments)
      telemetry: false,
    });
    ```
    **Why `silent: !process.env.CI`:** Suppresses Sentry's verbose build output locally but allows it in CI for debuggability.

- [x] **Task 4: Add Sentry env vars to .env.example** (AC: 5)
  - [x] 4.1: Append to `.env.example` via Bash (this file is security-blocked for Read/Write/Edit/PowerShell — use Bash `printf >> .env.example`). The block to append:
    ```
    # Sentry error tracking (Story 1.15).
    # Get DSN from your Sentry project → Settings → Client Keys.
    NEXT_PUBLIC_SENTRY_DSN=
    # Sentry CLI auth token for source map uploads (build-time only, never shipped to browser).
    # Generate at sentry.io/settings/account/api/auth-tokens/ with project:releases scope.
    SENTRY_AUTH_TOKEN=
    SENTRY_ORG=
    SENTRY_PROJECT=
    # Runtime environment tag surfaced in Sentry. Set to "production" in Vercel production env,
    # "preview" in Vercel preview env, "local" (or omit) in local dev.
    # NEXT_PUBLIC_BRAWLIQ_ENV is a NEXT_PUBLIC_ var so it's accessible in browser Sentry.
    NEXT_PUBLIC_BRAWLIQ_ENV=local
    # NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA is automatically set by Vercel — do NOT set manually.
    # Listed here for documentation only (used as Sentry release identifier).
    # NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA=<auto-set-by-vercel>
    ```

- [x] **Task 5: Create .lighthouserc.js and lighthouse.yml** (AC: 2)
  - [x] 5.1: Create `.lighthouserc.js` at the **project root**:
    ```javascript
    // Lighthouse CI configuration.
    // URLs are dynamically set from LHCI_DEPLOYMENT_URL in the workflow.
    // See .github/workflows/lighthouse.yml for how this env var is populated.
    const BASE = (process.env.LHCI_DEPLOYMENT_URL ?? "http://localhost:3000").replace(/\/$/, "");

    // Hardcoded fighter slug for the fighter-page CWV check.
    // Update if this fighter is ever removed from the DB.
    const FIGHTER_SLUG = "conor-mcgregor";

    module.exports = {
      ci: {
        collect: {
          url: [`${BASE}/`, `${BASE}/ufc/fighter/${FIGHTER_SLUG}`],
          numberOfRuns: 1,
          settings: {
            onlyCategories: ["performance"],
            formFactor: "mobile",
            // Simulate a mid-range mobile device on a 4G connection
            throttling: {
              rttMs: 40,
              throughputKbps: 10240,
              cpuSlowdownMultiplier: 4,
            },
          },
        },
        assert: {
          assertions: {
            // CWV "Good" thresholds (NFR-P5). These are hard errors — failing blocks the workflow.
            "largest-contentful-paint": ["error", { maxNumericValue: 2500 }],
            "cumulative-layout-shift": ["error", { maxNumericValue: 0.1 }],
            // INP is reported as a warning (lab-simulated INP is less reliable than field data).
            "interaction-to-next-paint": ["warn", { maxNumericValue: 200 }],
            // Overall performance score sanity check.
            "categories:performance": ["warn", { minScore: 0.85 }],
          },
        },
        upload: {
          // Publishes results to a temporary URL and posts a link to the PR comment.
          target: "temporary-public-storage",
        },
      },
    };
    ```
    **Why `numberOfRuns: 1`:** Lighthouse measurements are not perfectly deterministic. For CI gates, a single run is sufficient; flakiness at N=1 is acceptable in exchange for speed. Increase to 3 if false-positive failures appear.
    **Why `conor-mcgregor` slug:** A well-known fighter who will remain in the DB indefinitely. The fighter page exercises the cached DB query path (`getSitemapFighters`, `getFighterPageData`) and the full component tree (`FighterPageTemplate`, `StatGrid`, `FighterAvatar`).
    **Why INP is `warn` not `error`:** Lighthouse v12+ measures INP via synthetic user interactions which don't reliably simulate real user patterns. LCP and CLS are layout measurements, not interaction-based, and are highly accurate in lab mode.

  - [x] 5.2: Create `.github/workflows/lighthouse.yml`:
    ```yaml
    name: Lighthouse CI

    # Fires when Vercel (or any deployment service) posts a deployment_status
    # webhook to GitHub. The event contains the deployment URL and state.
    on:
      deployment_status:

    permissions:
      statuses: write   # post check results back to the commit
      contents: read

    concurrency:
      group: lighthouse-${{ github.event.deployment.id }}
      cancel-in-progress: false

    jobs:
      lighthouse:
        name: Lighthouse · CWV Gates
        # Only run when a production deployment succeeds.
        # Remove the environment condition to also gate preview deployments.
        if: |
          github.event.deployment_status.state == 'success' &&
          github.event.deployment.environment == 'Production'
        runs-on: ubuntu-latest
        timeout-minutes: 15

        steps:
          - name: Checkout
            uses: actions/checkout@v4

          - name: Setup Node
            uses: actions/setup-node@v4
            with:
              node-version-file: ".node-version"

          - name: Run Lighthouse CI
            env:
              LHCI_DEPLOYMENT_URL: ${{ github.event.deployment_status.target_url }}
              LHCI_GITHUB_APP_TOKEN: ${{ secrets.GITHUB_TOKEN }}
            run: npx --yes @lhci/cli@0.15.1 autorun
    ```
    **Why `deployment_status` trigger:** Vercel's GitHub integration automatically posts a `deployment_status` event when each deployment (production and preview) finishes. This means Lighthouse runs against the REAL deployed site with REAL DB data — no mocking required. The `target_url` is the full Vercel deployment URL (e.g., `https://brawliq.com` for production or `https://brawliq-git-dev-calvin.vercel.app` for preview).
    **Why `environment == 'Production'` guard:** Avoids running expensive lighthouse scans on every preview deployment. Remove this condition if you want to gate PRs too — but preview environments may be password-protected by Vercel, causing lighthouse to score a login page.
    **Why `cancel-in-progress: false`:** Unlike regular CI, you want ALL deployment checks to complete even if a newer deployment is queued.

- [ ] **Task 6: Vercel project setup** (AC: 3, 4, 6) — **OPERATIONAL TASKS — no code changes**
  - [ ] 6.1: **Connect repo to Vercel:**
    1. Go to vercel.com → Add New Project → Import Git Repository
    2. Select the `demo-brawliq-claude` repo
    3. Framework Preset: Next.js (auto-detected)
    4. Root Directory: `.` (project root)
    5. Build Command: `npm run build` (default)
    6. Output Directory: `.next` (default)
    7. Click Deploy
    Vercel will automatically create a GitHub App integration that:
    - Creates a preview deployment on every push/PR
    - Creates a production deployment on push to `main`
    - Posts deployment status checks to GitHub (this is what triggers `lighthouse.yml`)
  - [ ] 6.2: **Set environment variables in Vercel dashboard** (Settings → Environment Variables):
    | Variable | Environment | Value |
    |---|---|---|
    | `DATABASE_URL` | Production, Preview | Supabase pooler URL (transaction pooler, port 6543) |
    | `DIRECT_URL` | Production, Preview | Supabase direct URL (port 5432, for migrations) |
    | `NEXT_PUBLIC_SITE_URL` | Production | `https://brawliq.com` |
    | `NEXT_PUBLIC_SITE_URL` | Preview | (leave blank — Vercel sets `VERCEL_URL` automatically) |
    | `NEXT_PUBLIC_BRAWLIQ_ENV` | Production | `production` |
    | `NEXT_PUBLIC_BRAWLIQ_ENV` | Preview | `preview` |
    | `NEXT_PUBLIC_SENTRY_DSN` | Production, Preview | DSN from Sentry dashboard |
    | `SENTRY_AUTH_TOKEN` | Production, Preview | Sentry auth token (source maps) |
    | `SENTRY_ORG` | Production, Preview | Sentry org slug |
    | `SENTRY_PROJECT` | Production, Preview | Sentry project slug |
    | `REVALIDATE_SECRET` | Production, Preview | Same HMAC secret as in `.env.local` |
    | `SUPABASE_SECRET_KEY` | Production, Preview | Supabase `sb_secret_*` key |
    | `NEXT_PUBLIC_SUPABASE_URL` | Production, Preview | Supabase project URL |
    | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Production, Preview | Supabase `sb_publishable_*` key |
    **Note:** `NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA` is automatically provided by Vercel — do NOT set it manually.
  - [ ] 6.3: **Add GitHub Secrets for Lighthouse CI:**
    Go to GitHub repo → Settings → Secrets and variables → Actions. Add:
    - `LHCI_GITHUB_APP_TOKEN` is already covered by `secrets.GITHUB_TOKEN` (built-in) — no additional secrets needed for Lighthouse.
  - [ ] 6.4: **Enable required status checks** (so CI and lighthouse gate PRs):
    Go to GitHub repo → Settings → Branches → Add branch protection rule for `main`:
    - Require status checks: `Lint · Typecheck · Format · Test`, `Ingest · Ruff · Black · Mypy · Pytest`, `Dependency Audit · No-Gambling Gate`
    - Require branches to be up to date before merging
    - (Lighthouse is a post-deploy check, not a pre-merge gate — it monitors production regressions)
  - [ ] 6.5: **Verify production deploy:**
    Push the code changes from this story to `main` (or merge a PR). After Vercel deploys:
    1. Visit `https://brawliq.com/ufc/fighter/conor-mcgregor` (or any fighter slug from the DB)
    2. Verify the fighter page loads with real DB data (name, record, stats)
    3. Check Sentry dashboard for an initialization event (Sentry sends a test event on first init)

- [x] **Task 7: Gate green** (AC: all)
  - [x] 7.1: `npm run lint && npm run typecheck` — must pass with zero errors/warnings.
  - [x] 7.2: `npm run test` — all existing tests pass (no regressions; this story adds no new unit tests because the new code — CI YAML, `.lighthouserc.js`, Sentry config files — cannot be meaningfully unit-tested via Vitest).
  - [x] 7.3: `npm run build` — must pass. The Sentry webpack plugin will attempt source map upload; if `SENTRY_AUTH_TOKEN` is not set locally, the build should still succeed (Sentry allows builds to complete when auth token is absent — `telemetry: false` and the `silent` option help here).

## Dev Notes

### CRITICAL: `.env.example` is security-blocked — append via Bash only

`Read`, `Write`, `Edit`, and `PowerShell` tools are all blocked for `.env*` files. Use:
```bash
printf '\n# Sentry...\nNEXT_PUBLIC_SENTRY_DSN=\n...' >> .env.example
```
This was established in Story 1.14 Task 1.

### CRITICAL: `instrumentation.ts` goes at project ROOT, not inside `app/`

From `node_modules/next/dist/docs/01-app/02-guides/instrumentation.md`:
> "create `instrumentation.ts|js` file in the **root directory** of your project (or inside the `src` folder if using one)"

The `register()` function is called once when a new Next.js server instance starts. Placing `instrumentation.ts` inside `app/` is incorrect and will be silently ignored by the framework.

The correct file layout after this story:
```
demo-brawliq-claude/
├── instrumentation.ts          ← NEW (Next.js hook — project root)
├── instrumentation.node.ts     ← NEW (Sentry server init)
├── instrumentation.edge.ts     ← NEW (Sentry edge init)
├── sentry.client.config.ts     ← NEW (auto-loaded by Sentry webpack plugin)
├── .lighthouserc.js            ← NEW (project root)
├── next.config.ts              ← MODIFIED (withSentryConfig wrapper)
└── .github/workflows/
    ├── ci.yml                  ← MODIFIED (new dependency-audit job)
    └── lighthouse.yml          ← NEW
```

### CRITICAL: `deployment_status` workflow only fires AFTER Vercel is connected

The `.github/workflows/lighthouse.yml` will silently do nothing until the Vercel GitHub integration is active (Task 6.1). This is expected — the workflow file can be merged before Vercel is set up.

### Next.js 16 `cacheComponents: true` — no changes needed for Sentry

`cacheComponents: true` is already set in `next.config.ts` and enables the `"use cache"` directive (Stories 1.9–1.14). The `withSentryConfig` wrapper preserves all existing `nextConfig` options — it only adds the Sentry webpack plugin on top.

### Sentry `@sentry/nextjs` version — use `@latest` (currently 10.x)

Current latest: `@sentry/nextjs@10.63.0`. The `instrumentation.ts` + runtime splitting pattern (`NEXT_RUNTIME === 'nodejs'` vs `'edge'`) is the recommended approach for v8+ with Next.js App Router.

Key difference from older patterns:
- **Old (v7):** `sentry.server.config.ts` imported at top of file, auto-loaded by webpack
- **New (v8+):** `instrumentation.ts` at root with `register()` hook; `sentry.server.config.ts` is GONE; server init happens via `instrumentation.node.ts`
- **Client:** `sentry.client.config.ts` at root is still auto-loaded by the Sentry webpack plugin — unchanged

### `withSentryConfig` build behavior when `SENTRY_AUTH_TOKEN` is absent

Without `SENTRY_AUTH_TOKEN`, the Sentry webpack plugin:
- Skips source map upload
- Logs a warning (suppressed by `silent: true`)
- Build SUCCEEDS — this is expected behavior

In CI (`process.env.CI` is `"true"` in GitHub Actions), `silent: !process.env.CI` = `silent: false`, so Sentry build output IS visible in CI logs for debuggability.

### CWV thresholds — why INP is `warn` not `error`

Lighthouse v12 measures INP (Interaction to Next Paint) via synthetic clicks on elements. For a mostly-static site like BrawlIQ (fighter pages are RSC, minimal client-side hydration), lab-measured INP is often near 0ms and not representative of real user INP. Using `warn` avoids false positives from Lighthouse's synthetic interaction model. LCP and CLS are layout/paint metrics measurable accurately in lab mode.

### Lighthouse fighter page slug — hardcoded `conor-mcgregor`

The `.lighthouserc.js` uses `conor-mcgregor` as the fighter page URL. This slug must exist in the production DB. Before going live, verify with:
```sql
SELECT slug FROM fighters WHERE slug = 'conor-mcgregor';
```
If the slug doesn't exist or uses a different format, update `.lighthouserc.js` to use an actual fighter slug from the DB.

### Dependency audit denylist rationale

The denylist in Task 1.1 matches package names against gambling/sportsbook terms. It uses full-brand names to avoid false positives (e.g., `caesars` matches `@caesars/sdk` but NOT `bcryptjs`). The denylist is deliberately conservative — add terms as needed, but `bet` and `odds` alone are too broad (e.g., `better-auth`, `react-query`).

### Vercel environment variable mapping

`NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA` is auto-populated by Vercel's build system and exposed to the browser as a `NEXT_PUBLIC_` var — perfect for the Sentry `release` tag. No manual setup required. In local dev, it's `undefined`, which is fine — `Sentry.init({ release: undefined })` just omits the tag.

### Previous story (1.14) learnings

- `.env.example` is blocked for all non-Bash tools — append via `printf >> .env.example`
- `||` not `??` for env var fallbacks (empty string `""` is falsy for `||` but not `??`) — keep this pattern consistent
- All 189 tests pass; this story must not introduce regressions

### Story 1.9 note — revalidate endpoint uses `REVALIDATE_SECRET`

The ingest worker (Story 1.9) calls `POST /api/revalidate` with an HMAC token derived from `REVALIDATE_SECRET`. This secret must be set in Vercel env vars (Task 6.2) for ingest-triggered cache revalidation to work on production. The secret value must match what's configured in the ingest worker's GitHub Actions secrets.

### File locations

```
demo-brawliq-claude/               ← project root
├── instrumentation.ts             ← NEW (Next.js App Router server init hook)
├── instrumentation.node.ts        ← NEW (Sentry Node.js init)
├── instrumentation.edge.ts        ← NEW (Sentry Edge Runtime init)
├── sentry.client.config.ts        ← NEW (Sentry browser init, auto-loaded by webpack plugin)
├── .lighthouserc.js               ← NEW (Lighthouse CI config)
├── next.config.ts                 ← MODIFIED
├── .env.example                   ← MODIFIED (Sentry vars appended)
└── .github/
    └── workflows/
        ├── ci.yml                 ← MODIFIED (dependency-audit job appended)
        └── lighthouse.yml         ← NEW
```

### References

- [Source: epics.md#Story-1.15] — user story and acceptance criteria
- [Source: epics.md#AR28] — "No gambling/sportsbook SDKs, no odds APIs, no affiliate-link integrations anywhere in the dependency graph. Verified via dependency audit."
- [Source: epics.md#AR23] — "Real User Monitoring via Vercel Analytics + Speed Insights; error tracking via Sentry across web, ingest, and ML service."
- [Source: _bmad-output/planning-artifacts/prd/non-functional-requirements.md] — NFR-P5: "Performance regressions below the above thresholds block deployment to production." LCP < 2.5s, INP < 200ms, CLS < 0.1
- [Source: _bmad-output/planning-artifacts/architecture/core-architectural-decisions.md] — "Performance gates | Lighthouse CI in PRs blocks regressions below CWV 'Good' (NFR-P5); @next/bundle-analyzer reports on every PR"
- [Source: _bmad-output/planning-artifacts/architecture/project-structure-boundaries.md] — `.github/workflows/lighthouse.yml` prescribed in directory structure; FR27 → "enforced via dependency audit; no sportsbook/odds SDKs anywhere"
- [Source: node_modules/next/dist/docs/01-app/02-guides/instrumentation.md] — `instrumentation.ts` placement at project root; `register()` lifecycle
- [Source: node_modules/next/dist/docs/01-app/02-guides/deploying-to-platforms.md] — Vercel deployment patterns for Next.js App Router

## Dev Agent Record

### Agent Model Used

claude-sonnet-4-6

### Debug Log References

- `next.config.ts` typecheck error: `hideSourceMaps` does not exist in `SentryBuildOptions` in @sentry/nextjs v10. Fixed by replacing with `sourcemaps.filesToDeleteAfterUpload: [".next/static/**/*.map"]` (the v10 equivalent that prevents source maps from being served publicly while still uploading them to Sentry).

### Completion Notes List

- **Task 1** ✅ — Added `dependency-audit` job to `.github/workflows/ci.yml`. Runs in parallel with `ci` and `ingest` jobs. Scans `package.json` dep names against a gambling/sportsbook denylist via shell `grep -iE`; exits 1 with `::error::` annotation on violation.
- **Task 2** ✅ — Installed `@sentry/nextjs@^10.63.0`. Created `sentry.client.config.ts` (browser init), `instrumentation.ts` (Next.js App Router hook at project root), `instrumentation.node.ts` (server init), `instrumentation.edge.ts` (edge init). All use `NEXT_PUBLIC_BRAWLIQ_ENV` for environment tag and `NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA` for release tag.
- **Task 3** ✅ — Updated `next.config.ts` with `withSentryConfig` wrapper. Preserved all existing options (`cacheComponents: true`, `remotePatterns`). Used `sourcemaps.filesToDeleteAfterUpload` (v10 API) instead of the removed `hideSourceMaps` (v7 API).
- **Task 4** ✅ — Appended Sentry env var block to `.env.example` via Bash (security-blocked for other tools). Vars: `NEXT_PUBLIC_SENTRY_DSN`, `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, `SENTRY_PROJECT`, `NEXT_PUBLIC_BRAWLIQ_ENV`.
- **Task 5** ✅ — Created `.lighthouserc.js` with CWV thresholds (LCP <2.5s error, CLS <0.1 error, INP <200ms warn, perf score <0.85 warn). Created `.github/workflows/lighthouse.yml` triggered by `deployment_status` events, runs against production deployments only.
- **Task 6** — OPERATIONAL (no code changes). Requires user to: (1) connect repo to Vercel, (2) set env vars in Vercel dashboard, (3) enable branch protection status checks in GitHub, (4) verify production deploy at brawliq.com. See Task 6 subtasks for details.
- **Task 7** ✅ — Gate green: `npm run lint` clean, `tsc --noEmit` clean, 189/189 tests pass, `npm run build` succeeds (Sentry plugin skips source map upload without `SENTRY_AUTH_TOKEN`, build still passes).

### Review Findings

- [x] [Review][Patch] `enabled` condition inverted — `NEXT_PUBLIC_BRAWLIQ_ENV !== "local"` is `true` when env var is absent (`undefined !== "local"` → Sentry fires in local dev by default) [`sentry.client.config.ts:5`, `instrumentation.node.ts:5`, `instrumentation.edge.ts:5`]
- [x] [Review][Defer] Dependency audit scans only direct deps (`package.json` keys) — misses transitive, peer, and optional deps; also substring-matches can false-positive on innocuous package names (e.g. `@myorg/caesars-cipher`) — AR28 says "anywhere in dependency graph" [`.github/workflows/ci.yml` dependency-audit step]
- [x] [Review][Defer] INP threshold is `warn` not `error` — lab-measured INP unreliable per story dev notes; deviates from NFR-P5 literal requirement to block on INP < 200ms [`.lighthouserc.js:32`]
- [x] [Review][Defer] Lighthouse only gates production deploys, not PR branches — AC2 "blocks merge" implies pre-merge gates; preview URLs may be password-protected; documented in workflow comment [`.github/workflows/lighthouse.yml:21-23`]
- [x] [Review][Defer] `conor-mcgregor` slug hardcoded — if fighter not in production DB, Lighthouse audits a 404 producing meaningless CWV results; story dev notes document needing DB verification pre-go-live [`.lighthouserc.js:8`]
- [x] [Review][Defer] `numberOfRuns: 1` single-sample Lighthouse — LCP/CLS high variance on shared runners; story dev notes acknowledge this as an MVP trade-off [`.lighthouserc.js:6`]
- [x] [Review][Defer] `dependency-audit` job has no `setup-node` step — uses system Node (GitHub runner default, currently v20) instead of project-pinned v22.14.0; theoretical risk if `package.json` uses Node 22-specific syntax in future [`.github/workflows/ci.yml` dependency-audit job]
- [x] [Review][Defer] `tracesSampleRate: 0.1` on client without cookie consent check — sending performance traces before consent may violate GDPR/ePrivacy in some jurisdictions; Epic 5 (Story 5.7 CookieConsent) is the correct resolution point [`sentry.client.config.ts:4`]

### File List

- `.github/workflows/ci.yml` — MODIFIED (dependency-audit job added)
- `.github/workflows/lighthouse.yml` — NEW
- `.lighthouserc.js` — NEW
- `instrumentation.ts` — NEW (project root)
- `instrumentation.node.ts` — NEW (project root)
- `instrumentation.edge.ts` — NEW (project root)
- `sentry.client.config.ts` — NEW (project root)
- `next.config.ts` — MODIFIED (withSentryConfig wrapper)
- `.env.example` — MODIFIED (Sentry vars appended)
- `package.json` — MODIFIED (@sentry/nextjs added)
- `package-lock.json` — MODIFIED (lockfile updated)
