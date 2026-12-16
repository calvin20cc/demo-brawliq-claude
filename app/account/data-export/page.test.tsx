import { render, screen } from "@testing-library/react";
import { axe } from "vitest-axe";
import { describe, expect, it, vi } from "vitest";

vi.mock("./DataExportContent", () => ({
  DataExportContent: () => <p>content-stub</p>,
}));

import DataExportPage, { metadata } from "./page";

describe("/account/data-export page", () => {
  it("is private: noindex, nofollow", () => {
    expect(metadata.robots).toEqual({ index: false, follow: false });
  });

  it("has one h1, h2 sections, and renders the per-user content inside Suspense", async () => {
    const { container } = render(<DataExportPage />);
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual([
      "What you'll get",
      "Request your export",
    ]);
    expect(await screen.findByText("content-stub")).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });
});
