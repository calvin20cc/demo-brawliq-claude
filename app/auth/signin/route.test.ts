// @vitest-environment node
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockSignInWithOAuth } = vi.hoisted(() => ({ mockSignInWithOAuth: vi.fn() }));

vi.mock("server-only", () => ({}));
vi.mock("@/app/lib/auth/server", () => ({
  createClient: vi.fn(async () => ({ auth: { signInWithOAuth: mockSignInWithOAuth } })),
}));

import { DEFAULT_POST_SIGNIN_PATH } from "@/app/lib/auth/paths";

import { GET } from "./route";

function call(path: string) {
  return GET(new NextRequest(`http://localhost:3000${path}`));
}

beforeEach(() => {
  vi.clearAllMocks();
  delete process.env.NEXT_PUBLIC_SITE_URL;
  mockSignInWithOAuth.mockResolvedValue({
    data: { url: "https://accounts.google.com/o/oauth2/auth?x=1" },
    error: null,
  });
});

describe("GET /auth/signin", () => {
  it("starts Google OAuth and redirects to the provider URL", async () => {
    const res = await call("/auth/signin?next=/ufc/fighter/jon-jones");
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("https://accounts.google.com/o/oauth2/auth?x=1");
    expect(mockSignInWithOAuth).toHaveBeenCalledWith({
      provider: "google",
      options: {
        redirectTo: `http://localhost:3000/auth/callback?next=${encodeURIComponent("/ufc/fighter/jon-jones")}`,
      },
    });
  });

  it("prefers NEXT_PUBLIC_SITE_URL for the callback origin", async () => {
    process.env.NEXT_PUBLIC_SITE_URL = "https://brawliq.com/";
    await call("/auth/signin?next=/home");
    expect(mockSignInWithOAuth.mock.calls[0]![0].options.redirectTo).toBe(
      `https://brawliq.com/auth/callback?next=${encodeURIComponent("/home")}`
    );
  });

  it.each(["//evil.com", "https://evil.com", "/\\evil.com"])(
    "sanitises hostile next=%s to the default path",
    async (hostile) => {
      await call(`/auth/signin?next=${encodeURIComponent(hostile)}`);
      expect(mockSignInWithOAuth.mock.calls[0]![0].options.redirectTo).toBe(
        `http://localhost:3000/auth/callback?next=${encodeURIComponent(DEFAULT_POST_SIGNIN_PATH)}`
      );
    }
  );

  it("defaults next when absent", async () => {
    await call("/auth/signin");
    expect(mockSignInWithOAuth.mock.calls[0]![0].options.redirectTo).toContain("next=%2F");
  });

  it("redirects to /?auth_error=1 when Supabase returns an error", async () => {
    mockSignInWithOAuth.mockResolvedValue({ data: { url: null }, error: new Error("boom") });
    const res = await call("/auth/signin");
    expect(res.headers.get("location")).toBe("http://localhost:3000/?auth_error=1");
  });

  it("redirects to /?auth_error=1 when no URL comes back", async () => {
    mockSignInWithOAuth.mockResolvedValue({ data: {}, error: null });
    const res = await call("/auth/signin");
    expect(res.headers.get("location")).toBe("http://localhost:3000/?auth_error=1");
  });

  it("redirects to /?auth_error=1 (not a 500) when signInWithOAuth throws", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mockSignInWithOAuth.mockRejectedValue(new Error("network"));
    const res = await call("/auth/signin");
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("http://localhost:3000/?auth_error=1");
  });

  it("marks every response private, no-store", async () => {
    const ok = await call("/auth/signin");
    expect(ok.headers.get("cache-control")).toBe("private, no-store");
    mockSignInWithOAuth.mockResolvedValue({ data: {}, error: null });
    vi.spyOn(console, "error").mockImplementation(() => {});
    const failed = await call("/auth/signin");
    expect(failed.headers.get("cache-control")).toBe("private, no-store");
  });

  it("does not bounce back into /auth/* via next", async () => {
    await call(`/auth/signin?next=${encodeURIComponent("/auth/signin")}`);
    expect(mockSignInWithOAuth.mock.calls[0]![0].options.redirectTo).toBe(
      `http://localhost:3000/auth/callback?next=${encodeURIComponent(DEFAULT_POST_SIGNIN_PATH)}`
    );
  });
});
