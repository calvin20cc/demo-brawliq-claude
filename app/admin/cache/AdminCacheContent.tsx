import { CachePresetButton } from "@/app/components/composite/CachePresetButton";
import { CachePurgeEverything } from "@/app/components/composite/CachePurgeEverything";
import { CachePurgeForm } from "@/app/components/composite/CachePurgeForm";
import { requireAdmin } from "@/app/lib/auth/admin";
import { KNOWN_TAGS } from "@/app/lib/ingest/cachePurge";

const TAG_LABEL: Record<(typeof KNOWN_TAGS)[number], string> = {
  fighters: "fighters",
  events: "events",
  predictions: "predictions",
  ratings: "ratings",
};

// The per-request part of /admin/cache (Story 6.3). Re-checks admin status itself — a layout does
// not re-run on client-side navigation. Page-level gate only: the mutating Server Actions behind
// each form (purgeCachePreset/purgeCacheText/purgeCacheEverything, via purgeCache) each call the
// stricter requireAdminAction() themselves, independent of this render.
export async function AdminCacheContent() {
  await requireAdmin();

  return (
    <div className="flex flex-col gap-8">
      <section aria-labelledby="cache-presets" className="flex flex-col gap-3">
        <h2 id="cache-presets" className="font-display text-h3 text-text">
          Purge by known tag
        </h2>
        <p className="text-text-muted text-sm">
          One explicit click purges that tag immediately — no confirmation needed for a single tag.
        </p>
        <div className="flex flex-wrap gap-4">
          {KNOWN_TAGS.map((tag) => (
            <CachePresetButton key={tag} tag={tag} label={TAG_LABEL[tag]} />
          ))}
        </div>
      </section>

      <section className="bg-surface flex flex-col gap-3 rounded p-4">
        <CachePurgeForm />
      </section>

      <section aria-labelledby="cache-everything" className="flex flex-col gap-3">
        <h2 id="cache-everything" className="font-display text-h3 text-text">
          Purge everything
        </h2>
        <p className="text-text-muted text-sm">
          Purges all known tags at once. Every cached page rebuilds on its next request — confirm
          before using this.
        </p>
        <CachePurgeEverything />
      </section>
    </div>
  );
}
