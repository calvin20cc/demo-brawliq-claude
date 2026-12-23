import { fireEvent, render, screen, within } from "@testing-library/react";
import { axe } from "vitest-axe";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ purge: vi.fn() }));
vi.mock("@/app/actions/adminCache", () => ({ purgeCacheEverything: m.purge }));

import { CachePurgeEverything } from "./CachePurgeEverything";

beforeEach(() => vi.clearAllMocks());

describe("CachePurgeEverything", () => {
  it("does NOT purge on a bare click — the dialog must be confirmed first", async () => {
    const { container } = render(<CachePurgeEverything />);
    fireEvent.click(screen.getByRole("button", { name: "Purge everything" }));
    expect(m.purge).not.toHaveBeenCalled();
    expect(await axe(container)).toHaveNoViolations();
  });

  it("purges only after the AlertDialog's confirm button is clicked", async () => {
    m.purge.mockResolvedValue({
      ok: true,
      paths: [],
      tags: ["fighters", "events", "predictions"],
      rejected: [],
    });
    render(<CachePurgeEverything />);
    fireEvent.click(screen.getByRole("button", { name: "Purge everything" }));
    const dialog = await screen.findByRole("alertdialog");
    fireEvent.click(within(dialog).getAllByRole("button", { name: "Purge everything" })[0]!);
    expect(m.purge).toHaveBeenCalledTimes(1);
    expect(await screen.findByText("Purged everything.")).toBeInTheDocument();
  });
});
