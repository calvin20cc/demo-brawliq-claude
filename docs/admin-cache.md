# Admin cache purge (`/admin/cache`, Story 6.3)

Admin-only (see `docs/runbook/admin-access.md`). Lets an admin manually invalidate Next.js's Data
Cache ahead of the next scheduled ingest, e.g. after a manual DB fix or a re-run (see
`docs/admin-ingest.md`).

## Why this doesn't go through `/api/revalidate`

`/api/revalidate` is an HMAC-signed webhook for the **external ingest worker** — a different trust
boundary (a bearer secret shared with a Python process outside Vercel). The admin UI is already
behind `requireAdminAction()` (claim + live DB re-check), so `purgeCache()`
(`app/actions/adminCache.ts`) calls `revalidatePath`/`revalidateTag` directly. Looping back through
the webhook would add latency and a second secret for no safety benefit.

## What can be purged

Validated by `parsePurgeInput()` (`app/lib/ingest/cachePurge.ts`), grep-verified against every
`cacheTag()` call site in the codebase — **not** an invented list:

- **Known tags** (`KNOWN_TAGS`): `"fighters"`, `"events"`, `"predictions"`, `"ratings"`. There is no
  separate `"weight-classes"` tag — the weight-class sitemap is tagged `"events"`. There is also no
  separate `"rankings"` tag — the rankings page and its sitemap are tagged `"ratings"` (shared with
  Story 7.1's ratings recompute) and `"fighters"`.
- **Entity tags**: `fighter:<slug>`, `fight:<event-slug>:<matchup-slug>`,
  `event:<slug>`.
- **Paths**: `/<league>/fighter/<slug>`, `/<league>/fight/<event-slug>/<matchup-slug>`,
  `/<league>/event/<slug>` (the three route shapes that actually set a `cacheTag`).

Anything else — an absolute URL, a query string, `..`, a bare string that looks like a tag but isn't
one of the three known tags (e.g. `"weight-classes"`) — is **rejected, not silently dropped**, so a
typo is visible instead of a no-op. Input is newline- or comma-separated, capped at `PURGE_MAX_ITEMS`
(20) accepted entries per submission; anything past the cap is also rejected (`"too-many"`).

## UI shape

Three independent surfaces, all calling the same `purgeCache()`:

- **Preset buttons** (`CachePresetButton`) — one per known tag, purges instantly on click.
- **Free-text box** (`CachePurgeForm`) — paste any mix of the shapes above, newline- or
  comma-separated; shows what was purged and, separately, what was rejected and why.
- **Purge everything** (`CachePurgeEverything`) — all three known tags at once, behind an
  `AlertDialog` confirmation. The server independently re-checks the confirmation
  (`confirmed: true`) before treating a submission as a mass purge — a client-only gate would not be
  trustworthy, since a Server Action is really a public POST endpoint.

## Auditing

Every call to `purgeCache()` that gets past `requireAdminAction()` is audited
(`admin.cache.purge`, `payload_jsonb: {paths, tags, rejectedCount}`) — including a submission that
purged nothing (all input rejected), so there's a trail of the attempt. A mass purge that's refused
for lacking confirmation is **not** audited (nothing was purged or even attempted yet).

## Trust

`revalidateTag(tag, "max")` and `revalidatePath` run as the already-admin-gated server process; no
new database writes happen as a side effect of a purge itself (only the audit row). Purging is
idempotent — it only forces the next read to recompute, it doesn't change what gets served in the
meantime.
