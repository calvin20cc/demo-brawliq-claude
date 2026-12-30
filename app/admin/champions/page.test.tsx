import { render, screen } from "@testing-library/react";
import { axe } from "vitest-axe";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  order: [] as string[],
  requireAdmin: vi.fn(),
  getChampionsDashboard: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/app/lib/auth/admin", () => ({ requireAdmin: m.requireAdmin }));
vi.mock("@/app/lib/db/queries/champions", () => ({
  getChampionsDashboard: m.getChampionsDashboard,
}));
vi.mock("@/app/actions/adminChampions", () => ({
  setDivisionChampion: vi.fn(),
  clearDivisionChampion: vi.fn(),
}));

import { ChampionsDashboardContent } from "./ChampionsDashboardContent";
import AdminChampionsPage, { metadata } from "./page";

const okResult = {
  ok: true as const,
  leagues: [
    {
      leagueSlug: "ufc",
      leagueName: "UFC",
      divisions: [
        {
          weightClass: "Lightweight",
          champion: { fighterId: "f1", slug: "islam-makhachev", fullName: "Islam Makhachev" },
        },
        { weightClass: "Heavyweight", champion: null },
      ],
    },
  ],
};

beforeEach(() => {
  vi.clearAllMocks();
  m.order = [];
  m.requireAdmin.mockImplementation(async () => {
    m.order.push("requireAdmin");
    return { userId: "u" };
  });
  m.getChampionsDashboard.mockImplementation(async () => {
    m.order.push("query");
    return okResult;
  });
});

describe("ChampionsDashboardContent", () => {
  it("checks admin status BEFORE it queries", async () => {
    render(await ChampionsDashboardContent());
    expect(m.order).toEqual(["requireAdmin", "query"]);
  });

  it("never reaches the query for a non-admin (the redirect propagates)", async () => {
    m.requireAdmin.mockRejectedValue(new Error("NEXT_REDIRECT:/"));
    await expect(ChampionsDashboardContent()).rejects.toThrow("NEXT_REDIRECT:/");
    expect(m.getChampionsDashboard).not.toHaveBeenCalled();
  });

  it("renders one section per league, one row per division, champion or vacant, and passes axe", async () => {
    const { container } = render(await ChampionsDashboardContent());
    expect(screen.getByRole("heading", { level: 2, name: "UFC" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 3, name: "Lightweight" })).toBeInTheDocument();
    expect(screen.getByText("Islam Makhachev")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 3, name: "Heavyweight" })).toBeInTheDocument();
    expect(screen.getByText("Vacant")).toBeInTheDocument();
    // Only a set-champion division (vacant) has no Clear button; Lightweight (set) does.
    expect(screen.getAllByRole("button", { name: "Set champion" })).toHaveLength(2);
    expect(screen.getAllByRole("button", { name: "Clear champion" })).toHaveLength(1);
    expect(await axe(container)).toHaveNoViolations();
  });

  it("shows an error state when the query fails", async () => {
    m.getChampionsDashboard.mockResolvedValue({ ok: false });
    render(await ChampionsDashboardContent());
    expect(screen.getByRole("alert")).toHaveTextContent(/Couldn.t load the champions dashboard/);
  });

  it("shows a plain message when there are no rated divisions yet", async () => {
    m.getChampionsDashboard.mockResolvedValue({ ok: true, leagues: [] });
    render(await ChampionsDashboardContent());
    expect(screen.getByText("No rated divisions yet.")).toBeInTheDocument();
  });
});

describe("AdminChampionsPage", () => {
  it("is noindex and titled for the admin area", () => {
    expect(metadata.robots).toEqual({ index: false, follow: false });
    expect(String(metadata.title)).toMatch(/Champions/);
  });

  it("is a <main> with one h1 wrapping the gated content in Suspense", () => {
    const tree = AdminChampionsPage() as {
      type: string;
      props: { children: Array<{ type: unknown; props: { children?: unknown } }> };
    };
    expect(tree.type).toBe("main");
    const [h1, suspense] = tree.props.children;
    expect(h1!.type).toBe("h1");
    expect(suspense!.type).toBe(Symbol.for("react.suspense"));
  });
});
