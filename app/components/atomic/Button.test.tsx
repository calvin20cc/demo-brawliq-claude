import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { Button } from "./Button";

describe("Button — default state", () => {
  it("renders children as button text", () => {
    render(<Button>Click me</Button>);
    expect(screen.getByRole("button", { name: "Click me" })).toBeInTheDocument();
  });

  it("defaults to primary variant without extra props", () => {
    render(<Button>Submit</Button>);
    const btn = screen.getByRole("button");
    expect(btn).not.toBeDisabled();
    expect(btn).not.toHaveAttribute("aria-busy");
  });

  it("fires onClick when not disabled", () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Go</Button>);
    fireEvent.click(screen.getByRole("button"));
    expect(onClick).toHaveBeenCalledOnce();
  });
});

describe("Button — disabled state", () => {
  it("is disabled when disabled prop is true", () => {
    render(<Button disabled>Nope</Button>);
    expect(screen.getByRole("button")).toBeDisabled();
  });

  it("does not fire onClick when disabled", () => {
    const onClick = vi.fn();
    render(
      <Button disabled onClick={onClick}>
        Nope
      </Button>
    );
    fireEvent.click(screen.getByRole("button"));
    expect(onClick).not.toHaveBeenCalled();
  });
});

describe("Button — loading state", () => {
  it("is disabled and has aria-busy when isLoading is true", () => {
    render(<Button isLoading>Save</Button>);
    const btn = screen.getByRole("button");
    expect(btn).toBeDisabled();
    expect(btn).toHaveAttribute("aria-busy", "true");
  });

  it("shows sr-only 'Loading' text when isLoading", () => {
    render(<Button isLoading>Save</Button>);
    expect(screen.getByText("Loading")).toBeInTheDocument();
  });

  it("hides children text when isLoading", () => {
    render(<Button isLoading>Save</Button>);
    expect(screen.queryByText("Save")).not.toBeInTheDocument();
  });

  it("does not fire onClick when loading", () => {
    const onClick = vi.fn();
    render(
      <Button isLoading onClick={onClick}>
        Save
      </Button>
    );
    fireEvent.click(screen.getByRole("button"));
    expect(onClick).not.toHaveBeenCalled();
  });
});

describe("Button — variants", () => {
  it("accepts secondary variant without error", () => {
    render(<Button variant="secondary">Share</Button>);
    expect(screen.getByRole("button", { name: "Share" })).toBeInTheDocument();
  });

  it("accepts tertiary variant without error", () => {
    render(<Button variant="tertiary">See all</Button>);
    expect(screen.getByRole("button", { name: "See all" })).toBeInTheDocument();
  });

  it("accepts destructive variant without error", () => {
    render(<Button variant="destructive">Delete</Button>);
    expect(screen.getByRole("button", { name: "Delete" })).toBeInTheDocument();
  });

  it("forwards additional className to the button element", () => {
    render(<Button className="w-full">Full</Button>);
    expect(screen.getByRole("button")).toHaveClass("w-full");
  });
});
