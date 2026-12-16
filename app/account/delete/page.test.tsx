import { render, screen } from "@testing-library/react";
import { axe } from "vitest-axe";
import { describe, expect, it, vi } from "vitest";

vi.mock("./DeleteAccountContent", () => ({
  DeleteAccountContent: () => <p>content-stub</p>,
}));

import DeleteAccountPage, { metadata } from "./page";

describe("/account/delete page", () => {
  it("is private: noindex, nofollow", () => {
    expect(metadata.robots).toEqual({ index: false, follow: false });
  });

  it("has one h1 and renders the per-user content inside Suspense", async () => {
    const { container } = render(<DeleteAccountPage />);
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(
      screen.getByRole("heading", { level: 1, name: "Delete your account" })
    ).toBeInTheDocument();
    expect(await screen.findByText("content-stub")).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });
});
