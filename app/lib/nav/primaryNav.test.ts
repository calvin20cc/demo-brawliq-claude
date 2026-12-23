import { describe, expect, it } from "vitest";

import { PRIMARY_NAV, getActiveNavKey } from "./primaryNav";

describe("PRIMARY_NAV", () => {
  it("lists Home, Explore, Follows, Account in that order with the agreed destinations", () => {
    expect(PRIMARY_NAV.map((i) => [i.key, i.label, i.href])).toEqual([
      ["home", "Home", "/home"],
      ["explore", "Explore", "/ufc/fighter"],
      ["follows", "Follows", "/follows"],
      ["account", "Account", "/account"],
    ]);
  });
});

describe("getActiveNavKey", () => {
  it.each([
    ["/home", "home"],
    ["/home/", "home"],
    ["/follows", "follows"],
    ["/account", "account"],
    ["/account/data-export", "account"],
    ["/account/delete", "account"],
    ["/", "explore"],
    ["/ufc/fighter", "explore"],
    ["/ufc/fighter/jon-jones", "explore"],
    ["/ufc/event/ufc-300", "explore"],
    ["/ufc/fight/ufc-300/a-vs-b", "explore"],
    ["/ufc/calibration", "explore"],
    ["/ufc/rankings", "explore"],
    ["/ufc/rankings/", "explore"],
    ["/ufc/event/", "explore"],
    ["/compare/ufc/a/b", "explore"],
    ["/search", "explore"],
  ])("%s → %s", (path, key) => {
    expect(getActiveNavKey(path)).toBe(key);
  });

  it.each([
    ["/auth/signin"],
    ["/auth/callback"],
    ["/some-404-page"],
    ["/ufc"],
    ["/ufc/home"],
    ["/styleguide"],
    ["/api/revalidate"],
  ])("%s belongs to no tab (null — no false aria-current)", (path) => {
    expect(getActiveNavKey(path)).toBeNull();
  });

  it.each([["/homepage"], ["/home-foo"], ["/follows-foo"], ["/accounts"]])(
    "%s is NOT a tab prefix match",
    (path) => {
      expect(getActiveNavKey(path)).toBeNull();
    }
  );

  it("normalises encoded and repeated-slash variants like the router does", () => {
    expect(getActiveNavKey("/%68ome")).toBe("home");
    expect(getActiveNavKey("//home")).toBe("home");
    expect(getActiveNavKey("/account//data-export")).toBe("account");
  });

  it("tolerates malformed percent-encoding", () => {
    expect(getActiveNavKey("/%E0%A4%A")).toBeNull();
  });
});
