// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ execute: vi.fn() }));

vi.mock("server-only", () => ({}));
vi.mock("@/app/lib/db/client", () => ({ db: { execute: m.execute } }));

import { ERROR_MAX_CHARS, getIngestDashboard, RUNS_PER_SOURCE, sanitizeError } from "./ingestRuns";

const NOW = new Date("2026-12-20T12:00:00.000Z");
const iso = (hoursAgo: number) => new Date(NOW.getTime() - hoursAgo * 3_600_000).toISOString();

const row = (over: Record<string, unknown> = {}) => ({
  id: "run-1",
  source: "ufcstats",
  status: "success",
  started_at: iso(3),
  finished_at: iso(3),
  records_processed: 40,
  error: null,
  last_success: iso(3),
  ...over,
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("getIngestDashboard", () => {
  it("returns one summary per source with a derived status", async () => {
    m.execute.mockResolvedValue([
      row(),
      row({ id: "run-0", started_at: iso(27), last_success: iso(3) }),
    ]);
    const result = await getIngestDashboard(NOW);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.sources).toHaveLength(1);
    const [s] = result.sources;
    expect(s!.source).toBe("ufcstats");
    expect(s!.status).toBe("healthy");
    expect(s!.runs).toHaveLength(2);
    expect(s!.latest?.id).toBe("run-1");
    expect(s!.lastSuccessAt?.toISOString()).toBe(iso(3));
    expect(result.generatedAt).toBe(NOW);
  });

  it("lists a scheduled source that has never run (as stale)", async () => {
    m.execute.mockResolvedValue([]);
    const result = await getIngestDashboard(NOW);
    expect(result).toMatchObject({
      ok: true,
      sources: [{ source: "ufcstats", status: "stale", latest: null, runs: [] }],
    });
  });

  it("also lists a source that only appears in the data (known first, then others)", async () => {
    m.execute.mockResolvedValue([
      row(),
      row({ id: "x", source: "example", status: "failed", error: "boom", last_success: null }),
    ]);
    const result = await getIngestDashboard(NOW);
    if (!result.ok) throw new Error("expected ok");
    expect(result.sources.map((s) => s.source)).toEqual(["ufcstats", "example"]);
    expect(result.sources[1]!.status).toBe("failing");
  });

  it("matches a source stored with stray whitespace to its runs (no hidden rows)", async () => {
    m.execute.mockResolvedValue([
      row({ source: " ufcstats " }),
      row({ id: "x", source: "ufcstats" }),
    ]);
    const result = await getIngestDashboard(NOW);
    if (!result.ok) throw new Error("expected ok");
    expect(result.sources).toHaveLength(1);
    expect(result.sources[0]!.runs).toHaveLength(2);
    expect(result.sources[0]!.latest).not.toBeNull();
  });

  it("marks a failed latest run as failing and a never-finished old run as stale", async () => {
    m.execute.mockResolvedValue([
      row({ id: "a", status: "failed", error: "ConnectError('reset')", last_success: iso(30) }),
    ]);
    let result = await getIngestDashboard(NOW);
    if (!result.ok) throw new Error("expected ok");
    expect(result.sources[0]!.status).toBe("failing");

    m.execute.mockResolvedValue([
      row({
        id: "b",
        status: "running",
        finished_at: null,
        started_at: iso(72),
        last_success: null,
      }),
    ]);
    result = await getIngestDashboard(NOW);
    if (!result.ok) throw new Error("expected ok");
    expect(result.sources[0]!.status).toBe("stale");
  });

  it("accepts Date objects as well as ISO strings from the driver", async () => {
    m.execute.mockResolvedValue([
      row({
        started_at: new Date(iso(2)),
        finished_at: new Date(iso(2)),
        last_success: new Date(iso(2)),
      }),
    ]);
    const result = await getIngestDashboard(NOW);
    if (!result.ok) throw new Error("expected ok");
    expect(result.sources[0]!.latest?.startedAt).toBeInstanceOf(Date);
    expect(result.sources[0]!.status).toBe("healthy");
  });

  it("redacts and caps error text before it leaves the query layer", async () => {
    const uuid = "123e4567-e89b-12d3-a456-426614174000";
    m.execute.mockResolvedValue([
      row({
        status: "failed",
        error: `ConnectError('https://ufcstats.com/x?id=1') for ${uuid} by ops@example.com`,
        last_success: null,
      }),
    ]);
    const result = await getIngestDashboard(NOW);
    if (!result.ok) throw new Error("expected ok");
    const text = result.sources[0]!.latest!.error!;
    expect(text).not.toContain("ufcstats.com");
    expect(text).not.toContain(uuid);
    expect(text).not.toContain("ops@example.com");
    expect(text).toContain("[url]");
  });

  it("issues ONE bounded, parameterised query (window function, no interpolated values)", async () => {
    m.execute.mockResolvedValue([]);
    await getIngestDashboard(NOW);
    expect(m.execute).toHaveBeenCalledTimes(1);
    const chunks = (m.execute.mock.calls[0]![0] as { queryChunks: unknown[] }).queryChunks;
    const text = chunks
      .filter((c): c is { value: string[] } => typeof c === "object" && c !== null && "value" in c)
      .map((c) => c.value.join(""))
      .join("");
    expect(text).toMatch(/row_number\(\) over \(partition by source order by started_at desc/);
    expect(text).toMatch(/where rn <= /);
    expect(text).toMatch(/filter \(where status = 'success'\)/);
    expect(chunks).toContain(RUNS_PER_SOURCE);
    expect(text).not.toMatch(/\b10\b/);
  });

  it("returns { ok: false } and logs only a sanitised line when the query throws", async () => {
    m.execute.mockRejectedValue(
      new Error(
        "connect ECONNREFUSED postgres://u:p@host/db for 123e4567-e89b-12d3-a456-426614174000"
      )
    );
    const result = await getIngestDashboard(NOW);
    expect(result).toEqual({ ok: false });
    const logged = JSON.stringify((console.error as ReturnType<typeof vi.fn>).mock.calls);
    expect(logged).not.toContain("postgres://");
    expect(logged).not.toContain("123e4567");
  });
});

describe("sanitizeError", () => {
  it("passes null through and blanks whitespace-only text", () => {
    expect(sanitizeError(null)).toBeNull();
    expect(sanitizeError("   ")).toBeNull();
  });

  it("truncates long text with an ellipsis", () => {
    const out = sanitizeError("x".repeat(ERROR_MAX_CHARS + 50))!;
    expect(out.length).toBe(ERROR_MAX_CHARS + 1);
    expect(out.endsWith("…")).toBe(true);
  });
});
