// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  getCurrentUserId: vi.fn(),
  claimExportRequest: vi.fn(),
  markExportReady: vi.fn(),
  markExportFailed: vi.fn(),
  recordExportAudit: vi.fn(),
  buildDataExport: vi.fn(),
  serializeDataExport: vi.fn(),
  uploadExport: vi.fn(),
  deleteUserExports: vi.fn(),
  deleteExportObject: vi.fn(),
  signExportUrl: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/app/lib/auth/user", () => ({ getCurrentUserId: m.getCurrentUserId }));
vi.mock("@/app/lib/account/exportRequests", () => ({
  claimExportRequest: m.claimExportRequest,
  markExportReady: m.markExportReady,
  markExportFailed: m.markExportFailed,
  recordExportAudit: m.recordExportAudit,
}));
vi.mock("@/app/lib/account/dataExport", () => ({
  buildDataExport: m.buildDataExport,
  serializeDataExport: m.serializeDataExport,
}));
vi.mock("@/app/lib/account/exportStorage", () => ({
  EXPORT_TTL_SECONDS: 86_400,
  uploadExport: m.uploadExport,
  deleteUserExports: m.deleteUserExports,
  deleteExportObject: m.deleteExportObject,
  signExportUrl: m.signExportUrl,
}));

import { requestDataExport } from "./dataExport";

const USER = "123e4567-e89b-12d3-a456-426614174000";
const SIGNED = "https://example.supabase.co/storage/v1/object/sign/data-exports/x?token=TOPSECRET";

let errorSpy: ReturnType<typeof vi.spyOn>;
let logSpy: ReturnType<typeof vi.spyOn>;
let createdAt: Date;

beforeEach(() => {
  vi.clearAllMocks();
  errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
  createdAt = new Date(Date.now() - 2_000); // claimed 2 seconds ago (DB clock)
  m.getCurrentUserId.mockResolvedValue(USER);
  m.claimExportRequest.mockResolvedValue({ claimed: true, requestId: "req-1", createdAt });
  m.buildDataExport.mockResolvedValue({ schemaVersion: 1 });
  m.serializeDataExport.mockReturnValue('{"schemaVersion":1}');
  m.uploadExport.mockResolvedValue({ path: `${USER}/req-1.json`, bytes: 19 });
  m.deleteUserExports.mockResolvedValue(0);
  m.deleteExportObject.mockResolvedValue(undefined);
  m.markExportReady.mockResolvedValue(undefined);
  m.markExportFailed.mockResolvedValue(undefined);
  m.recordExportAudit.mockResolvedValue(undefined);
  m.signExportUrl.mockResolvedValue(SIGNED);
});

afterEach(() => {
  errorSpy.mockRestore();
  logSpy.mockRestore();
});

const order = (fn: { mock: { invocationCallOrder: number[] } }) => fn.mock.invocationCallOrder[0];

describe("requestDataExport — happy path", () => {
  it("claims, builds, uploads, marks ready, signs, THEN removes older exports, audits, returns the link", async () => {
    const result = await requestDataExport();
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error("unreachable");
    expect(result.url).toBe(SIGNED);
    // The link expires exactly when the next export is allowed: claim time + 24h.
    expect(result.expiresAt).toBe(new Date(createdAt.getTime() + 86_400_000).toISOString());

    expect(m.claimExportRequest).toHaveBeenCalledWith(USER);
    expect(m.buildDataExport).toHaveBeenCalledWith(USER);
    expect(m.uploadExport).toHaveBeenCalledWith(USER, "req-1", '{"schemaVersion":1}');
    expect(m.markExportReady).toHaveBeenCalledWith(
      USER,
      "req-1",
      expect.objectContaining({
        storagePath: `${USER}/req-1.json`,
        bytes: 19,
        expiresAt: new Date(createdAt.getTime() + 86_400_000),
      })
    );
    // Signs the DERIVED path (user id + request id), for the remaining ~24h.
    const [signUser, signReq, ttl] = m.signExportUrl.mock.calls[0];
    expect([signUser, signReq]).toEqual([USER, "req-1"]);
    expect(ttl).toBeGreaterThan(86_400 - 5);
    expect(ttl).toBeLessThanOrEqual(86_400);
    // Older exports are only removed AFTER the new one is confirmed (ready + signed).
    expect(m.deleteUserExports).toHaveBeenCalledWith(USER, { keepRequestId: "req-1" });
    expect(order(m.uploadExport)).toBeLessThan(order(m.markExportReady));
    expect(order(m.markExportReady)).toBeLessThan(order(m.signExportUrl));
    expect(order(m.signExportUrl)).toBeLessThan(order(m.deleteUserExports));
    expect(m.recordExportAudit).toHaveBeenCalledWith(USER, "req-1", { status: "ready", bytes: 19 });
    expect(m.markExportFailed).not.toHaveBeenCalled();
    expect(m.deleteExportObject).not.toHaveBeenCalled();
  });

  it("ignores everything the client sends (no user-supplied identifier)", async () => {
    const form = new FormData();
    form.set("userId", "11111111-1111-4111-8111-111111111111");
    await requestDataExport(null, form);
    expect(m.claimExportRequest).toHaveBeenCalledWith(USER);
    expect(m.buildDataExport).toHaveBeenCalledWith(USER);
  });
});

