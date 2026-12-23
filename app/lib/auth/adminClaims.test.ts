import { describe, expect, it } from "vitest";
import { isAdminClaims } from "./adminClaims";

describe("isAdminClaims", () => {
  it("is true only for app_metadata.role === 'admin'", () => {
    expect(isAdminClaims({ sub: "u", app_metadata: { role: "admin" } })).toBe(true);
  });

  it.each([
    ["undefined", undefined],
    ["null", null],
    ["a string", "admin"],
    ["empty claims", {}],
    ["authenticated user", { role: "authenticated", app_metadata: { provider: "google" } }],
    ["different case", { app_metadata: { role: "Admin" } }],
    ["an array", { app_metadata: { role: ["admin"] } }],
    ["a boolean", { app_metadata: { role: true } }],
    ["app_metadata as a string", { app_metadata: "admin" }],
    ["app_metadata null", { app_metadata: null }],
    ["user_metadata (user-writable!)", { user_metadata: { role: "admin" } }],
    ["top-level role (reserved Postgres role)", { role: "admin" }],
  ])("is false for %s", (_label, claims) => {
    expect(isAdminClaims(claims)).toBe(false);
  });
});
