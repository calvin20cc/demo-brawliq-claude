// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockGetClaims } = vi.hoisted(() => ({ mockGetClaims: vi.fn() }));

vi.mock("server-only", () => ({}));
vi.mock("./server", () => ({
  createClient: vi.fn(async () => ({ auth: { getClaims: mockGetClaims } })),
}));

import { getCurrentUserId } from "./user";

const USER_ID = "123e4567-e89b-12d3-a456-426614174000";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("getCurrentUserId", () => {
  it("returns the verified `sub` claim", async () => {
    mockGetClaims.mockResolvedValue({ data: { claims: { sub: USER_ID } }, error: null });
    await expect(getCurrentUserId()).resolves.toBe(USER_ID);
  });

  it("uses getClaims (verified), not getSession", async () => {
    mockGetClaims.mockResolvedValue({ data: { claims: { sub: USER_ID } }, error: null });
    await getCurrentUserId();
    expect(mockGetClaims).toHaveBeenCalledTimes(1);
  });

  it("returns null when signed out", async () => {
    mockGetClaims.mockResolvedValue({ data: null, error: null });
    await expect(getCurrentUserId()).resolves.toBeNull();
  });

  it("returns null when claims have no sub", async () => {
    mockGetClaims.mockResolvedValue({ data: { claims: {} }, error: null });
    await expect(getCurrentUserId()).resolves.toBeNull();
  });

  it("returns null when sub is not a UUID", async () => {
    mockGetClaims.mockResolvedValue({ data: { claims: { sub: "admin" } }, error: null });
    await expect(getCurrentUserId()).resolves.toBeNull();
  });

  it("returns null (never throws) when the session read throws", async () => {
    mockGetClaims.mockRejectedValue(new Error("cookies unavailable"));
    await expect(getCurrentUserId()).resolves.toBeNull();
  });
});
