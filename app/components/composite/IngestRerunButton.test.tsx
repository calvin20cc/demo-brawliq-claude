import { fireEvent, render, screen } from "@testing-library/react";
import { axe } from "vitest-axe";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ rerun: vi.fn() }));
vi.mock("@/app/actions/adminIngest", () => ({ rerunIngestSource: m.rerun }));

import { IngestRerunButton } from "./IngestRerunButton";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("IngestRerunButton", () => {
  it("shows the scope caveat by default and passes axe", async () => {
    m.rerun.mockResolvedValue(null);
    const { container } = render(<IngestRerunButton source="ufcstats" />);
    expect(screen.getByText(/Re-runs the last 7 days for ufcstats/)).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });

  it("shows a success message after a successful trigger", async () => {
    m.rerun.mockResolvedValue({ ok: true });
    render(<IngestRerunButton source="ufcstats" />);
    fireEvent.click(screen.getByRole("button", { name: "Re-run" }));
    expect(
      await screen.findByText(/Triggered — waiting for the worker to start/)
    ).toBeInTheDocument();
  });

  it.each([
    ["forbidden", /no longer have admin access/],
    ["not-failing", /isn.t currently failing or stale/],
    ["cooldown", /already triggered recently/],
  ] as const)("shows distinct copy for error '%s'", async (error, pattern) => {
    m.rerun.mockResolvedValue({ ok: false, error });
    render(<IngestRerunButton source="ufcstats" />);
    fireEvent.click(screen.getByRole("button", { name: "Re-run" }));
    expect(await screen.findByText(pattern)).toBeInTheDocument();
  });

  it.each([
    ["not_configured", /isn.t configured yet/],
    ["unauthorized", /token problem/],
    ["network", /Couldn.t reach GitHub/],
  ])(
    "shows distinct copy per dispatch-failure reason '%s', never a raw error",
    async (reason, pattern) => {
      m.rerun.mockResolvedValue({ ok: false, error: "dispatch-failed", reason });
      render(<IngestRerunButton source="ufcstats" />);
      fireEvent.click(screen.getByRole("button", { name: "Re-run" }));
      expect(await screen.findByText(pattern)).toBeInTheDocument();
    }
  );
});
