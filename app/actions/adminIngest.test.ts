// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  requireAdminAction: vi.fn(),
  getIngestDashboard: vi.fn(),
  wasRecentlyDispatched: vi.fn(),
  triggerIngestWorkflow: vi.fn(),
  insert: vi.fn(),
  values: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/app/lib/auth/admin", () => ({ requireAdminAction: m.requireAdminAction }));
vi.mock("@/app/lib/db/queries/ingestRuns", () => ({ getIngestDashboard: m.getIngestDashboard }));
vi.mock("@/app/lib/ingest/rerun", () => ({
  RERUN_ACTION: "admin.ingest.rerun",
  wasRecentlyDispatched: m.wasRecentlyDispatched,
}));
vi.mock("@/app/lib/ingest/githubDispatch", () => ({
  triggerIngestWorkflow: m.triggerIngestWorkflow,
}));
vi.mock("@/app/lib/db/client", () => ({ db: { insert: m.insert } }));
vi.mock("@/app/lib/db/schema", () => ({ auditLog: {} }));

import { rerunIngestSource } from "./adminIngest";

const ADMIN = "123e4567-e89b-12d3-a456-426614174000";
const NOW = new Date("2026-12-23T12:00:00.000Z");

function dashboard(status: "failing" | "stale" | "healthy" | "running", source = "ufcstats") {
  return { ok: true as const, generatedAt: NOW, sources: [{ source, status }] };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  m.requireAdminAction.mockResolvedValue({ ok: true, userId: ADMIN });
  m.getIngestDashboard.mockResolvedValue(dashboard("failing"));
  m.wasRecentlyDispatched.mockResolvedValue(false);
  m.triggerIngestWorkflow.mockResolvedValue({ ok: true });
  m.values.mockResolvedValue(undefined);
  m.insert.mockReturnValue({ values: m.values });
});

describe("rerunIngestSource", () => {
  it("is forbidden for a non-admin, and nothing is dispatched or queried", async () => {
    m.requireAdminAction.mockResolvedValue({ ok: false, error: "forbidden" });
    await expect(rerunIngestSource("ufcstats")).resolves.toEqual({ ok: false, error: "forbidden" });
    expect(m.getIngestDashboard).not.toHaveBeenCalled();
    expect(m.triggerIngestWorkflow).not.toHaveBeenCalled();
  });

  it.each(["healthy", "running"] as const)(
    "refuses a %s source without dispatching",
    async (status) => {
      m.getIngestDashboard.mockResolvedValue(dashboard(status));
      await expect(rerunIngestSource("ufcstats")).resolves.toEqual({
        ok: false,
        error: "not-failing",
      });
      expect(m.triggerIngestWorkflow).not.toHaveBeenCalled();
    }
  );

  it("refuses an unknown source without dispatching", async () => {
    await expect(rerunIngestSource("not-a-real-source")).resolves.toEqual({
      ok: false,
      error: "not-failing",
    });
    expect(m.triggerIngestWorkflow).not.toHaveBeenCalled();
  });

  it("refuses a source outside INGEST_SOURCES before even querying the dashboard", async () => {
    // "example" only appears because a manual/dev-fixture run wrote a row to ingest_runs
    // (mergeSources() never hides it) — the workflow dispatch has no inputs and always re-runs
    // ufcstats, so dispatching here would silently re-run the WRONG source.
    await expect(rerunIngestSource("example")).resolves.toEqual({
      ok: false,
      error: "not-failing",
    });
    expect(m.getIngestDashboard).not.toHaveBeenCalled();
    expect(m.triggerIngestWorkflow).not.toHaveBeenCalled();
  });

  it("fails closed (refuses) when the dashboard query itself fails", async () => {
    m.getIngestDashboard.mockResolvedValue({ ok: false });
    await expect(rerunIngestSource("ufcstats")).resolves.toEqual({
      ok: false,
      error: "not-failing",
    });
    expect(m.triggerIngestWorkflow).not.toHaveBeenCalled();
  });

  it("refuses within the cooldown without dispatching", async () => {
    m.wasRecentlyDispatched.mockResolvedValue(true);
    await expect(rerunIngestSource("ufcstats")).resolves.toEqual({ ok: false, error: "cooldown" });
    expect(m.triggerIngestWorkflow).not.toHaveBeenCalled();
  });

  it("dispatches once on the happy path and audits {status: dispatched}", async () => {
    await expect(rerunIngestSource("ufcstats")).resolves.toEqual({ ok: true });
    expect(m.triggerIngestWorkflow).toHaveBeenCalledTimes(1);
    expect(m.triggerIngestWorkflow).toHaveBeenCalledWith("ufcstats");
    expect(m.values).toHaveBeenCalledWith(
      expect.objectContaining({
        actorId: ADMIN,
        actorRole: "admin",
        action: "admin.ingest.rerun",
        payloadJsonb: { source: "ufcstats", status: "dispatched" },
      })
    );
  });

  it("a dispatch failure still audits {status: failed, reason} and reports it", async () => {
    m.triggerIngestWorkflow.mockResolvedValue({ ok: false, reason: "unauthorized" });
    await expect(rerunIngestSource("ufcstats")).resolves.toEqual({
      ok: false,
      error: "dispatch-failed",
      reason: "unauthorized",
    });
    expect(m.values).toHaveBeenCalledWith(
      expect.objectContaining({
        payloadJsonb: { source: "ufcstats", status: "failed", reason: "unauthorized" },
      })
    );
  });

  it("an audit-write failure after a successful dispatch still reports ok:true (logged, swallowed)", async () => {
    m.values.mockRejectedValue(new Error("db down"));
    await expect(rerunIngestSource("ufcstats")).resolves.toEqual({ ok: true });
    expect(console.error).toHaveBeenCalled();
  });
});
