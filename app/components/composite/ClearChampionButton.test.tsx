import { fireEvent, render, screen } from "@testing-library/react";
import { axe } from "vitest-axe";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ clearChampion: vi.fn() }));
vi.mock("@/app/actions/adminChampions", () => ({ clearDivisionChampion: m.clearChampion }));

import { ClearChampionButton } from "./ClearChampionButton";

beforeEach(() => vi.clearAllMocks());

describe("ClearChampionButton", () => {
  it("clears immediately on one click, no confirmation, and passes axe", async () => {
    m.clearChampion.mockResolvedValue({ ok: true });
    const { container } = render(<ClearChampionButton league="ufc" weightClass="Lightweight" />);
    fireEvent.click(screen.getByRole("button", { name: "Clear champion" }));
    expect(await screen.findByText("Cleared — this division is now vacant.")).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });

  it("shows a forbidden message without crashing", async () => {
    m.clearChampion.mockResolvedValue({ ok: false, error: "forbidden" });
    render(<ClearChampionButton league="ufc" weightClass="Heavyweight" />);
    fireEvent.click(screen.getByRole("button", { name: "Clear champion" }));
    expect(await screen.findByText("You no longer have admin access.")).toBeInTheDocument();
  });
});
