import { describe, expect, it } from "vitest";
import { DEFAULT_POST_SIGNIN_PATH, isProtectedPath, safeNextPath } from "./paths";

describe("safeNextPath", () => {
  it.each(["/", "/fighter/jon-jones", "/ufc/fighter/x?tab=stats&y=1", "/compare/ufc/a/b#section"])(
    "accepts same-origin relative path %s",
    (p) => {
      expect(safeNextPath(p)).toBe(p);
    }
  );

  it.each([
    ["//evil.com", "protocol-relative"],
    ["/\\evil.com", "backslash"],
    ["https://evil.com", "absolute URL"],
    ["http://evil.com/x", "absolute http URL"],
    ["javascript:alert(1)", "javascript scheme"],
    ["/%2F%2Fevil.com", "encoded protocol-relative"],
    ["/%5Cevil.com", "encoded backslash"],
    ["/%E0%A4%A", "malformed percent-encoding"],
    ["evil.com", "no leading slash"],
    ["", "empty"],
    ["/a\nb", "control character"],
    [`/${"a".repeat(3000)}`, "over-long"],
  ])("rejects %s (%s)", (p) => {
    expect(safeNextPath(p)).toBe(DEFAULT_POST_SIGNIN_PATH);
  });

  it("falls back for null/undefined", () => {
    expect(safeNextPath(null)).toBe(DEFAULT_POST_SIGNIN_PATH);
    expect(safeNextPath(undefined)).toBe(DEFAULT_POST_SIGNIN_PATH);
  });

  it("uses a custom fallback", () => {
    expect(safeNextPath("//evil.com", "/home")).toBe("/home");
  });
});

describe("isProtectedPath", () => {
  it.each(["/home", "/home/", "/account", "/account/delete", "/account/data-export"])(
    "protects %s",
    (p) => expect(isProtectedPath(p)).toBe(true)
  );

  it.each(["/", "/ufc/fighter/x", "/homepage", "/accounts", "/compare/ufc/a/b", "/auth/signin"])(
    "does not protect %s",
    (p) => expect(isProtectedPath(p)).toBe(false)
  );
});
