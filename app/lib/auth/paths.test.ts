import { describe, expect, it } from "vitest";
import { afterEach } from "vitest";
import {
  DEFAULT_POST_SIGNIN_PATH,
  isAdminPath,
  isProtectedPath,
  normalizePathname,
  safeNextPath,
  siteOrigin,
} from "./paths";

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

describe("normalizePathname", () => {
  it.each([
    ["/home", "/home"],
    ["/home/", "/home"],
    ["//home", "/home"],
    ["/%68ome", "/home"],
    ["/", "/"],
    ["/a//b///", "/a/b"],
    ["/%E0%A4%A", "/%E0%A4%A"],
  ])("%s → %s", (input, out) => {
    expect(normalizePathname(input)).toBe(out);
  });
});

describe("isProtectedPath", () => {
  it.each([
    "/home",
    "/home/",
    "/follows",
    "/follows/",
    "/account",
    "/account/delete",
    "/account/data-export",
  ])("protects %s", (p) => expect(isProtectedPath(p)).toBe(true));

  it.each([
    "/",
    "/ufc/fighter/x",
    "/homepage",
    "/follows-foo",
    "/accounts",
    "/compare/ufc/a/b",
    "/auth/signin",
  ])("does not protect %s", (p) => expect(isProtectedPath(p)).toBe(false));
});

describe("safeNextPath — auth loop and control chars", () => {
  it.each(["/auth/signin", "/auth/callback?x=1", "/auth", "/auth?next=/"])(
    "rejects %s (would restart OAuth)",
    (p) => expect(safeNextPath(p)).toBe(DEFAULT_POST_SIGNIN_PATH)
  );

  it("rejects DEL (0x7f)", () => {
    expect(safeNextPath("/a\u007fb")).toBe(DEFAULT_POST_SIGNIN_PATH);
  });

  it("still accepts paths that merely start with 'auth' as a word", () => {
    expect(safeNextPath("/authors/x")).toBe("/authors/x");
  });
});

describe("isProtectedPath — encoded / odd paths", () => {
  it.each(["/%68ome", "/%61ccount/delete", "//home", "/account//x", "/home%2Fx"])(
    "protects %s",
    (p) => expect(isProtectedPath(p)).toBe(true)
  );

  it("does not throw on malformed percent-encoding", () => {
    expect(isProtectedPath("/%E0%A4%A")).toBe(false);
  });
});

describe("siteOrigin", () => {
  const original = process.env.NEXT_PUBLIC_SITE_URL;
  afterEach(() => {
    if (original === undefined) delete process.env.NEXT_PUBLIC_SITE_URL;
    else process.env.NEXT_PUBLIC_SITE_URL = original;
  });

  it("uses the request origin when unset", () => {
    delete process.env.NEXT_PUBLIC_SITE_URL;
    expect(siteOrigin("http://localhost:3000/auth/signin?x=1")).toBe("http://localhost:3000");
  });

  it("normalises a configured URL to its origin (strips trailing slash and path)", () => {
    process.env.NEXT_PUBLIC_SITE_URL = "https://brawliq.com/some/path/";
    expect(siteOrigin("http://localhost:3000/x")).toBe("https://brawliq.com");
  });

  it.each(["brawliq.com", "javascript:alert(1)", "ftp://brawliq.com", "   "])(
    "falls back to the request origin for invalid value %j",
    (bad) => {
      process.env.NEXT_PUBLIC_SITE_URL = bad;
      expect(siteOrigin("http://localhost:3000/x")).toBe("http://localhost:3000");
    }
  );
});

describe("isAdminPath", () => {
  it.each([
    "/admin",
    "/admin/",
    "/admin/ingest",
    "/admin/a/b/c",
    "/%61dmin",
    "//admin",
    "/admin//x",
  ])("matches %s", (p) => {
    expect(isAdminPath(p)).toBe(true);
  });

  it.each(["/", "/administrator", "/adminx", "/admins/x", "/home", "/ufc/admin", "/api/admin"])(
    "does not match %s",
    (p) => {
      expect(isAdminPath(p)).toBe(false);
    }
  );

  it.each(["/%61dmin/x%", "/%61dmin/%E0%A4%A", "/admin/%", "/%61dmin/ingest%"])(
    "still matches when another segment has malformed percent-encoding: %s",
    (p) => {
      expect(isAdminPath(p)).toBe(true);
    }
  );

  it("does not treat a different segment name as admin (`admin%` is not `admin`)", () => {
    expect(isAdminPath("/%61dmin%")).toBe(false);
  });

  it("is not a protected (sign-in redirect) path — that would reveal the route", () => {
    expect(isProtectedPath("/admin")).toBe(false);
  });
});

describe("normalizePathname — malformed escapes", () => {
  it("decodes the good segments even when one is malformed", () => {
    expect(normalizePathname("/%61dmin/x%")).toBe("/admin/x%");
    expect(normalizePathname("/%68ome/%E0%A4%A")).toBe("/home/%E0%A4%A");
  });

  it("applies to the protected-path rule too", () => {
    expect(isProtectedPath("/%68ome/x%")).toBe(true);
  });
});
