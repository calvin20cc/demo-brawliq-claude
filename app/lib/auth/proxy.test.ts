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
