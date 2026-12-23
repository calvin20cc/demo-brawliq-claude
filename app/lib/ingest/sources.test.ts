import { describe, expect, it } from "vitest";
import { INGEST_SOURCES, mergeSources } from "./sources";

describe("INGEST_SOURCES", () => {
  it("lists the scheduled source and not the dev fixture", () => {
    expect(INGEST_SOURCES).toContain("ufcstats");
    expect(INGEST_SOURCES).not.toContain("example");
  });
});

describe("mergeSources", () => {
  it("keeps known sources first, then others seen in the data A→Z", () => {
    expect(mergeSources(["ufcstats"], ["zeta", "alpha", "ufcstats"])).toEqual([
      "ufcstats",
      "alpha",
      "zeta",
    ]);
  });

  it("includes a known source that has never run", () => {
    expect(mergeSources(["ufcstats"], [])).toEqual(["ufcstats"]);
  });

  it("de-duplicates, trims and drops empty names", () => {
    expect(mergeSources(["a", " a "], [" b", "b ", "", "  "])).toEqual(["a", "b"]);
  });
});
