// @vitest-environment node
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockGetClaims, mockCreateServerClient } = vi.hoisted(() => ({
  mockGetClaims: vi.fn(),
  mockCreateServerClient: vi.fn(),
}));

vi.mock("@supabase/ssr", () => ({
  createServerClient: mockCreateServerClient,
}));

import { updateSession } from "./proxy";
import { config as proxyConfig } from "../../../proxy";

interface Adapter {
  cookieOptions: Record<string, unknown>;
  cookies: {
    getAll(): Array<{ name: string; value: string }>;
    setAll(
      cookies: Array<{ name: string; value: string; options: Record<string, unknown> }>,
      headers: Record<string, string>
    ): void;
  };
}

function adapter(): Adapter {
  return mockCreateServerClient.mock.calls[0]![2] as Adapter;
}

function req(path: string, cookie?: string) {
  return new NextRequest(`http://localhost:3000${path}`, {
    headers: cookie ? { cookie } : undefined,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_test";
  mockGetClaims.mockResolvedValue({ data: { claims: { sub: "user-1" } }, error: null });
  mockCreateServerClient.mockReturnValue({ auth: { getClaims: mockGetClaims } });
});

describe("updateSession", () => {
  it("creates a server client with the URL, publishable key and secure cookie options", async () => {
    await updateSession(req("/"));
    expect(mockCreateServerClient).toHaveBeenCalledWith(
      "https://example.supabase.co",
      "sb_publishable_test",
      expect.objectContaining({
        cookieOptions: expect.objectContaining({ httpOnly: true, sameSite: "lax", path: "/" }),
      })
    );
  });

  it("reads cookies from the incoming request", async () => {
    await updateSession(req("/", "sb-x-auth-token=abc"));
    expect(adapter().cookies.getAll()).toEqual([{ name: "sb-x-auth-token", value: "abc" }]);
  });

  it("validates with getClaims, not getSession", async () => {
    await updateSession(req("/"));
    expect(mockGetClaims).toHaveBeenCalledTimes(1);
  });

  it("lets public routes through for signed-out visitors", async () => {
    mockGetClaims.mockResolvedValue({ data: null, error: null });
    const res = await updateSession(req("/ufc/fighter/jon-jones"));
    expect(res.status).toBe(200);
    expect(res.headers.get("location")).toBeNull();
  });

  it("redirects a signed-out visitor on a protected route to /auth/signin with next", async () => {
    mockGetClaims.mockResolvedValue({ data: null, error: null });
    const res = await updateSession(req("/account/delete?x=1"));
    expect(res.status).toBe(307);
    const location = new URL(res.headers.get("location")!);
    expect(location.pathname).toBe("/auth/signin");
    expect(location.searchParams.get("next")).toBe("/account/delete?x=1");
  });

  it("lets a signed-in user through on a protected route", async () => {
    const res = await updateSession(req("/home"));
    expect(res.status).toBe(200);
    expect(res.headers.get("location")).toBeNull();
  });

  it("writes refreshed cookies to the response and the request, and applies cache headers", async () => {
    mockCreateServerClient.mockReturnValue({
      auth: {
        getClaims: async () => {
          adapter().cookies.setAll(
            [{ name: "sb-x-auth-token", value: "fresh", options: { httpOnly: true } }],
            { "Cache-Control": "private, no-store" }
          );
          return { data: { claims: { sub: "u" } }, error: null };
        },
      },
    });
    const req2 = req("/");
    const captured = await updateSession(req2);
    expect(captured.cookies.get("sb-x-auth-token")?.value).toBe("fresh");
    expect(req2.cookies.get("sb-x-auth-token")?.value).toBe("fresh");
    expect(captured.headers.get("cache-control")).toBe("private, no-store");
  });

  it("carries refreshed cookies onto the sign-in redirect", async () => {
    mockCreateServerClient.mockReturnValue({
      auth: {
        getClaims: async () => {
          adapter().cookies.setAll(
            [{ name: "sb-x-auth-token", value: "", options: { maxAge: 0 } }],
            {
              "Cache-Control": "private, no-store",
            }
          );
          return { data: null, error: null };
        },
      },
    });
    const res = await updateSession(req("/home"));
    expect(res.status).toBe(307);
    expect(res.cookies.get("sb-x-auth-token")).toBeDefined();
    expect(res.headers.get("cache-control")).toBe("private, no-store");
  });
});

describe("updateSession — resilience", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("treats a getClaims() throw as signed-out: public pages still render", async () => {
    mockGetClaims.mockRejectedValue(new Error("JWKS unreachable"));
    const res = await updateSession(req("/ufc/fighter/x"));
    expect(res.status).toBe(200);
    expect(console.error).toHaveBeenCalled();
  });

  it("fails closed on a protected route when getClaims() throws", async () => {
    mockGetClaims.mockRejectedValue(new Error("JWKS unreachable"));
    const res = await updateSession(req("/home"));
    expect(res.status).toBe(307);
    expect(new URL(res.headers.get("location")!).pathname).toBe("/auth/signin");
  });

  it("survives createServerClient throwing (missing env)", async () => {
    mockCreateServerClient.mockImplementation(() => {
      throw new Error("Missing Supabase URL");
    });
    const res = await updateSession(req("/"));
    expect(res.status).toBe(200);
  });

  it("uses 303 (not 307) when a non-GET hits a protected route", async () => {
    mockGetClaims.mockResolvedValue({ data: null, error: null });
    const res = await updateSession(
      new NextRequest("http://localhost:3000/account/delete", { method: "POST" })
    );
    expect(res.status).toBe(303);
  });

  it("matches percent-encoded protected paths", async () => {
    mockGetClaims.mockResolvedValue({ data: null, error: null });
    const res = await updateSession(req("/%68ome"));
    expect(res.status).toBe(307);
  });

  it("keeps cookies/headers from earlier setAll calls when setAll runs twice", async () => {
    mockCreateServerClient.mockReturnValue({
      auth: {
        getClaims: async () => {
          adapter().cookies.setAll([{ name: "a", value: "1", options: {} }], { "X-One": "1" });
          adapter().cookies.setAll([{ name: "b", value: "2", options: {} }], { "X-Two": "2" });
          return { data: { claims: { sub: "u" } }, error: null };
        },
      },
    });
    const res = await updateSession(req("/"));
    expect(res.cookies.get("a")?.value).toBe("1");
    expect(res.cookies.get("b")?.value).toBe("2");
    expect(res.headers.get("x-one")).toBe("1");
    expect(res.headers.get("x-two")).toBe("2");
  });
});

