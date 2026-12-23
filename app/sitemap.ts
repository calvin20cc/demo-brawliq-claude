import type { MetadataRoute } from "next";
import { getSitemapFighters } from "@/app/lib/db/queries/fighters";
import { getSitemapEvents } from "@/app/lib/db/queries/events";
import { getSitemapFights, getSitemapWeightClasses } from "@/app/lib/db/queries/fight";
import { getSitemapLeagues } from "@/app/lib/db/queries/rankings";
import { LEGAL, staticSitemapPaths } from "@/app/lib/legal/legal";

// Google's hard limit per sitemap file. generateSitemaps splits the fighter
// list into pages of this size; events/fights/weight-classes fit in one file each.
const URLS_PER_SITEMAP = 50_000;

function siteBase(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/$/, "");
}

// Returns named IDs so each entity type has its own sitemap URL:
//   /sitemap/fighters-0.xml, /sitemap/fighters-1.xml, ...
//   /sitemap/events-0.xml
//   /sitemap/fights-0.xml
//   /sitemap/weight-classes.xml
// Next.js auto-generates /sitemap.xml as the sitemap index listing all of them.
export async function generateSitemaps() {
  const allFighters = await getSitemapFighters();
  const fighterPageCount = Math.max(1, Math.ceil(allFighters.length / URLS_PER_SITEMAP));
  const fighterIds = Array.from({ length: fighterPageCount }, (_, i) => ({
    id: `fighters-${i}`,
  }));
  return [
    ...fighterIds,
    { id: "events-0" },
    { id: "fights-0" },
    { id: "weight-classes" },
    { id: "rankings" },
    // The policy pages only join the sitemap once the legal facts are real (Story 5.10); until then
    // no empty /sitemap/static.xml is advertised.
    ...(staticSitemapPaths().length > 0 ? [{ id: "static" }] : []),
  ];
}

// In Next.js 16, `id` is a Promise<string> — must be awaited (breaking change
// from v15 where id was a plain number/string).
export default async function sitemap(props: {
  id: Promise<string>;
}): Promise<MetadataRoute.Sitemap> {
  const id = await props.id;
  const base = siteBase();

  if (id.startsWith("fighters-")) {
    const page = Number(id.slice("fighters-".length));
    const all = await getSitemapFighters();
    return all.slice(page * URLS_PER_SITEMAP, (page + 1) * URLS_PER_SITEMAP).map((f) => ({
      url: `${base}/${f.leagueSlug}/fighter/${f.slug}`,
      lastModified: f.updatedAt,
      changeFrequency: "weekly" as const,
      priority: 0.8,
    }));
  }

  if (id === "events-0") {
    const all = await getSitemapEvents();
    return all.map((e) => ({
      url: `${base}/${e.leagueSlug}/event/${e.slug}`,
      lastModified: e.updatedAt,
      changeFrequency: "weekly" as const,
      priority: 0.7,
    }));
  }

  if (id === "fights-0") {
    const all = await getSitemapFights();
    return all.map((f) => ({
      url: `${base}/${f.leagueSlug}/fight/${f.eventSlug}/${f.fighterASlug}-vs-${f.fighterBSlug}`,
      lastModified: f.updatedAt,
      changeFrequency: "weekly" as const,
      priority: 0.6,
    }));
  }

  // /privacy and /terms — listed only once the legal facts are real (see app/lib/legal/legal.ts).
  if (id === "static") {
    return staticSitemapPaths().map((path) => ({
      url: `${base}${path}`,
      lastModified: LEGAL.lastUpdated,
      changeFrequency: "yearly" as const,
      priority: 0.3,
    }));
  }

  if (id === "weight-classes") {
    const all = await getSitemapWeightClasses();
    return all.map((wc) => ({
      url: `${base}/${wc.leagueSlug}/fighter?weightClass=${encodeURIComponent(wc.weightClass)}`,
      changeFrequency: "weekly" as const,
      priority: 0.5,
    }));
  }

  if (id === "rankings") {
    const leagueSlugs = await getSitemapLeagues();
    return leagueSlugs.map((slug) => ({
      url: `${base}/${slug}/rankings`,
      changeFrequency: "daily" as const,
      priority: 0.6,
    }));
  }

  return [];
}
