import "server-only";

import { and, asc, desc, eq, or } from "drizzle-orm";
import { sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { db } from "@/app/lib/db/client";
import { events, fighters, fights, leagues } from "@/app/lib/db/schema";

// ── Exported types ────────────────────────────────────────────────────────────

export interface FighterSuggestion {
  slug: string;
  fullName: string;
  league: string;
  isActive: boolean;
}

export interface EventSuggestion {
  slug: string;
  name: string;
  league: string;
  eventDate: Date | null;
}

export interface FightSuggestion {
  fighterASlug: string;
  fighterAName: string;
  fighterBSlug: string;
  fighterBName: string;
  eventSlug: string;
  eventName: string;
  league: string;
}

// ── Internal helpers ──────────────────────────────────────────────────────────

function normalizeQuery(q: string): string {
  return q
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function escapeLike(s: string): string {
  return s.replace(/[%_\\]/g, "\\$&");
}

// ── Query ─────────────────────────────────────────────────────────────────────

export async function searchFighters(
  query: string,
  leagueSlug?: string,
  limit = 10
): Promise<FighterSuggestion[]> {
  const normalised = normalizeQuery(query);
  if (normalised.length < 2) return [];

  const escaped = escapeLike(normalised);
  const pattern = `%${escaped}%`;
  const prefixPattern = `${escaped}%`;

  const matchCondition = or(
    sql`lower(${fighters.fullName}) LIKE ${pattern}`,
    sql`lower(${fighters.nickname}) LIKE ${pattern}`
  );

  const whereClause = leagueSlug
    ? and(eq(leagues.slug, leagueSlug), matchCondition)
    : matchCondition;

  const rows = await db
    .select({
      slug: fighters.slug,
      fullName: fighters.fullName,
      isActive: fighters.isActive,
      leagueSlug: leagues.slug,
    })
    .from(fighters)
    .innerJoin(leagues, eq(fighters.leagueId, leagues.id))
    .where(whereClause)
    .orderBy(
      // Prefix matches rank above contains matches
      sql`CASE WHEN lower(${fighters.fullName}) LIKE ${prefixPattern} THEN 0 ELSE 1 END`,
      asc(fighters.fullName)
    )
    .limit(limit);

  return rows.map((r) => ({
    slug: r.slug,
    fullName: r.fullName,
    league: r.leagueSlug,
    isActive: r.isActive,
  }));
}

export async function searchEvents(
  query: string,
  leagueSlug?: string,
  limit = 10
): Promise<EventSuggestion[]> {
  const normalised = normalizeQuery(query);
  if (normalised.length < 2) return [];

  const escaped = escapeLike(normalised);
  const pattern = `%${escaped}%`;
  const prefixPattern = `${escaped}%`;

  const matchCondition = sql`lower(${events.name}) LIKE ${pattern}`;

  const whereClause = leagueSlug
    ? and(eq(leagues.slug, leagueSlug), matchCondition)
    : matchCondition;

  const rows = await db
    .select({
      slug: events.slug,
      name: events.name,
      eventDate: events.eventDate,
      leagueSlug: leagues.slug,
    })
    .from(events)
    .innerJoin(leagues, eq(events.leagueId, leagues.id))
    .where(whereClause)
    .orderBy(
      sql`CASE WHEN lower(${events.name}) LIKE ${prefixPattern} THEN 0 ELSE 1 END`,
      desc(events.eventDate)
    )
    .limit(limit);

  return rows.map((r) => ({
    slug: r.slug,
    name: r.name,
    league: r.leagueSlug,
    eventDate: r.eventDate,
  }));
}

export async function searchFights(
  query: string,
  leagueSlug?: string,
  limit = 10
): Promise<FightSuggestion[]> {
  const normalised = normalizeQuery(query);
  if (normalised.length < 2) return [];

  const escaped = escapeLike(normalised);
  const pattern = `%${escaped}%`;
  const prefixPattern = `${escaped}%`;

  const fa = alias(fighters, "fa");
  const fb = alias(fighters, "fb");

  const matchCondition = or(
    sql`lower(${fa.fullName}) LIKE ${pattern}`,
    sql`lower(${fb.fullName}) LIKE ${pattern}`
  );

  const whereClause = leagueSlug
    ? and(eq(leagues.slug, leagueSlug), matchCondition)
    : matchCondition;

  const rows = await db
    .select({
      fighterASlug: fa.slug,
      fighterAName: fa.fullName,
      fighterBSlug: fb.slug,
      fighterBName: fb.fullName,
      eventSlug: events.slug,
      eventName: events.name,
      eventDate: events.eventDate,
      leagueSlug: leagues.slug,
    })
    .from(fights)
    .innerJoin(fa, eq(fights.fighterAId, fa.id))
    .innerJoin(fb, eq(fights.fighterBId, fb.id))
    .innerJoin(events, eq(fights.eventId, events.id))
    .innerJoin(leagues, eq(fights.leagueId, leagues.id))
    .where(whereClause)
    .orderBy(
      sql`CASE WHEN lower(${fa.fullName}) LIKE ${prefixPattern} OR lower(${fb.fullName}) LIKE ${prefixPattern} THEN 0 ELSE 1 END`,
      desc(events.eventDate)
    )
    .limit(limit);

  return rows.map((r) => ({
    fighterASlug: r.fighterASlug,
    fighterAName: r.fighterAName,
    fighterBSlug: r.fighterBSlug,
    fighterBName: r.fighterBName,
    eventSlug: r.eventSlug,
    eventName: r.eventName,
    league: r.leagueSlug,
  }));
}
