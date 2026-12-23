import { describe, expect, it } from "vitest";
import {
  deriveJobStatus,
  formatDuration,
  RUNNING_MAX_MINUTES,
  runDurationMs,
  STALE_AFTER_HOURS,
  type RunTimes,
} from "./status";

const NOW = new Date("2026-12-20T12:00:00.000Z");
const ago = (ms: number) => new Date(NOW.getTime() - ms);
const MIN = 60_000;
const HOUR = 3_600_000;

const run = (status: RunTimes["status"], startedMsAgo: number, finished = true): RunTimes => ({
  status,
  startedAt: ago(startedMsAgo),
  finishedAt: status === "running" || !finished ? null : ago(startedMsAgo - 30_000),
});

describe("deriveJobStatus", () => {
  it("is stale when the source has never run", () => {
    expect(deriveJobStatus({ latest: null, lastSuccessAt: null, now: NOW })).toMatchObject({
      status: "stale",
      reason: "No runs recorded",
    });
  });

  it("is running while a run is young", () => {
    const r = deriveJobStatus({ latest: run("running", 5 * MIN), lastSuccessAt: null, now: NOW });
    expect(r.status).toBe("running");
  });

  it("is still running exactly at the limit, stale one millisecond later", () => {
    const edge = RUNNING_MAX_MINUTES * MIN;
    expect(
      deriveJobStatus({ latest: run("running", edge), lastSuccessAt: null, now: NOW }).status
    ).toBe("running");
    expect(
      deriveJobStatus({ latest: run("running", edge + 1), lastSuccessAt: null, now: NOW })
    ).toMatchObject({ status: "stale", reason: "Run started but never finished" });
  });

  it("never shows a days-old `running` row as Running (a crashed worker)", () => {
    expect(
      deriveJobStatus({ latest: run("running", 3 * 24 * HOUR), lastSuccessAt: ago(HOUR), now: NOW })
        .status
    ).toBe("stale");
  });

  it("treats a start time in the future (clock skew) as just started", () => {
    const latest: RunTimes = {
      status: "running",
      startedAt: new Date(NOW.getTime() + HOUR),
      finishedAt: null,
    };
    expect(deriveJobStatus({ latest, lastSuccessAt: null, now: NOW }).status).toBe("running");
  });

  it("is failing when the latest run failed, even with a recent success", () => {
    expect(
      deriveJobStatus({ latest: run("failed", HOUR), lastSuccessAt: ago(2 * HOUR), now: NOW })
        .status
    ).toBe("failing");
  });

  it("is failing when the latest run failed and there has never been a success", () => {
    expect(
      deriveJobStatus({ latest: run("failed", HOUR), lastSuccessAt: null, now: NOW }).status
    ).toBe("failing");
  });

  it("a fresh run in flight beats a previous failure", () => {
    expect(
      deriveJobStatus({ latest: run("running", MIN), lastSuccessAt: null, now: NOW }).status
    ).toBe("running");
  });

  it("is healthy when the latest run succeeded recently", () => {
    expect(
      deriveJobStatus({ latest: run("success", 3 * HOUR), lastSuccessAt: ago(3 * HOUR), now: NOW })
    ).toMatchObject({ status: "healthy" });
  });

  it("is stale when the latest run succeeded but long ago (cron stopped) — boundaries", () => {
    const edge = STALE_AFTER_HOURS * HOUR;
    expect(
      deriveJobStatus({ latest: run("success", edge), lastSuccessAt: ago(edge), now: NOW }).status
    ).toBe("healthy");
    expect(
      deriveJobStatus({ latest: run("success", edge + 1), lastSuccessAt: ago(edge + 1), now: NOW })
        .status
    ).toBe("stale");
  });

  it("falls back to the run's own times when lastSuccessAt is missing", () => {
    expect(
      deriveJobStatus({ latest: run("success", HOUR), lastSuccessAt: null, now: NOW }).status
    ).toBe("healthy");
    const noFinish: RunTimes = { status: "success", startedAt: ago(40 * HOUR), finishedAt: null };
    expect(deriveJobStatus({ latest: noFinish, lastSuccessAt: null, now: NOW }).status).toBe(
      "stale"
    );
  });
});

describe("runDurationMs / formatDuration", () => {
  it("is null while running or when finished_at precedes started_at", () => {
    expect(runDurationMs({ startedAt: ago(MIN), finishedAt: null })).toBeNull();
    expect(runDurationMs({ startedAt: NOW, finishedAt: ago(MIN) })).toBeNull();
  });

  it("measures a finished run", () => {
    expect(runDurationMs({ startedAt: ago(90_000), finishedAt: NOW })).toBe(90_000);
  });

  it.each([
    [null, "—"],
    [0, "0s"],
    [45_000, "45s"],
    [90_000, "1m 30s"],
    [3_660_000, "1h 1m"],
  ])("formats %s as %s", (ms, text) => {
    expect(formatDuration(ms)).toBe(text);
  });
});
