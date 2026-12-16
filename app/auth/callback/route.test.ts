// @vitest-environment node
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockExchange } = vi.hoisted(() => ({ mockExchange: vi.fn() }));

vi.mock("server-only", () => ({}));
vi.mock("@/app/lib/auth/server", () => ({
  createClient: vi.fn(async () => ({ auth: { exchangeCodeForSession: mockExchange } })),
}));

import { DEFAULT_POST_SIGNIN_PATH } from "@/app/lib/auth/paths";

import { GET } from "./route";

function call(query: string) {
  return GET(new NextRequest(`http://localhost:3000/auth/callback${query}`));
}

beforeEach(() => {
  vi.clearAllMocks();
  delete process.env.NEXT_PUBLIC_SITE_URL;
  mockExchange.mockResolvedValue({ data: {}, error: null });
});

describe("GET /auth/callback", () => {
  it("exchanges the code and redirects to the validated next path", async () => {
    const res = await call("?code=abc&next=/ufc/fighter/jon-jones");
    expect(mockExchange).toHaveBeenCalledWith("abc");
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("http://localhost:3000/ufc/fighter/jon-jones");
  });

  describe("account_created flag (Story 5.10)", () => {
    const user = (created: string, signedIn: string) => ({
      data: { user: { created_at: created, last_sign_in_at: signedIn } },
      error: null,
    });

    it("adds account_created=1 when the sign-in created the account, keeping next and its query", async () => {
      mockExchange.mockResolvedValue(user("2026-12-15T10:00:00Z", "2026-12-15T10:00:01Z"));
      const res = await call("?code=abc&next=%2Fufc%2Ffighter%2Fjon-jones%3Ftab%3Dstats");
      expect(res.headers.get("location")).toBe(
        "http://localhost:3000/ufc/fighter/jon-jones?tab=stats&account_created=1"
      );
    });

    it("does not add it for a returning user", async () => {
      mockExchange.mockResolvedValue(user("2026-01-01T10:00:00Z", "2026-12-15T10:00:00Z"));
      const res = await call("?code=abc&next=/home");
      expect(res.headers.get("location")).toBe("http://localhost:3000/home");
    });

    it("does not add it when the user data is missing or unparseable", async () => {
      mockExchange.mockResolvedValue({ data: {}, error: null });
      expect((await call("?code=abc&next=/home")).headers.get("location")).toBe(
        "http://localhost:3000/home"
      );
      mockExchange.mockResolvedValue(user("nope", "also-nope"));
      expect((await call("?code=abc&next=/home")).headers.get("location")).toBe(
        "http://localhost:3000/home"
      );
    });

    it("never adds it to a failure redirect", async () => {
      mockExchange.mockResolvedValue({
        ...user("2026-12-15T10:00:00Z", "2026-12-15T10:00:01Z"),
        error: new Error("x"),
      });
      const res = await call("?code=abc");
      expect(res.headers.get("location")).toBe("http://localhost:3000/?auth_error=1");
    });
  });

  it("falls back to the default path when next is missing", async () => {
    const res = await call("?code=abc");
    expect(res.headers.get("location")).toBe(`http://localhost:3000${DEFAULT_POST_SIGNIN_PATH}`);
  });

  it.each(["//evil.com", "https://evil.com", "/%2F%2Fevil.com", "javascript:alert(1)"])(
    "never redirects off-origin for hostile next=%s",
    async (hostile) => {
      const res = await call(`?code=abc&next=${encodeURIComponent(hostile)}`);
      expect(res.headers.get("location")).toBe(`http://localhost:3000${DEFAULT_POST_SIGNIN_PATH}`);
    }
  );

  it("redirects to /?auth_error=1 when code is missing", async () => {
    const res = await call("?next=/home");
    expect(mockExchange).not.toHaveBeenCalled();
    expect(res.headers.get("location")).toBe("http://localhost:3000/?auth_error=1");
  });

  it("redirects to /?auth_error=1 when the provider returned an error (user cancelled)", async () => {
    const res = await call("?error=access_denied&code=abc");
    expect(mockExchange).not.toHaveBeenCalled();
    expect(res.headers.get("location")).toBe("http://localhost:3000/?auth_error=1");
  });

  it("redirects to /?auth_error=1 when the code exchange fails", async () => {
    mockExchange.mockResolvedValue({ data: {}, error: new Error("bad verifier") });
    const res = await call("?code=abc&next=/home");
    expect(res.headers.get("location")).toBe("http://localhost:3000/?auth_error=1");
  });

  it("uses NEXT_PUBLIC_SITE_URL as the redirect origin when set", async () => {
    process.env.NEXT_PUBLIC_SITE_URL = "https://brawliq.com";
    const res = await call("?code=abc&next=/home");
    expect(res.headers.get("location")).toBe("https://brawliq.com/home");
  });

  it("redirects to /?auth_error=1 (not a 500) when exchangeCodeForSession throws", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mockExchange.mockRejectedValue(new Error("network"));
    const res = await call("?code=abc&next=/home");
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("http://localhost:3000/?auth_error=1");
  });

  it("marks success and failure redirects private, no-store", async () => {
    const ok = await call("?code=abc");
    expect(ok.headers.get("cache-control")).toBe("private, no-store");
    const failed = await call("?next=/home");
    expect(failed.headers.get("cache-control")).toBe("private, no-store");
  });

  it("never redirects into /auth/* after sign-in", async () => {
    const res = await call(`?code=abc&next=${encodeURIComponent("/auth/signin")}`);
    expect(res.headers.get("location")).toBe(`http://localhost:3000${DEFAULT_POST_SIGNIN_PATH}`);
  });
});
