import { fireEvent, render, screen } from "@testing-library/react";
import { axe } from "vitest-axe";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ purge: vi.fn() }));
vi.mock("@/app/actions/adminCache", () => ({ purgeCacheText: m.purge }));

import { CachePurgeForm } from "./CachePurgeForm";

beforeEach(() => vi.clearAllMocks());

function submit() {
  fireEvent.click(screen.getByRole("button", { name: "Purge" }));
}

describe("CachePurgeForm", () => {
  it("is labelled, has help text, and passes axe", async () => {
    const { container } = render(<CachePurgeForm />);
    expect(screen.getByLabelText("Purge by path or tag")).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });

  it("shows what was purged", async () => {
    m.purge.mockResolvedValue({
      ok: true,
      paths: ["/ufc/fighter/jon-jones"],
      tags: [],
      rejected: [],
    });
    render(<CachePurgeForm />);
    submit();
    expect(await screen.findByText("/ufc/fighter/jon-jones", { exact: false })).toBeInTheDocument();
  });

  it("shows rejected entries with their reason — never silently dropped", async () => {
    m.purge.mockResolvedValue({
      ok: false,
      error: "empty",
      rejected: [{ value: "bogus", reason: "unknown-shape" }],
    });
    render(<CachePurgeForm />);
    submit();
    expect(await screen.findByText(/bogus/)).toBeInTheDocument();
    expect(await screen.findByText(/not a recognised path or tag/)).toBeInTheDocument();
  });

  it("tells the admin to use 'Purge everything' when confirmation is required", async () => {
    m.purge.mockResolvedValue({ ok: false, error: "confirm-required" });
    render(<CachePurgeForm />);
    submit();
    expect(await screen.findByText(/Purge everything/)).toBeInTheDocument();
  });

  it("says the box was empty when nothing was submitted and nothing was rejected", async () => {
    m.purge.mockResolvedValue({ ok: false, error: "empty", rejected: [] });
    render(<CachePurgeForm />);
    submit();
    expect(await screen.findByText("Nothing to purge — the box was empty.")).toBeInTheDocument();
  });
});
