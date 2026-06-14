import { render, screen } from "@testing-library/react";
import { axe } from "vitest-axe";
import { describe, expect, it } from "vitest";

import { FighterAvatar, FighterAvatarSkeleton } from "./FighterAvatar";

describe("FighterAvatar", () => {
  it("renders an image with the name as alt text when src is given", () => {
    render(<FighterAvatar src="/assets/avatar-placeholder.svg" name="Ilia Topuria" />);
    const img = screen.getByRole("img", { name: "Ilia Topuria" });
    expect(img).toBeInTheDocument();
    expect(img.tagName).toBe("IMG");
  });

  it("falls back to initials with an accessible label when no src", () => {
    render(<FighterAvatar name="Ilia Topuria" />);
    const fallback = screen.getByRole("img", { name: "Ilia Topuria" });
    expect(fallback).toHaveTextContent("IT");
  });

  it("derives two initials from a single-word name", () => {
    render(<FighterAvatar name="Shogun" />);
    expect(screen.getByRole("img", { name: "Shogun" })).toHaveTextContent("SH");
  });

  it("applies the requested pixel size", () => {
    render(<FighterAvatar name="Jon Jones" size={56} />);
    expect(screen.getByRole("img", { name: "Jon Jones" })).toHaveStyle({
      width: "56px",
      height: "56px",
    });
  });

  it("skeleton renders without an accessible image role", () => {
    const { container } = render(<FighterAvatarSkeleton />);
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(container.firstChild).toHaveClass("animate-pulse");
  });

  it("has no axe violations (fallback)", async () => {
    const { container } = render(<FighterAvatar name="Ilia Topuria" />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
