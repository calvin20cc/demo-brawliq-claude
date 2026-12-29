import { getTableColumns, is } from "drizzle-orm";
import { PgTable, getTableConfig } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";

import * as schema from "./schema";

// CI has no database, so we assert the schema CONVENTIONS hold (AC#1–#4) rather than
// connecting. Migration apply + live seed are verified manually (see Completion Notes).

// Derive the table set from schema.ts's actual exports rather than a hand-kept list, so a
// table added to (or removed from) the schema but forgotten here makes AC#1 fail instead of
// silently passing against a stale literal.
const allTables: Record<string, PgTable> = {};
for (const [name, value] of Object.entries(schema)) {
  if (is(value, PgTable)) {
    allTables[name] = value;
  }
}

const EXPECTED_TABLES = [
  "leagues",
  "fighters",
  "events",
  "fights",
  "rounds",
  "ingestRuns",
  "auditLog",
  "revalidateIdempotencyKeys",
  "predictions",
  "predictionOutcomes",
  "modelCalibration",
  "fighterRatingHistory",
  "fighterRatings",
  "users",
  "follows",
  "dataExportRequests",
] as const;

const factTables = [
  "fighters",
  "events",
  "fights",
  "rounds",
  "fighterRatingHistory",
  "fighterRatings",
] as const;

function columnNames(table: PgTable): string[] {
  return Object.values(getTableColumns(table)).map((c) => c.name);
}

