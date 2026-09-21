import { getTableColumns, is } from "drizzle-orm";
import { PgTable } from "drizzle-orm/pg-core";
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
] as const;

const factTables = ["fighters", "events", "fights", "rounds"] as const;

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
});
