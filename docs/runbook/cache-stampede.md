# Cache Stampede Runbook (Story 6.6)

What to do when pages suddenly get slow or the database looks overloaded right after a cache
purge. See `docs/admin-cache.md` for how purging actually works.

## There is no dedicated signal for this today

Story 6.3, while building `/admin/cache`'s "Purge everything," already named this gap in writing:
_"cache-stampede defenses are 6.6's territory — just don't make it worse."_ This runbook is the
full extent of today's mitigation. It is **procedural**, not automatic — there is no rate limiter,
no staggered purge, no alert that fires specifically for this. If you came here expecting a
dashboard to check, there isn't one; the signals below are all indirect.

## Detection

- A spike in Supabase database load or connection count (check the Supabase dashboard directly).
- Elevated TTFB/latency in Vercel Analytics or Speed Insights (AR23), especially a sudden jump
  rather than a gradual trend.
- Users or support reporting slow pages, especially right after someone mentions having just
  purged the cache.

## Immediate actions

1. **Check `/admin/audit` for a recent `admin.cache.purge` entry** (inspect `payload_jsonb.tags` /
   `.paths`) around the time the slowdown started. If one coincides — especially a "Purge
   everything" (all three known tags at once) — this is **self-inflicted**, not a recurring
   server-side bug.
2. **Do not purge again.** A second purge on top of a miss storm that's still settling only
   compounds it. Let Next's Data Cache repopulate naturally as real traffic hits each page —
   `revalidateTag(tag, "max")`'s stale-while-revalidate semantics (Story 1.9) mean a page serves its
   last-known-good content while a fresh copy is computed in the background, not a hard miss on
   every request.
3. If the slowdown has no corresponding purge in the audit log, this isn't a cache stampede — look
   elsewhere (a genuine traffic spike, a slow query, an ingest run in progress).

## Mitigation guidance for next time

- **Avoid "Purge everything" near peak traffic.** It forces every page under all three known tags
  (`fighters`, `events`, `predictions`) to recompute on its next request, all at once.
- **Prefer the entity-scoped tags** (`fighter:<slug>`, `event:<slug>`,
  `fight:<event-slug>:<matchup-slug>`) over the three broad known tags whenever only specific pages
  actually changed — this is exactly what `docs/runbook/ingest-failure.md`'s own resolution step
  recommends, for the same reason.
- If a genuine mass purge is unavoidable (e.g. a site-wide data correction), time it for a
  low-traffic window rather than peak hours.

## Post-incident hygiene

- The purge itself is already audited regardless of outcome: a purge that succeeds is audited, and
  so is one that purges nothing because every input was rejected (Story 6.3). The one exception is
  a mass purge **refused** for lacking confirmation — nothing was attempted, so nothing is logged.
- **If this keeps recurring**, the real fix is rate-limiting or a staggered purge mechanism in
  code — a new, separate story, not something this runbook can solve by itself. Don't treat a
  repeat incident as "the runbook didn't work"; it was never meant to be the fix, only the
  procedure until one exists.

## Related

- `docs/admin-cache.md` — the purge page, its known tags, and its audit trail.
- `docs/admin-audit.md` — where to check for a recent purge.
- `docs/runbook/ingest-failure.md` — the entity-scoped-purge recommendation this runbook echoes.
