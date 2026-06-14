import type { InferInsertModel, InferSelectModel } from "drizzle-orm";

import { auditLog, events, fighters, fights, ingestRuns, leagues, rounds } from "./schema";

// Inferred row types so later stories import stable shapes instead of re-deriving them.
// `Select` = a row read from the DB; `New` = an insert payload (defaults optional).
export type League = InferSelectModel<typeof leagues>;
export type NewLeague = InferInsertModel<typeof leagues>;

export type Fighter = InferSelectModel<typeof fighters>;
export type NewFighter = InferInsertModel<typeof fighters>;

export type Event = InferSelectModel<typeof events>;
export type NewEvent = InferInsertModel<typeof events>;

export type Fight = InferSelectModel<typeof fights>;
export type NewFight = InferInsertModel<typeof fights>;

export type Round = InferSelectModel<typeof rounds>;
export type NewRound = InferInsertModel<typeof rounds>;

export type IngestRun = InferSelectModel<typeof ingestRuns>;
export type NewIngestRun = InferInsertModel<typeof ingestRuns>;

export type AuditLogEntry = InferSelectModel<typeof auditLog>;
export type NewAuditLogEntry = InferInsertModel<typeof auditLog>;
