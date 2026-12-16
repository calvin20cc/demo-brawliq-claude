import { describe, expect, it } from "vitest";

import { LANDING_SECTIONS } from "./events";
import { sectionForPath } from "./section";

describe("sectionForPath", () => {
  it.each([
    ["/", "home"],
    ["/home", "home"],
    ["/ufc/fighter/jon-jones", "fighter"],
    ["/ufc/fighter", "fighter"],
    ["/ufc/fight/ufc-300/a-vs-b", "fight"],
    ["/ufc/event/ufc-300", "event"],
    ["/ufc/calibration", "calibration"],
    ["/compare", "compare"],
    ["/search", "search"],
    ["/privacy", "other"],
    ["/account/delete", "other"],
    ["/follows", "other"],
    ["", "home"],
    [null, "home"],
  ] as const)("%s → %s", (path, section) => {
    expect(sectionForPath(path)).toBe(section);
  });

  it("never returns anything outside the closed set, whatever the path", () => {
    for (const p of ["/x/y/z", "/%00", "/ufc/fighter/<script>", "//", "/a?b=c"]) {
      expect(LANDING_SECTIONS).toContain(sectionForPath(p));
    }
  });

  it("ignores a query string", () => {
    expect(sectionForPath("/ufc/fighter/jon-jones?x=1")).toBe("fighter");
  });
});
