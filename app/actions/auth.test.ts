import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockSignOut, mockRevalidatePath, mockRedirect, mockCookieStore } = vi.hoisted(() => ({
  mockSignOut: vi.fn(),
  mockRevalidatePath: vi.fn(),
  mockRedirect: vi.fn(),
  mockCookieStore: { getAll: vi.fn(), delete: vi.fn() },
}));

vi.mock("server-only", () => ({}));
vi.mock("@/app/lib/auth/server", () => ({
  createClient: vi.fn(async () => ({ auth: { signOut: mockSignOut } })),
}));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));
vi.mock("next/navigation", () => ({ redirect: mockRedirect }));
vi.mock("next/headers", () => ({ cookies: vi.fn(async () => mockCookieStore) }));

import { signOut } from "./auth";

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  mockSignOut.mockResolvedValue({ error: null });
  mockCookieStore.getAll.mockReturnValue([
    { name: "sb-abc-auth-token", value: "x" },
    { name: "sb-abc-auth-token.1", value: "y" },
    { name: "theme", value: "dark" },
  ]);
});

describe("signOut", () => {
  it("signs out this browser only (scope local), revalidates the layout and redirects to /", async () => {
    await signOut();
    expect(mockSignOut).toHaveBeenCalledWith({ scope: "local" });
    expect(mockRevalidatePath).toHaveBeenCalledWith("/", "layout");
    expect(mockRedirect).toHaveBeenCalledWith("/");
  });

  it("does not touch cookies directly when signOut succeeds", async () => {
    await signOut();
    expect(mockCookieStore.delete).not.toHaveBeenCalled();
  });

  it("clears the sb-* cookies (only) when Supabase returns an error, then still redirects", async () => {
    mockSignOut.mockResolvedValue({ error: new Error("network") });
    await signOut();
    expect(console.error).toHaveBeenCalled();
    expect(mockCookieStore.delete).toHaveBeenCalledTimes(2);
    expect(mockCookieStore.delete).toHaveBeenCalledWith("sb-abc-auth-token");
    expect(mockCookieStore.delete).toHaveBeenCalledWith("sb-abc-auth-token.1");
    expect(mockRevalidatePath).toHaveBeenCalledWith("/", "layout");
    expect(mockRedirect).toHaveBeenCalledWith("/");
  });

  it("clears the sb-* cookies when signOut throws, then still redirects", async () => {
    mockSignOut.mockRejectedValue(new Error("boom"));
    await signOut();
    expect(mockCookieStore.delete).toHaveBeenCalledWith("sb-abc-auth-token");
    expect(mockRedirect).toHaveBeenCalledWith("/");
  });

  it("still redirects if clearing cookies itself fails", async () => {
    mockSignOut.mockRejectedValue(new Error("boom"));
    mockCookieStore.getAll.mockImplementation(() => {
      throw new Error("read-only cookies");
    });
    await signOut();
    expect(mockRedirect).toHaveBeenCalledWith("/");
  });
});
