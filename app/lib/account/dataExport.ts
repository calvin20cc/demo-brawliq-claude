import "server-only";

import { desc, eq, inArray } from "drizzle-orm";

import { db } from "@/app/lib/db/client";
import { auditLog, events, fighters, fights, follows, users } from "@/app/lib/db/schema";
import { withUserContext } from "@/app/lib/db/with-user-context";
import { describeFailure } from "@/app/lib/account/sanitize";
import { createAdminClient } from "@/app/lib/supabase/admin";

// Builds the personal-data export (Story 5.8 / NFR-PR1): everything BrawlIQ stores about ONE user.
//
// Every field is WHITELISTED explicitly — rows are never spread — so a column added later (or a
// token/metadata field on the Auth user) can't leak into a file the user then hands to someone else.
// Nothing about other users, ever: every query is scoped to `userId`, which comes only from a
// verified session.
//
// Per-user data: no `"use cache"`. The user/follows read goes through withUserContext (RLS); public
// target names and the Auth identity (admin API) are read OUTSIDE that callback.

export const EXPORT_SCHEMA_VERSION = 1;

export interface ExportFollow {
  type: "fighter" | "fight" | "event";
  targetId: string;
  followedAt: string;
  /** null when the target no longer exists (follows.target_id has no FK) — an orphan. */
  target: { name: string; slug: string | null } | null;
}

export interface DataExport {
  schemaVersion: typeof EXPORT_SCHEMA_VERSION;
  generatedAt: string;
  user: {
    id: string;
    email: string;
    displayName: string | null;
    createdAt: string;
    updatedAt: string;
  };
  /** A whitelisted slice of the Supabase Auth identity — never tokens, hashes or raw metadata. */
  authIdentity: {
    email: string | null;
    providers: string[];
    createdAt: string | null;
    lastSignInAt: string | null;
  } | null;
  follows: ExportFollow[];
  auditLog: Array<{
    timestamp: string;
    action: string;
    targetTable: string | null;
    requestId: string | null;
    payload: unknown;
  }>;
  notes: string[];
}

const AUDIT_LIMIT = 500;

export const EXPORT_NOTES = [
  "saved_views (custom visualisations) arrive with a later release and are not stored yet.",
  "Your cookie-consent choices live only in your browser (the brawliq_consent cookie); BrawlIQ does not store them on its servers.",
  "If you allowed analytics cookies, Vercel Analytics and Sentry may hold usage and error data about your browsing; that data is held by those processors, not in this file.",
  "Follows whose target (fighter, fight or event) no longer exists are listed without a name.",
] as const;

const iso = (value: Date | string | null | undefined): string | null => {
  if (value === null || value === undefined) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
};

type FollowRow = { targetType: "fighter" | "fight" | "event"; targetId: string; createdAt: Date };

// Batch name lookups for the follow targets (no N+1; inArray([]) is invalid SQL so each lookup is
// skipped when there is nothing to resolve).
async function resolveTargets(rows: FollowRow[]): Promise<Map<string, ExportFollow["target"]>> {
  const ids = (type: FollowRow["targetType"]) =>
    rows.filter((r) => r.targetType === type).map((r) => r.targetId);
  const fighterIds = ids("fighter");
  const fightIds = ids("fight");
  const eventIds = ids("event");
  const resolved = new Map<string, ExportFollow["target"]>();
  const key = (type: string, id: string) => `${type}:${id}`;

  if (fighterIds.length > 0) {
    const rowsF = await db
      .select({ id: fighters.id, slug: fighters.slug, fullName: fighters.fullName })
      .from(fighters)
      .where(inArray(fighters.id, fighterIds));
    for (const r of rowsF) resolved.set(key("fighter", r.id), { name: r.fullName, slug: r.slug });
  }

  if (eventIds.length > 0) {
    const rowsE = await db
      .select({ id: events.id, slug: events.slug, name: events.name })
      .from(events)
      .where(inArray(events.id, eventIds));
    for (const r of rowsE) resolved.set(key("event", r.id), { name: r.name, slug: r.slug });
  }

  if (fightIds.length > 0) {
    const rowsFi = await db
      .select({
        id: fights.id,
        fighterAId: fights.fighterAId,
        fighterBId: fights.fighterBId,
        eventName: events.name,
      })
      .from(fights)
      .innerJoin(events, eq(fights.eventId, events.id))
      .where(inArray(fights.id, fightIds));
    const fighterIdsForFights = [...new Set(rowsFi.flatMap((f) => [f.fighterAId, f.fighterBId]))];
    const named =
      fighterIdsForFights.length > 0
        ? await db
            .select({ id: fighters.id, fullName: fighters.fullName })
            .from(fighters)
            .where(inArray(fighters.id, fighterIdsForFights))
        : [];
    const byId = new Map(named.map((f) => [f.id, f.fullName]));
    for (const f of rowsFi) {
      const a = byId.get(f.fighterAId);
      const b = byId.get(f.fighterBId);
      if (a && b)
        resolved.set(key("fight", f.id), { name: `${a} vs. ${b} (${f.eventName})`, slug: null });
    }
  }

  return resolved;
}

