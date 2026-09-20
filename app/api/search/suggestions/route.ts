import "server-only";

import { z } from "zod";

import { searchEvents, searchFighters, searchFights } from "@/app/lib/search";

// ── Types ─────────────────────────────────────────────────────────────────────

export interface SuggestionResult {
  type: "fighter" | "fight" | "event";
  label: string;
  sublabel?: string;
  href: string;
}

// ── Validation ────────────────────────────────────────────────────────────────

const QuerySchema = z.object({
  q: z.string().min(2).max(100),
  league: z.string().max(64).optional(),
});

// ── Handler ───────────────────────────────────────────────────────────────────

export async function GET(request: Request): Promise<Response> {
  const { searchParams } = new URL(request.url);

  const parsed = QuerySchema.safeParse({
    q: searchParams.get("q") ?? "",
    league: searchParams.get("league") || undefined,
  });

  if (!parsed.success) {
    return Response.json({ results: [] }, { headers: { "Cache-Control": "no-store" } });
  }

  const { q, league } = parsed.data;

  let results: SuggestionResult[];
  try {
    // Run all three searches in parallel — keeps total latency to max(t1, t2, t3)
    const [fighterHits, fightHits, eventHits] = await Promise.all([
      searchFighters(q, league, 5),
      searchFights(q, league, 3),
      searchEvents(q, league, 2),
    ]);

    const fighterResults: SuggestionResult[] = fighterHits.map((f) => ({
      type: "fighter",
      label: f.fullName,
      sublabel: `${f.league.toUpperCase()} · ${f.isActive ? "Active" : "Retired"}`,
      href: `/${f.league}/fighter/${f.slug}`,
    }));

    const fightResults: SuggestionResult[] = fightHits.map((f) => ({
      type: "fight",
      label: `${f.fighterAName} vs. ${f.fighterBName}`,
      sublabel: f.eventName,
      href: `/${f.league}/fight/${f.eventSlug}/${f.fighterASlug}-vs-${f.fighterBSlug}`,
    }));

    const eventResults: SuggestionResult[] = eventHits.map((e) => ({
      type: "event",
      label: e.name,
      sublabel: e.eventDate
        ? new Intl.DateTimeFormat("en-US", {
            month: "short",
            day: "numeric",
            year: "numeric",
            timeZone: "UTC",
          }).format(e.eventDate)
        : undefined,
      href: `/${e.league}/event/${e.slug}`,
    }));

    results = [...fighterResults, ...fightResults, ...eventResults];
  } catch {
    return Response.json(
      { results: [] },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }

  return Response.json({ results }, { headers: { "Cache-Control": "no-store" } });
}
