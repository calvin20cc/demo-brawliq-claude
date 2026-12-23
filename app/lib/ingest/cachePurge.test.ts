import { describe, expect, it } from "vitest";
import { KNOWN_TAGS, PURGE_MAX_ITEMS, parsePurgeInput } from "./cachePurge";

describe("parsePurgeInput", () => {
  it.each([
    "/ufc/fighter/jon-jones",
    "/ufc/fight/ufc-300/pereira-vs-prochazka",
    "/ufc/event/ufc-300",
  ])("accepts the real route shape %s as a path", (p) => {
    const { paths, tags, rejected } = parsePurgeInput(p);
    expect(paths).toEqual([p]);
    expect(tags).toEqual([]);
    expect(rejected).toEqual([]);
  });

  it.each([
    "fighter:jon-jones",
    "fight:ufc-300:pereira-vs-prochazka",
    "event:ufc-300",
    ...KNOWN_TAGS,
  ])("accepts the real tag shape %s as a tag", (t) => {
    const { paths, tags, rejected } = parsePurgeInput(t);
    expect(tags).toEqual([t]);
    expect(paths).toEqual([]);
    expect(rejected).toEqual([]);
  });

  it.each([
    "https://evil.com/ufc/fighter/jon-jones",
    "/ufc/fighter/jon-jones?x=1",
    "/ufc/fighter/jon-jones#x",
    "/../../etc/passwd",
    "/ufc/fighterXjon-jones",
    "weight-classes",
    "javascript:alert(1)",
    "",
  ])("rejects %s with a reason, never silently drops it", (bad) => {
    const result = parsePurgeInput(bad);
    if (bad.trim() === "") {
      expect(result).toEqual({ paths: [], tags: [], rejected: [] });
      return;
    }
    expect(result.paths).toEqual([]);
    expect(result.tags).toEqual([]);
    expect(result.rejected).toEqual([{ value: bad.trim(), reason: "unknown-shape" }]);
  });

  it("splits on newlines and commas, trims, drops blanks, is case-sensitive for slugs", () => {
    const { paths, tags } = parsePurgeInput("\n /ufc/fighter/jon-jones ,\nfighters\n\n,events");
    expect(paths).toEqual(["/ufc/fighter/jon-jones"]);
    expect(tags).toEqual(["fighters", "events"]);
  });

  it("caps the accepted total and rejects the rest as 'too-many'", () => {
    const many = Array.from({ length: PURGE_MAX_ITEMS + 5 }, (_, i) => `fighter:f${i}`).join("\n");
    const { paths, tags, rejected } = parsePurgeInput(many);
    expect(paths.length + tags.length).toBe(PURGE_MAX_ITEMS);
    expect(rejected).toHaveLength(5);
    expect(rejected.every((r) => r.reason === "too-many")).toBe(true);
  });

  it("handles undefined/null input", () => {
    expect(parsePurgeInput(undefined)).toEqual({ paths: [], tags: [], rejected: [] });
    expect(parsePurgeInput(null)).toEqual({ paths: [], tags: [], rejected: [] });
  });

  it("never classifies a path containing '..' or a scheme as accepted", () => {
    const { paths, tags } = parsePurgeInput("/ufc/fighter/../../x\nhttp://x/ufc/fighter/y");
    expect(paths).toEqual([]);
    expect(tags).toEqual([]);
  });
});
