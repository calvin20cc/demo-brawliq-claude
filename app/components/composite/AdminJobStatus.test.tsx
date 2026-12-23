import { render, screen, within } from "@testing-library/react";
import { axe } from "vitest-axe";
import { describe, expect, it } from "vitest";

import type { IngestRunDTO, IngestSourceSummary } from "@/app/lib/db/queries/ingestRuns";
import type { JobStatus } from "@/app/lib/ingest/status";

import { AdminJobStatus, ERROR_PREVIEW_CHARS, formatUtc } from "./AdminJobStatus";

const NOW = new Date("2026-12-20T12:00:00.000Z");
const at = (hoursAgo: number) => new Date(NOW.getTime() - hoursAgo * 3_600_000);

const run = (over: Partial<IngestRunDTO> = {}): IngestRunDTO => ({
  id: "r1",
  status: "success",
  startedAt: at(3),
  finishedAt: new Date(at(3).getTime() + 90_000),
  recordsProcessed: 40,
  error: null,
  ...over,
});

function summary(status: JobStatus, over: Partial<IngestSourceSummary> = {}): IngestSourceSummary {
  const latest = run();
  return {
    source: "ufcstats",
    status,
    reason: "because",
    latest,
    lastSuccessAt: at(3),
    runs: [latest],
    ...over,
  };
}

describe("AdminJobStatus", () => {
  it.each([
    ["healthy", "Healthy"],
    ["failing", "Failing"],
    ["running", "Running"],
    ["stale", "Stale"],
  ] as const)(
    "shows %s as the word %s plus an icon (never colour alone) and passes axe",
    async (status, word) => {
      const { container } = render(<AdminJobStatus summary={summary(status)} now={NOW} />);
      const badge = screen.getByText(word);
      expect(badge).toBeInTheDocument();
      expect(badge.parentElement?.querySelector("svg[aria-hidden='true']")).not.toBeNull();
      expect(screen.getByRole("heading", { level: 2, name: "ufcstats" })).toBeInTheDocument();
      expect(await axe(container)).toHaveNoViolations();
    }
  );

  it("shows last run, duration, records and last success with machine-readable times", () => {
    render(<AdminJobStatus summary={summary("healthy")} now={NOW} />);
    expect(screen.getByText(/Duration: 1m 30s/)).toBeInTheDocument();
    expect(screen.getByText(/Records: 40/)).toBeInTheDocument();
    const times = document.querySelectorAll("time");
    expect(times.length).toBeGreaterThanOrEqual(2);
    expect(times[0]).toHaveAttribute("datetime", at(3).toISOString());
  });

  it("renders a source that has never run", async () => {
    const { container } = render(
      <AdminJobStatus
        summary={summary("stale", { latest: null, lastSuccessAt: null, runs: [] })}
        now={NOW}
      />
    );
    expect(screen.getByText(/No runs recorded for this source yet/)).toBeInTheDocument();
    expect(screen.getByText("Nothing to inspect yet.")).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });

  it("says 'never' when there has been no successful run", () => {
    const failed = run({ status: "failed", error: "boom" });
    render(
      <AdminJobStatus
        summary={summary("failing", { latest: failed, runs: [failed], lastSuccessAt: null })}
        now={NOW}
      />
    );
    expect(screen.getByText(/Last success:/).textContent).toMatch(/never/);
  });

  it("renders error text as ESCAPED text, never as HTML", () => {
    const evil = `<img src=x onerror="alert(1)"><script>alert(2)</script>`;
    const failed = run({ status: "failed", error: evil });
    const { container } = render(
      <AdminJobStatus summary={summary("failing", { latest: failed, runs: [failed] })} now={NOW} />
    );
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("script")).toBeNull();
    expect(container.querySelector("a")).toBeNull();
    expect(container.textContent).toContain("<script>alert(2)</script>");
  });

  it("truncates only the preview; the expanded table keeps the full (already capped) text", () => {
    const long = "E".repeat(ERROR_PREVIEW_CHARS + 40);
    const failed = run({ status: "failed", error: long });
    render(
      <AdminJobStatus summary={summary("failing", { latest: failed, runs: [failed] })} now={NOW} />
    );
    const codes = Array.from(document.querySelectorAll("code")).map((c) => c.textContent ?? "");
    expect(codes.some((t) => t === `${"E".repeat(ERROR_PREVIEW_CHARS)}…`)).toBe(true);
    expect(codes.some((t) => t === long)).toBe(true);
  });

  it("lists the runs in a labelled table inside a native disclosure", async () => {
    const runs = [
      run({ id: "a" }),
      run({ id: "b", status: "failed", error: "x", startedAt: at(27) }),
    ];
    const { container } = render(
      <AdminJobStatus summary={summary("failing", { latest: runs[0], runs })} now={NOW} />
    );
    expect(container.querySelector("details > summary")).not.toBeNull();
    const table = screen.getByRole("table", { name: /Last 2 runs for ufcstats/ });
    expect(within(table).getAllByRole("row")).toHaveLength(3); // header + 2
    expect(within(table).getByText("Failed")).toBeInTheDocument();
    expect(within(table).getByText("Succeeded")).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });

  it("builds a valid, whitespace-free heading id from an odd source name and labels the section", () => {
    render(
      <AdminJobStatus summary={summary("healthy", { source: "uk cage warriors" })} now={NOW} />
    );
    const region = screen.getByRole("region", { name: "uk cage warriors" });
    const id = region.getAttribute("aria-labelledby")!;
    expect(id).not.toMatch(/\s/);
    expect(document.getElementById(id)?.textContent).toBe("uk cage warriors");
  });

  it("keeps the heading, stats and error OUTSIDE <summary> (it is read out as one button name)", () => {
    const failed = run({ status: "failed", error: "boom" });
    const { container } = render(
      <AdminJobStatus summary={summary("failing", { latest: failed, runs: [failed] })} now={NOW} />
    );
    const summaryEl = container.querySelector("summary")!;
    expect(summaryEl.querySelector("h2, code, time")).toBeNull();
    expect(summaryEl.textContent).toMatch(/Inspect last 1 run/);
  });

  it("renders the reserved actions slot only when supplied (Story 6.3)", () => {
    const { rerender } = render(<AdminJobStatus summary={summary("healthy")} now={NOW} />);
    expect(screen.queryByRole("button")).toBeNull();
    rerender(
      <AdminJobStatus
        summary={summary("healthy")}
        now={NOW}
        actions={<button type="button">Re-run</button>}
      />
    );
    expect(screen.getByRole("button", { name: "Re-run" })).toBeInTheDocument();
  });
});

describe("formatUtc", () => {
  it("is absolute and always UTC", () => {
    expect(formatUtc(new Date("2026-12-20T15:10:34.963Z"))).toBe("2026-12-20 15:10 UTC");
  });
});
