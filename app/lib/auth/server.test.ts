import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockCookieStore, mockCreateServerClient } = vi.hoisted(() => ({
  mockCookieStore: {
    getAll: vi.fn(),
    set: vi.fn(),
  },
  mockCreateServerClient: vi.fn(() => ({ __client: "server" })),
}));

vi.mock("server-only", () => ({}));

vi.mock("next/headers", () => ({
  cookies: vi.fn(() => Promise.resolve(mockCookieStore)),
}));

vi.mock("@supabase/ssr", () => ({
  createServerClient: mockCreateServerClient,
}));

import { createClient } from "./server";

interface CookieAdapterOptions {
  cookieOptions?: Record<string, unknown>;
  cookies: {
    getAll(): Array<{ name: string; value: string }>;
    setAll(cookiesToSet: Array<{ name: string; value: string; options: object }>): void;
  };
}

function getCookieAdapterOptions(): CookieAdapterOptions {
  const call = mockCreateServerClient.mock.calls[0] as unknown as [
    string,
    string,
    CookieAdapterOptions,
  ];
  return call[2];
}

describe("createClient (server)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCookieStore.getAll.mockReset();
    mockCookieStore.set.mockReset();
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_test";
  });

  it("calls createServerClient with the configured URL and publishable key", async () => {
    await createClient();
    expect(mockCreateServerClient).toHaveBeenCalledWith(
      "https://example.supabase.co",
      "sb_publishable_test",
      expect.objectContaining({ cookies: expect.any(Object) })
    );
  });

  it("passes HttpOnly / SameSite=Lax / path=/ session cookie options (NFR-S3)", async () => {
    await createClient();
    expect(getCookieAdapterOptions()).toMatchObject({
      cookieOptions: { httpOnly: true, sameSite: "lax", path: "/" },
    });
  });

  it("cookies.getAll() delegates to the Next.js cookie store", async () => {
    mockCookieStore.getAll.mockReturnValue([{ name: "a", value: "1" }]);
    await createClient();
    const options = getCookieAdapterOptions();
    expect(options.cookies.getAll()).toEqual([{ name: "a", value: "1" }]);
  });

  it("cookies.setAll() calls cookieStore.set once per cookie with its name/value/options", async () => {
    await createClient();
    const options = getCookieAdapterOptions();
    options.cookies.setAll([
      { name: "a", value: "1", options: {} },
      { name: "b", value: "2", options: { path: "/" } },
    ]);
    expect(mockCookieStore.set).toHaveBeenCalledTimes(2);
    expect(mockCookieStore.set).toHaveBeenCalledWith("a", "1", {});
    expect(mockCookieStore.set).toHaveBeenCalledWith("b", "2", { path: "/" });
  });

  it("cookies.setAll() swallows an error from cookieStore.set without throwing (Server Component case)", async () => {
    mockCookieStore.set.mockImplementationOnce(() => {
      throw new Error("Server Component cannot set cookies");
    });
    await createClient();
    const options = getCookieAdapterOptions();
    expect(() => options.cookies.setAll([{ name: "a", value: "1", options: {} }])).not.toThrow();
  });

  it("returns the client created by createServerClient", async () => {
    const result = await createClient();
    expect(result).toEqual({ __client: "server" });
  });
});