describe("requestDataExport — guards", () => {
  it("returns unauthenticated without touching the database or storage", async () => {
    m.getCurrentUserId.mockResolvedValue(null);
    await expect(requestDataExport()).resolves.toEqual({ ok: false, error: "unauthenticated" });
    expect(m.claimExportRequest).not.toHaveBeenCalled();
    expect(m.buildDataExport).not.toHaveBeenCalled();
    expect(m.uploadExport).not.toHaveBeenCalled();
  });

  it("is rate-limited: reports when to retry and does no work and writes no audit row", async () => {
    const next = new Date("2026-12-16T06:00:00.000Z");
    m.claimExportRequest.mockResolvedValue({ claimed: false, nextAllowedAt: next });
    await expect(requestDataExport()).resolves.toEqual({
      ok: false,
      error: "rate-limited",
      nextAllowedAt: next.toISOString(),
    });
    expect(m.buildDataExport).not.toHaveBeenCalled();
    expect(m.uploadExport).not.toHaveBeenCalled();
    expect(m.deleteUserExports).not.toHaveBeenCalled();
    expect(m.recordExportAudit).not.toHaveBeenCalled();
    expect(m.markExportFailed).not.toHaveBeenCalled();
  });

  it("a deleted account is treated as signed out: no export, nothing built or uploaded", async () => {
    m.claimExportRequest.mockResolvedValue({ claimed: false, deleted: true });
    await expect(requestDataExport()).resolves.toEqual({ ok: false, error: "unauthenticated" });
    expect(m.buildDataExport).not.toHaveBeenCalled();
    expect(m.uploadExport).not.toHaveBeenCalled();
    expect(m.recordExportAudit).not.toHaveBeenCalled();
  });

  it("two concurrent clicks: exactly one proceeds (the claim is the atomic gate)", async () => {
    m.claimExportRequest
      .mockResolvedValueOnce({ claimed: true, requestId: "req-1", createdAt })
      .mockResolvedValueOnce({ claimed: false, nextAllowedAt: new Date("2026-12-16T00:00:00Z") });
    const [a, b] = await Promise.all([requestDataExport(), requestDataExport()]);
    expect([a.ok, b.ok].sort()).toEqual([false, true]);
    expect(m.uploadExport).toHaveBeenCalledTimes(1);
  });
});