async function readAuthIdentity(userId: string): Promise<DataExport["authIdentity"]> {
  const { data, error } = await createAdminClient().auth.admin.getUserById(userId);
  if (error) throw new Error("could not read the auth identity", { cause: error });
  const user = data?.user;
  if (!user) return null;
  const providers = [
    ...new Set(
      (user.identities ?? [])
        .map((identity) => identity.provider)
        .filter((p): p is string => typeof p === "string" && p.length > 0)
    ),
  ];
  return {
    email: typeof user.email === "string" ? user.email : null,
    providers,
    createdAt: iso(user.created_at),
    lastSignInAt: iso(user.last_sign_in_at),
  };
}

export async function buildDataExport(userId: string, now: Date = new Date()): Promise<DataExport> {
  // RLS-scoped: only this user's rows can come back, and we scope the queries by id as well.
  const { userRow, followRows } = await withUserContext(
    userId,
    async (tx) => {
      const [userRow] = await tx
        .select({
          id: users.id,
          email: users.email,
          displayName: users.displayName,
          createdAt: users.createdAt,
          updatedAt: users.updatedAt,
        })
        .from(users)
        .where(eq(users.id, userId))
        .limit(1);
      const followRows = await tx
        .select({
          targetType: follows.targetType,
          targetId: follows.targetId,
          createdAt: follows.createdAt,
        })
        .from(follows)
        .where(eq(follows.userId, userId))
        .orderBy(desc(follows.createdAt));
      return { userRow, followRows };
    },
    { ensureUser: false }
  );

  if (!userRow) throw new Error("no users row for this account");

  // Public / admin reads happen AFTER the RLS callback has returned.
  const targets = await resolveTargets(followRows);
  const extraNotes: string[] = [];

  // A failed Auth-admin read must not block the data-access right: degrade to null + a note.
  let authIdentity: DataExport["authIdentity"] = null;
  try {
    authIdentity = await readAuthIdentity(userId);
  } catch (err) {
    console.error("[data-export] could not read the auth identity:", describeFailure(err));
    extraNotes.push(
      "Your sign-in identity (provider details) could not be read when this file was generated."
    );
  }

  const auditRows = await db
    .select({
      timestamp: auditLog.timestamp,
      action: auditLog.action,
      targetTable: auditLog.targetTable,
      requestId: auditLog.requestId,
      payloadJsonb: auditLog.payloadJsonb,
    })
    .from(auditLog)
    .where(eq(auditLog.actorId, userId))
    .orderBy(desc(auditLog.timestamp))
    .limit(AUDIT_LIMIT + 1); // one extra row tells us whether the log was truncated
  const auditTruncated = auditRows.length > AUDIT_LIMIT;
  if (auditTruncated) {
    auditRows.length = AUDIT_LIMIT;
    extraNotes.push(
      `Only the most recent ${AUDIT_LIMIT} audit entries are included; older entries exist.`
    );
  }

  return {
    schemaVersion: EXPORT_SCHEMA_VERSION,
    generatedAt: now.toISOString(),
    user: {
      id: userRow.id,
      email: userRow.email,
      displayName: userRow.displayName ?? null,
      createdAt: iso(userRow.createdAt) ?? "",
      updatedAt: iso(userRow.updatedAt) ?? "",
    },
    authIdentity,
    follows: followRows.map((row) => ({
      type: row.targetType,
      targetId: row.targetId,
      followedAt: iso(row.createdAt) ?? "",
      target: targets.get(`${row.targetType}:${row.targetId}`) ?? null,
    })),
    auditLog: auditRows.map((row) => ({
      timestamp: iso(row.timestamp) ?? "",
      action: row.action,
      targetTable: row.targetTable ?? null,
      requestId: row.requestId ?? null,
      payload: row.payloadJsonb ?? null,
    })),
    notes: [...EXPORT_NOTES, ...extraNotes],
  };
}

export function serializeDataExport(data: DataExport): string {
  return JSON.stringify(data, null, 2);
}