describe("proxy config.matcher", () => {
  // Next compiles each matcher entry as an anchored path pattern; the negative-lookahead form
  // used here is also valid as a plain regex, so test it as one.
  const matcher = new RegExp(`^${proxyConfig.matcher[0]}$`);

  it.each([
    "/",
    "/home",
    "/account/delete",
    "/ufc/fighter/jon-jones",
    "/auth/signin",
    "/compare/ufc/a/b",
  ])("runs on page route %s", (p) => expect(matcher.test(p)).toBe(true));

  it.each([
    "/api/revalidate",
    "/api/search/suggestions",
    "/_next/static/chunks/app.js",
    "/_next/image",
    "/favicon.ico",
    "/robots.txt",
    "/sitemap.xml",
    "/logo.svg",
    "/fonts/inter.woff2",
    "/manifest.webmanifest",
  ])("skips %s", (p) => expect(matcher.test(p)).toBe(false));
});

describe("updateSession — admin gate (Story 6.1)", () => {
  const adminClaims = { sub: "u", role: "authenticated", app_metadata: { role: "admin" } };

  function expectHomeRedirect(res: Response, status = 307) {
    expect(res.status).toBe(status);
    const location = new URL(res.headers.get("location")!);
    expect(location.pathname).toBe("/");
    expect(location.search).toBe("");
    expect(res.headers.get("cache-control")).toBe("private, no-store");
  }

  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("sends a signed-out visitor to / — never to /auth/signin (no existence leak)", async () => {
    mockGetClaims.mockResolvedValue({ data: null, error: null });
    expectHomeRedirect(await updateSession(req("/admin")));
  });

  it("sends a signed-in non-admin to /", async () => {
    expectHomeRedirect(await updateSession(req("/admin/ingest")));
  });

  it("lets an admin through", async () => {
    mockGetClaims.mockResolvedValue({ data: { claims: adminClaims }, error: null });
    const res = await updateSession(req("/admin/ingest"));
    expect(res.status).toBe(200);
    expect(res.headers.get("location")).toBeNull();
  });

  it("does not trust user_metadata.role", async () => {
    mockGetClaims.mockResolvedValue({
      data: { claims: { sub: "u", user_metadata: { role: "admin" } } },
      error: null,
    });
    expectHomeRedirect(await updateSession(req("/admin")));
  });

  it("does not trust a top-level role claim", async () => {
    mockGetClaims.mockResolvedValue({ data: { claims: { sub: "u", role: "admin" } }, error: null });
    expectHomeRedirect(await updateSession(req("/admin")));
  });

  it("fails closed when getClaims throws", async () => {
    mockGetClaims.mockRejectedValue(new Error("JWKS unreachable"));
    expectHomeRedirect(await updateSession(req("/admin")));
  });

  it("uses 303 for a non-GET so the retry is a GET", async () => {
    const res = await updateSession(
      new NextRequest("http://localhost:3000/admin/x", { method: "POST" })
    );
    expectHomeRedirect(res, 303);
  });

  it.each(["/admin/", "/admin/a/b/c", "/%61dmin", "//admin", "/admin//x"])(
    "gates the path variant %s",
    async (p) => {
      expectHomeRedirect(await updateSession(req(p)));
    }
  );

  it("does not gate /administrator", async () => {
    const res = await updateSession(req("/administrator"));
    expect(res.status).toBe(200);
  });

  it("leaves the protected-path rule unchanged (sign-in redirect with next)", async () => {
    mockGetClaims.mockResolvedValue({ data: null, error: null });
    const res = await updateSession(req("/home"));
    expect(new URL(res.headers.get("location")!).pathname).toBe("/auth/signin");
  });

  it("logs WHY a signed-in user was bounced (stale token), without logging claims", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await updateSession(req("/admin"));
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]![0])).toMatch(/no admin claim/);
    expect(JSON.stringify(warn.mock.calls)).not.toContain("user-1");
  });

  it("logs a getClaims error (it does not throw) as its own reason", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    mockGetClaims.mockResolvedValue({ data: null, error: new Error("jwks") });
    await updateSession(req("/admin"));
    expect(String(warn.mock.calls[0]![0])).toMatch(/getClaims returned an error/);
  });

  it("does not warn for a signed-out visitor (that is just a normal bounce)", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    mockGetClaims.mockResolvedValue({ data: null, error: null });
    await updateSession(req("/admin"));
    expect(warn).not.toHaveBeenCalled();
  });

  it("marks an admin's /admin response private, no-store", async () => {
    mockGetClaims.mockResolvedValue({ data: { claims: adminClaims }, error: null });
    const res = await updateSession(req("/admin/x"));
    expect(res.headers.get("cache-control")).toBe("private, no-store");
  });

  it("does not touch Cache-Control on non-admin paths", async () => {
    const res = await updateSession(req("/ufc/fighter/x"));
    expect(res.headers.get("cache-control")).toBeNull();
  });

  it("carries refreshed cookies and headers onto the admin redirect", async () => {
    mockCreateServerClient.mockReturnValue({
      auth: {
        getClaims: async () => {
          adapter().cookies.setAll(
            [{ name: "sb-x-auth-token", value: "fresh", options: { httpOnly: true } }],
            { "X-Test": "1" }
          );
          return { data: { claims: { sub: "u" } }, error: null };
        },
      },
    });
    const res = await updateSession(req("/admin"));
    expect(res.status).toBe(307);
    expect(res.cookies.get("sb-x-auth-token")?.value).toBe("fresh");
    expect(res.headers.get("x-test")).toBe("1");
  });
});