describe("requestDataExport — failures never throw and never consume the allowance", () => {
  it("a claim failure returns failed without doing any work", async () => {
    m.claimExportRequest.mockRejectedValue(new Error("db down"));
    await expect(requestDataExport()).resolves.toEqual({ ok: false, error: "failed" });
    expect(m.buildDataExport).not.toHaveBeenCalled();
    expect(m.markExportFailed).not.toHaveBeenCalled(); // nothing was claimed
  });

  it.each([
    ["building the export", () => m.buildDataExport.mockRejectedValue(new Error("boom"))],
    ["uploading", () => m.uploadExport.mockRejectedValue(new Error("storage down"))],
  ])(
    "a failure while %s marks the request failed, leaves no object to clean, and returns failed",
    async (_n, arrange) => {
      arrange();
      await expect(requestDataExport()).resolves.toEqual({ ok: false, error: "failed" });
      expect(m.markExportFailed).toHaveBeenCalledWith(
        USER,
        "req-1",
        expect.stringContaining("Error")
      );
      expect(m.recordExportAudit).toHaveBeenCalledWith(USER, "req-1", { status: "failed" });
      expect(m.deleteExportObject).not.toHaveBeenCalled(); // nothing was uploaded
      expect(m.deleteUserExports).not.toHaveBeenCalled(); // older exports are untouched
    }
  );

  it.each([
    ["marking ready", () => m.markExportReady.mockRejectedValue(new Error("update failed"))],
    ["signing", () => m.signExportUrl.mockRejectedValue(new Error("sign failed"))],
  ])(
    "a failure while %s removes the JUST-UPLOADED object, keeps the previous export, and marks the request failed",
    async (_n, arrange) => {
      arrange();
      await expect(requestDataExport()).resolves.toEqual({ ok: false, error: "failed" });
      expect(m.deleteExportObject).toHaveBeenCalledWith(USER, "req-1");
      expect(m.deleteUserExports).not.toHaveBeenCalled(); // the old export survives
      expect(m.markExportFailed).toHaveBeenCalledWith(
        USER,
        "req-1",
        expect.stringContaining("Error")
      );
      expect(m.recordExportAudit).toHaveBeenCalledWith(USER, "req-1", { status: "failed" });
    }
  );

  it("a failed cleanup of OLD exports does not turn a finished export into a failure", async () => {
    m.deleteUserExports.mockRejectedValue(new Error("list failed"));
    const result = await requestDataExport();
    expect(result.ok).toBe(true);
    expect(m.markExportFailed).not.toHaveBeenCalled();
    expect(m.deleteExportObject).not.toHaveBeenCalled();
    expect(errorSpy).toHaveBeenCalled(); // logged, sanitised
  });

  it("still returns failed (not a throw) when removing the new object and marking failed also fail", async () => {
    m.markExportReady.mockRejectedValue(new Error("update failed"));
    m.deleteExportObject.mockRejectedValue(new Error("remove failed"));
    m.markExportFailed.mockRejectedValue(new Error("db down too"));
    await expect(requestDataExport()).resolves.toEqual({ ok: false, error: "failed" });
  });
});

describe("requestDataExport — the signed URL is a credential", () => {
  it("never appears in any console output or in the audit payload", async () => {
    await requestDataExport();
    const everything = JSON.stringify([
      ...errorSpy.mock.calls,
      ...logSpy.mock.calls,
      ...m.recordExportAudit.mock.calls,
      ...m.markExportReady.mock.calls,
      ...m.markExportFailed.mock.calls,
    ]);
    expect(everything).not.toContain("TOPSECRET");
    expect(everything).not.toContain("token=");
  });

  it("an audit failure (even one whose message contains the URL) does not fail the export or leak it", async () => {
    m.recordExportAudit.mockRejectedValueOnce(new Error(`could not audit ${SIGNED}`));
    const result = await requestDataExport();
    expect(result.ok).toBe(true);
    expect(JSON.stringify(errorSpy.mock.calls)).not.toContain("TOPSECRET");
    expect(m.markExportFailed).not.toHaveBeenCalled();
  });

  it("redacts URLs, ids and emails from failure logs and from the stored failure reason", async () => {
    m.uploadExport.mockRejectedValue(
      new Error(`upstream said ${SIGNED} for ${USER} fan@example.com`)
    );
    await requestDataExport();
    // Logs, plus the stored failure REASON (3rd argument; the 1st is the user id, a legit argument).
    const logged = JSON.stringify([
      ...errorSpy.mock.calls,
      ...m.markExportFailed.mock.calls.map((call) => call[2]),
    ]);
    expect(logged).not.toContain("TOPSECRET");
    expect(logged).not.toContain(USER);
    expect(logged).not.toContain("fan@example.com");
    expect(logged).toContain("[url]");
  });
});
