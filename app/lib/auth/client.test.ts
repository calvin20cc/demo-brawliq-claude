import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockCreateBrowserClient } = vi.hoisted(() => ({
  mockCreateBrowserClient: vi.fn(() => ({ __client: "browser" })),
}));
vi.mock("@supabase/ssr", () => ({
  createBrowserClient: mockCreateBrowserClient,
}));

import { createClient } from "./client";

describe("createClient (browser)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_test";
  });

  it("calls createBrowserClient with the configured URL and publishable key", () => {
    createClient();
    expect(mockCreateBrowserClient).toHaveBeenCalledWith(
      "https://example.supabase.co",
      "sb_publishable_test"
    );
  });

  it("returns the client created by createBrowserClient", () => {
    const result = createClient();
    expect(result).toEqual({ __client: "browser" });
  });
});
