import { fireEvent, render, screen } from "@testing-library/react";
import { axe } from "vitest-axe";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ purge: vi.fn() }));
vi.mock("@/app/actions/adminCache", () => ({ purgeCachePreset: m.purge }));

import { CachePresetButton } from "./CachePresetButton";

beforeEach(() => vi.clearAllMocks());

describe("CachePresetButton", () => {
  it("purges immediately on one click, no confirmation, and passes axe", async () => {
    m.purge.mockResolvedValue({ ok: true, paths: [], tags: ["fighters"], rejected: [] });
    const { container } = render(<CachePresetButton tag="fighters" label="fighters" />);
    fireEvent.click(screen.getByRole("button", { name: "Purge fighters" }));
    expect(await screen.findByText('Purged "fighters".')).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });

  it("shows a forbidden message without crashing", async () => {
    m.purge.mockResolvedValue({ ok: false, error: "forbidden" });
    render(<CachePresetButton tag="events" label="events" />);
    fireEvent.click(screen.getByRole("button", { name: "Purge events" }));
    expect(await screen.findByText("You no longer have admin access.")).toBeInTheDocument();
  });
});