describe("db schema", () => {
  it("defines all canonical tables (AC#1)", () => {
    expect(Object.keys(allTables).sort()).toEqual([...EXPECTED_TABLES].sort());
  });

  it("gives every table id, created_at, updated_at (AC#3)", () => {
    for (const [name, table] of Object.entries(allTables)) {
      expect(columnNames(table), name).toEqual(
        expect.arrayContaining(["id", "created_at", "updated_at"])
      );
    }
  });

  it("gives every fact table league_id and data_source (AC#2 / AR7, AR8)", () => {
    for (const name of factTables) {
      expect(columnNames(allTables[name]), name).toEqual(
        expect.arrayContaining(["league_id", "data_source"])
      );
    }
  });

  it("keeps leagues a dimension table — no league_id/data_source", () => {
    const names = columnNames(schema.leagues);
    expect(names).not.toContain("league_id");
    expect(names).not.toContain("data_source");
  });

  describe("Elo ratings (Story 7.1)", () => {
    it("fighter_rating_history has a unique (fight_id, fighter_id) index and a (fighter_id, rated_at) index", () => {
      const { indexes } = getTableConfig(schema.fighterRatingHistory);
      const byName = Object.fromEntries(indexes.map((i) => [i.config.name, i.config]));
      const unique = byName["idx_fighter_rating_history_fight_id_fighter_id"];
      expect(unique?.unique).toBe(true);
      expect(unique?.columns.map((c: unknown) => (c as { name: string }).name)).toEqual([
        "fight_id",
        "fighter_id",
      ]);
      const byFighter = byName["idx_fighter_rating_history_fighter_id_rated_at"];
      expect(byFighter?.columns.map((c: unknown) => (c as { name: string }).name)).toEqual([
        "fighter_id",
        "rated_at",
      ]);
    });

    it("fighter_rating_history references fights and fighters", () => {
      const { foreignKeys } = getTableConfig(schema.fighterRatingHistory);
      expect(
        foreignKeys
          .find((f) => f.reference().columns.some((c) => c.name === "fight_id"))
          ?.reference().foreignTable
      ).toBe(schema.fights);
      expect(
        foreignKeys
          .find((f) => f.reference().columns.some((c) => c.name === "fighter_id"))
          ?.reference().foreignTable
      ).toBe(schema.fighters);
    });

    it("fighter_ratings has a unique (fighter_id, weight_class) index and defaults rated_fights to 0", () => {
      const { indexes } = getTableConfig(schema.fighterRatings);
      const unique = indexes.find(
        (i) => i.config.name === "idx_fighter_ratings_fighter_id_weight_class"
      );
      expect(unique?.config.unique).toBe(true);
      const cols = getTableColumns(schema.fighterRatings);
      expect(cols.weightClass.notNull).toBe(true);
      expect(cols.ratedFights.default).toBe(0);
      expect(cols.lastFoughtAt.notNull).toBe(false);
    });

    it("fighter_rating_history has a not-null weight_class", () => {
      const cols = getTableColumns(schema.fighterRatingHistory);
      expect(cols.weightClass.notNull).toBe(true);
    });
  });

  describe("user-domain tables (Story 5.3)", () => {
    it("users.id is the auth.users id — primary key with NO default", () => {
      const id = getTableColumns(schema.users).id;
      expect(id.primary).toBe(true);
      expect(id.hasDefault).toBe(false);
    });

    it("users has email (not null) and a nullable display_name", () => {
      const cols = getTableColumns(schema.users);
      expect(cols.email.notNull).toBe(true);
      expect(cols.displayName.notNull).toBe(false);
      expect(columnNames(schema.users)).toEqual(expect.arrayContaining(["email", "display_name"]));
    });

    it("follows has user_id, target_type and target_id, all not null", () => {
      const cols = getTableColumns(schema.follows);
      expect(columnNames(schema.follows)).toEqual(
        expect.arrayContaining(["user_id", "target_type", "target_id"])
      );
      expect(cols.userId.notNull).toBe(true);
      expect(cols.targetType.notNull).toBe(true);
      expect(cols.targetId.notNull).toBe(true);
    });

    it("follows.target_type is the native follow_target_type enum (fighter|fight|event)", () => {
      expect(schema.followTargetType.enumName).toBe("follow_target_type");
      expect(schema.followTargetType.enumValues).toEqual(["fighter", "fight", "event"]);
    });

    it("follows.user_id references users.id with ON DELETE CASCADE", () => {
      const { foreignKeys } = getTableConfig(schema.follows);
      const fk = foreignKeys.find((f) => f.reference().columns.some((c) => c.name === "user_id"));
      expect(fk).toBeDefined();
      expect(fk!.onDelete).toBe("cascade");
      expect(fk!.reference().foreignTable).toBe(schema.users);
    });

    it("follows target_id has no FK (polymorphic target)", () => {
      const { foreignKeys } = getTableConfig(schema.follows);
      const onTarget = foreignKeys.filter((f) =>
        f.reference().columns.some((c) => c.name === "target_id")
      );
      expect(onTarget).toHaveLength(0);
    });

    it("follows has a unique (user_id, target_type, target_id) index and a (user_id, created_at) index", () => {
      const { indexes } = getTableConfig(schema.follows);
      const byName = Object.fromEntries(indexes.map((i) => [i.config.name, i.config]));
      const unique = byName["idx_follows_user_id_target_type_target_id"];
      expect(unique?.unique).toBe(true);
      expect(unique?.columns.map((c: unknown) => (c as { name: string }).name)).toEqual([
        "user_id",
        "target_type",
        "target_id",
      ]);
      const recent = byName["idx_follows_user_id_created_at"];
      expect(recent?.columns.map((c: unknown) => (c as { name: string }).name)).toEqual([
        "user_id",
        "created_at",
      ]);
    });
  });

  describe("data export requests (Story 5.8)", () => {
    it("data_export_status is a native enum (pending | ready | failed)", () => {
      expect(schema.dataExportStatus.enumName).toBe("data_export_status");
      expect(schema.dataExportStatus.enumValues).toEqual(["pending", "ready", "failed"]);
    });

    it("has the specced columns with pending as the default status", () => {
      const cols = getTableColumns(schema.dataExportRequests);
      expect(columnNames(schema.dataExportRequests)).toEqual(
        expect.arrayContaining([
          "user_id",
          "status",
          "storage_path",
          "bytes",
          "expires_at",
          "error",
        ])
      );
      expect(cols.userId.notNull).toBe(true);
      expect(cols.status.notNull).toBe(true);
      expect(cols.status.default).toBe("pending");
      expect(cols.storagePath.notNull).toBe(false);
      expect(cols.expiresAt.notNull).toBe(false);
    });

    it("user_id references users.id with ON DELETE CASCADE", () => {
      const { foreignKeys } = getTableConfig(schema.dataExportRequests);
      const fk = foreignKeys.find((f) => f.reference().columns.some((c) => c.name === "user_id"));
      expect(fk).toBeDefined();
      expect(fk!.onDelete).toBe("cascade");
      expect(fk!.reference().foreignTable).toBe(schema.users);
    });

    it("has a (user_id, created_at) index for the rate-limit window", () => {
      const { indexes } = getTableConfig(schema.dataExportRequests);
      const idx = indexes
        .map((i) => i.config)
        .find((c) => c.name === "idx_data_export_requests_user_id_created_at");
      expect(idx?.columns.map((c: unknown) => (c as { name: string }).name)).toEqual([
        "user_id",
        "created_at",
      ]);
    });
  });

  describe("account deletion (Story 5.9)", () => {
    it("users has a nullable timestamptz deleted_at (the tombstone marker)", () => {
      const cols = getTableColumns(schema.users);
      expect(columnNames(schema.users)).toEqual(expect.arrayContaining(["deleted_at"]));
      expect(cols.deletedAt.notNull).toBe(false);
      expect(cols.deletedAt.dataType).toBe("date");
    });
  });
});
