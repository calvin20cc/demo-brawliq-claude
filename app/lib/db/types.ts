import type { InferInsertModel, InferSelectModel } from "drizzle-orm";

import {
  auditLog,
  dataExportRequests,
  dataExportStatus,
  events,
  fighters,
  fights,
  followTargetType,
  follows,
  ingestRuns,
  leagues,
  rounds,
  users,
} from "./schema";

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

export type User = InferSelectModel<typeof users>;
export type NewUser = InferInsertModel<typeof users>;

export type Follow = InferSelectModel<typeof follows>;
export type NewFollow = InferInsertModel<typeof follows>;

export type FollowTargetType = (typeof followTargetType.enumValues)[number];

export type DataExportRequest = InferSelectModel<typeof dataExportRequests>;
export type NewDataExportRequest = InferInsertModel<typeof dataExportRequests>;

export type DataExportStatus = (typeof dataExportStatus.enumValues)[number];
