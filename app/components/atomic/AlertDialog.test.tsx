import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { axe } from "vitest-axe";
import { describe, expect, it, vi } from "vitest";

import { Button } from "./Button";
import { AlertDialog } from "./AlertDialog";

function setup(props: Partial<React.ComponentProps<typeof AlertDialog>> = {}) {
  const onConfirm = vi.fn();
  const utils = render(
    <AlertDialog
      trigger={<Button variant="destructive">Delete thing</Button>}
      title="Delete the thing?"
      description="This cannot be undone."
      confirmLabel="Delete it"
      onConfirm={onConfirm}
      {...props}
    />
  );
  return { onConfirm, ...utils };
}

const open = () => fireEvent.click(screen.getByRole("button", { name: "Delete thing" }));

describe("AlertDialog", () => {
  it("is closed until the trigger is activated", () => {
    setup();
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("opens as a labelled, described alertdialog with Cancel and the destructive confirm", () => {
    setup();
    open();
    const dialog = screen.getByRole("alertdialog", { name: "Delete the thing?" });
    expect(dialog).toHaveAccessibleDescription("This cannot be undone.");
    expect(screen.getByRole("button", { name: "Cancel" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Delete it" })).toBeInTheDocument();
  });

  it("puts initial focus on CANCEL (never on the destructive action)", () => {
    setup();
    open();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Cancel" }));
  });

  it("Cancel closes without confirming and returns focus to the trigger", async () => {
    const { onConfirm } = setup();
    const trigger = screen.getByRole("button", { name: "Delete thing" });
    open();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(onConfirm).not.toHaveBeenCalled();
    // Radix restores focus asynchronously (after the focus scope unmounts).
    await waitFor(() => expect(document.activeElement).toBe(trigger));
  });

  it("Escape cancels", () => {
    const { onConfirm } = setup();
    open();
    fireEvent.keyDown(screen.getByRole("alertdialog"), { key: "Escape" });
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("clicking the backdrop does NOT dismiss a destructive confirm", () => {
    setup();
    open();
    const overlay = document.querySelector("[data-state='open'].fixed.inset-0");
    expect(overlay).not.toBeNull();
    fireEvent.pointerDown(overlay!);
    fireEvent.click(overlay!);
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
  });

  it("confirming calls onConfirm once and closes", () => {
    const { onConfirm } = setup();
    open();
    fireEvent.click(screen.getByRole("button", { name: "Delete it" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("a REAL click on the confirm button submits a form that lives outside the portal, even though Radix unmounts the button", async () => {
    const onSubmit = vi.fn((e: React.FormEvent) => e.preventDefault());
    render(
      <>
        <form id="f" onSubmit={onSubmit} />
        <AlertDialog
          trigger={<Button variant="destructive">Delete thing</Button>}
          title="Delete the thing?"
          description="This cannot be undone."
          confirmLabel="Delete it"
          confirmForm="f"
        />
      </>
    );
    open();
    fireEvent.click(screen.getByRole("button", { name: "Delete it" }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    // …and it is a plain button (no native submit that could race the unmount).
  });

  it("the confirm button for a form is type=button (the submit is explicit, not a native activation)", () => {
    render(
      <>
        <form id="f" />
        <AlertDialog
          trigger={<Button variant="destructive">Delete thing</Button>}
          title="Delete the thing?"
          description="This cannot be undone."
          confirmLabel="Delete it"
          confirmForm="f"
        />
      </>
    );
    open();
    expect(screen.getByRole("button", { name: "Delete it" })).toHaveAttribute("type", "button");
  });

  it("a missing form id is a no-op (never throws)", () => {
    render(
      <AlertDialog
        trigger={<Button variant="destructive">Delete thing</Button>}
        title="Delete the thing?"
        description="This cannot be undone."
        confirmLabel="Delete it"
        confirmForm="does-not-exist"
      />
    );
    open();
    expect(() => fireEvent.click(screen.getByRole("button", { name: "Delete it" }))).not.toThrow();
  });

  it("buttons are at least 44px", () => {
    setup();
    open();
    for (const name of ["Cancel", "Delete it"]) {
      expect(screen.getByRole("button", { name }).className).toContain("min-h-[44px]");
    }
  });

  it("passes axe (closed and open)", async () => {
    const { container } = setup();
    expect(await axe(container)).toHaveNoViolations();
    open();
    expect(await axe(document.body)).toHaveNoViolations();
  });
});
