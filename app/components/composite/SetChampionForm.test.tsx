import { fireEvent, render, screen } from "@testing-library/react";
import { axe } from "vitest-axe";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ setChampion: vi.fn() }));
vi.mock("@/app/actions/adminChampions", () => ({ setDivisionChampion: m.setChampion }));

import { SetChampionForm } from "./SetChampionForm";

beforeEach(() => vi.clearAllMocks());

function submit(slug = "jon-jones") {
  fireEvent.change(screen.getByLabelText("Fighter slug"), { target: { value: slug } });
  fireEvent.click(screen.getByRole("button", { name: "Set champion" }));
}

describe("SetChampionForm", () => {
  it("is labelled and passes axe", async () => {
    const { container } = render(<SetChampionForm league="ufc" weightClass="Lightweight" />);
    expect(screen.getByLabelText("Fighter slug")).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });

  it("shows a success message naming the new champion", async () => {
    m.setChampion.mockResolvedValue({ ok: true, fighterName: "Jon Jones" });
    render(<SetChampionForm league="ufc" weightClass="Light Heavyweight" />);
    submit();
    expect(await screen.findByText("Set Jon Jones as champion.")).toBeInTheDocument();
  });

  it.each([
    ["forbidden", /no longer have admin access/],
    ["invalid-division", /no longer has any rated fighters/],
    ["fighter-not-found", /No fighter with that slug/],
  ] as const)("shows distinct copy for error '%s'", async (error, pattern) => {
    m.setChampion.mockResolvedValue({ ok: false, error });
    render(<SetChampionForm league="ufc" weightClass="Lightweight" />);
    submit();
    expect(await screen.findByText(pattern)).toBeInTheDocument();
  });
});
