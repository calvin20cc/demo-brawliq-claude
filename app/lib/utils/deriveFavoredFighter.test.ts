import { describe, expect, it } from "vitest";

import { deriveFavoredFighter } from "./deriveFavoredFighter";

describe("deriveFavoredFighter", () => {
  it("favors fighter A when probFighterA >= 0.5", () => {
    const result = deriveFavoredFighter(0.65, "Alex Pereira", "Jiri Prochazka");
    expect(result).toEqual({ probability: 0.65, favoredFighterName: "Alex Pereira" });
  });

  it("favors fighter B and inverts probability when probFighterA < 0.5", () => {
    const result = deriveFavoredFighter(0.35, "Alex Pereira", "Jiri Prochazka");
    expect(result).toEqual({ probability: 0.65, favoredFighterName: "Jiri Prochazka" });
  });

  it("favors fighter A at the exact 0.5 boundary", () => {
    const result = deriveFavoredFighter(0.5, "Alex Pereira", "Jiri Prochazka");
    expect(result).toEqual({ probability: 0.5, favoredFighterName: "Alex Pereira" });
  });
});
