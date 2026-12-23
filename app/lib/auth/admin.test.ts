// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  unstableRethrow: vi.fn(),
  getClaims: vi.fn(),
  isCurrentlyAdmin: vi.fn(),
  redirect: vi.fn((to: string) => {
    throw new Error(`NEXT_REDIRECT:${to}`);
  }),
}));

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  redirect: m.redirect,
  unstable_rethrow: m.unstableRethrow,
}));
vi.mock("./server", () => ({
  createClient: vi.fn(async () => ({ auth: { getClaims: m.getClaims } })),
}));
vi.mock("@/app/lib/db/queries/adminRole", () => ({ isCurrentlyAdmin: m.isCurrentlyAdmin }));

import {
  forbiddenResponse,
  getAdminUserId,
  requireAdmin,
  requireAdminAction,
  requireAdminStrict,
} from "./admin";

const ADMIN = "123e4567-e89b-12d3-a456-426614174000";
const adminClaims = { sub: ADMIN, app_metadata: { role: "admin" } };

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  m.getClaims.mockResolvedValue({ data: { claims: adminClaims }, error: null });
  m.isCurrentlyAdmin.mockResolvedValue(true);
});

describe("getAdminUserId", () => {
  it("returns the id for an admin claim", async () => {
    await expect(getAdminUserId()).resolves.toBe(ADMIN);
  });

  it.each([
    ["non-admin", { sub: ADMIN, app_metadata: { provider: "google" } }],
    ["user_metadata role", { sub: ADMIN, user_metadata: { role: "admin" } }],
    ["admin without a uuid sub", { sub: "nope", app_metadata: { role: "admin" } }],
  ])("returns null for %s", async (_l, claims) => {
    m.getClaims.mockResolvedValue({ data: { claims }, error: null });
    await expect(getAdminUserId()).resolves.toBeNull();
  });

  it("returns null (and logs) when getClaims errors or throws", async () => {
    m.getClaims.mockResolvedValue({ data: null, error: new Error("boom") });
    await expect(getAdminUserId()).resolves.toBeNull();
    m.getClaims.mockRejectedValue(new Error("down"));
    await expect(getAdminUserId()).resolves.toBeNull();
    expect(console.error).toHaveBeenCalledTimes(2);
  });
});

describe("getAdminUserId — Next control-flow signals", () => {
  it("re-throws a Next prerender/control-flow error instead of treating it as an auth failure", async () => {
    const signal = new Error("During prerendering, cookies() rejects");
    m.getClaims.mockRejectedValue(signal);
    m.unstableRethrow.mockImplementation((e: unknown) => {
      throw e;
    });
    await expect(getAdminUserId()).rejects.toBe(signal);
    expect(console.error).not.toHaveBeenCalled();
    m.unstableRethrow.mockReset();
  });
});

describe("requireAdmin", () => {
  it("returns the admin's id", async () => {
    await expect(requireAdmin()).resolves.toEqual({ userId: ADMIN });
    expect(m.redirect).not.toHaveBeenCalled();
  });

  it("redirects a non-admin to / (the redirect signal is not swallowed)", async () => {
    m.getClaims.mockResolvedValue({ data: { claims: { sub: ADMIN } }, error: null });
    await expect(requireAdmin()).rejects.toThrow("NEXT_REDIRECT:/");
  });
});

describe("requireAdminAction", () => {
  it("allows a claim-admin who is still admin in the database", async () => {
    await expect(requireAdminAction()).resolves.toEqual({ ok: true, userId: ADMIN });
    expect(m.isCurrentlyAdmin).toHaveBeenCalledWith(ADMIN);
  });

  it("denies a revoked admin whose token still says admin", async () => {
    m.isCurrentlyAdmin.mockResolvedValue(false);
    await expect(requireAdminAction()).resolves.toEqual({ ok: false, error: "forbidden" });
  });

  it("denies a non-admin without touching the database", async () => {
    m.getClaims.mockResolvedValue({ data: { claims: { sub: ADMIN } }, error: null });
    await expect(requireAdminAction()).resolves.toEqual({ ok: false, error: "forbidden" });
    expect(m.isCurrentlyAdmin).not.toHaveBeenCalled();
  });
});

describe("requireAdminStrict", () => {
  it("returns the id for an admin who is still admin in the database", async () => {
    await expect(requireAdminStrict()).resolves.toEqual({ userId: ADMIN });
  });

  it("redirects a revoked/banned admin whose token still says admin", async () => {
    m.isCurrentlyAdmin.mockResolvedValue(false);
    await expect(requireAdminStrict()).rejects.toThrow("NEXT_REDIRECT:/");
  });

  it("redirects a non-admin without touching the database", async () => {
    m.getClaims.mockResolvedValue({ data: { claims: { sub: ADMIN } }, error: null });
    await expect(requireAdminStrict()).rejects.toThrow("NEXT_REDIRECT:/");
    expect(m.isCurrentlyAdmin).not.toHaveBeenCalled();
  });
});

describe("forbiddenResponse", () => {
  it("is an empty-body 404 that is never cached", async () => {
    const res = forbiddenResponse();
    expect(res.status).toBe(404);
    expect(await res.text()).toBe("");
    expect(res.headers.get("cache-control")).toBe("private, no-store");
  });
});
