// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  getCurrentUserId: vi.fn(),
  deleteAccount: vi.fn(),
  clearSupabaseCookies: vi.fn(),
  createClient: vi.fn(),
  signOut: vi.fn(),
  revalidatePath: vi.fn(),
  redirect: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: m.revalidatePath }));
vi.mock("next/navigation", () => ({ redirect: m.redirect }));
vi.mock("@/app/lib/auth/user", () => ({ getCurrentUserId: m.getCurrentUserId }));
vi.mock("@/app/lib/auth/server", () => ({ createClient: m.createClient }));
vi.mock("@/app/lib/auth/cookies", () => ({ clearSupabaseCookies: m.clearSupabaseCookies }));
vi.mock("@/app/lib/account/deleteAccount", () => ({
  deleteAccount: m.deleteAccount,
}));

import { deleteMyAccount } from "./deleteAccount";

const USER = "123e4567-e89b-12d3-a456-426614174000";
const STEPS = { database: "done", storage: "done", auth: "done" } as const;

let errorSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.clearAllMocks();
  errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  m.getCurrentUserId.mockResolvedValue(USER);
  m.deleteAccount.mockResolvedValue({ steps: STEPS });
  m.clearSupabaseCookies.mockResolvedValue(undefined);
  m.createClient.mockResolvedValue({ auth: { signOut: m.signOut } });
  m.signOut.mockResolvedValue({ error: null });
  // Next's redirect() throws to abort rendering.
  m.redirect.mockImplementation((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  });
});

afterEach(() => {
  errorSpy.mockRestore();
});

describe("deleteMyAccount — success", () => {
  it("deletes (the audit row is written inside that transaction), ends THIS session, revalidates, then redirects to /?account_deleted=1", async () => {
    await expect(deleteMyAccount()).rejects.toThrow("NEXT_REDIRECT:/?account_deleted=1");
    expect(m.deleteAccount).toHaveBeenCalledWith(USER);
    expect(m.signOut).toHaveBeenCalledWith({ scope: "local" });
    expect(m.clearSupabaseCookies).toHaveBeenCalledTimes(1);
    expect(m.revalidatePath).toHaveBeenCalledWith("/", "layout");

    const order = (fn: { mock: { invocationCallOrder: number[] } }) =>
      fn.mock.invocationCallOrder[0];
    expect(order(m.deleteAccount)).toBeLessThan(order(m.clearSupabaseCookies));
    expect(order(m.clearSupabaseCookies)).toBeLessThan(order(m.revalidatePath));
    expect(order(m.revalidatePath)).toBeLessThan(order(m.redirect));
  });

  it("still clears the cookies and redirects when Supabase's own signOut throws or errors (the auth user is already soft-deleted)", async () => {
    m.signOut.mockRejectedValue(new Error("401"));
    await expect(deleteMyAccount()).rejects.toThrow("NEXT_REDIRECT");
    expect(m.clearSupabaseCookies).toHaveBeenCalledTimes(1);

    m.createClient.mockRejectedValue(new Error("no client"));
    await expect(deleteMyAccount()).rejects.toThrow("NEXT_REDIRECT");
    expect(m.clearSupabaseCookies).toHaveBeenCalledTimes(2);
  });

  it("ignores everything the client sends (no user-supplied identifier)", async () => {
    const form = new FormData();
    form.set("userId", "11111111-1111-4111-8111-111111111111");
    await expect(deleteMyAccount(null, form)).rejects.toThrow("NEXT_REDIRECT");
    expect(m.deleteAccount).toHaveBeenCalledWith(USER);
  });
});

describe("deleteMyAccount — guards and failures", () => {
  it("returns unauthenticated without deleting anything or redirecting", async () => {
    m.getCurrentUserId.mockResolvedValue(null);
    await expect(deleteMyAccount()).resolves.toEqual({ ok: false, error: "unauthenticated" });
    expect(m.deleteAccount).not.toHaveBeenCalled();
    expect(m.redirect).not.toHaveBeenCalled();
  });

  it("a failure returns `failed`: NO redirect, NO sign-out (the user stays to retry), nothing audited", async () => {
    m.deleteAccount.mockRejectedValue(new Error("storage down"));
    await expect(deleteMyAccount()).resolves.toEqual({ ok: false, error: "failed" });
    expect(m.redirect).not.toHaveBeenCalled();
    expect(m.signOut).not.toHaveBeenCalled();
    expect(m.clearSupabaseCookies).not.toHaveBeenCalled();
  });

  it("is retry-safe: a failed attempt followed by a successful one completes the deletion", async () => {
    m.deleteAccount.mockRejectedValueOnce(new Error("auth down")).mockResolvedValueOnce({
      steps: { database: "already-done", storage: "done", auth: "done" },
    });
    await expect(deleteMyAccount()).resolves.toEqual({ ok: false, error: "failed" });
    await expect(deleteMyAccount()).rejects.toThrow("NEXT_REDIRECT:/?account_deleted=1");
    expect(m.deleteAccount).toHaveBeenCalledTimes(2);
  });

  it("never logs ids, emails or URLs", async () => {
    m.deleteAccount.mockRejectedValue(
      new Error(`boom ${USER} fan@example.com https://x.supabase.co/sign?token=SECRET`)
    );
    await deleteMyAccount();
    const logged = JSON.stringify(errorSpy.mock.calls);
    expect(logged).not.toContain(USER);
    expect(logged).not.toContain("fan@example.com");
    expect(logged).not.toContain("SECRET");
  });
});
