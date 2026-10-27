import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockSignOut, mockRevalidatePath, mockRedirect } = vi.hoisted(() => ({
  mockSignOut: vi.fn(),
  mockRevalidatePath: vi.fn(),
  mockRedirect: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/app/lib/auth/server", () => ({
  createClient: vi.fn(async () => ({ auth: { signOut: mockSignOut } })),
}));
vi.mock("next/cache", () => ({ revalidatePath: mockRevalidatePath }));
vi.mock("next/navigation", () => ({ redirect: mockRedirect }));

import { signOut } from "./auth";

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  mockSignOut.mockResolvedValue({ error: null });
});

describe("signOut", () => {
  it("signs out, revalidates the layout and redirects to /", async () => {
    await signOut();
    expect(mockSignOut).toHaveBeenCalledTimes(1);
    expect(mockRevalidatePath).toHaveBeenCalledWith("/", "layout");
    expect(mockRedirect).toHaveBeenCalledWith("/");
  });

  it("still revalidates and redirects when Supabase returns an error", async () => {
    mockSignOut.mockResolvedValue({ error: new Error("network") });
    await signOut();
    expect(console.error).toHaveBeenCalled();
    expect(mockRevalidatePath).toHaveBeenCalledWith("/", "layout");
    expect(mockRedirect).toHaveBeenCalledWith("/");
  });

  it("still revalidates and redirects when signOut throws", async () => {
    mockSignOut.mockRejectedValue(new Error("boom"));
    await signOut();
    expect(mockRedirect).toHaveBeenCalledWith("/");
  });
});
