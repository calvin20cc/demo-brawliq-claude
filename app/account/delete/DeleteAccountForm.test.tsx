import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { axe } from "vitest-axe";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ deleteMyAccount: vi.fn() }));
vi.mock("@/app/actions/deleteAccount", () => ({ deleteMyAccount: m.deleteMyAccount }));

import { DeleteAccountForm } from "./DeleteAccountForm";

beforeEach(() => {
  vi.clearAllMocks();
});

const openDialog = () => fireEvent.click(screen.getByRole("button", { name: "Delete my account" }));

describe("DeleteAccountForm — nothing is deleted by a single click", () => {
  it("shows a destructive 'Delete my account' button that only OPENS the confirmation", () => {
    render(<DeleteAccountForm />);
    const button = screen.getByRole("button", { name: "Delete my account" });
    expect(button).toHaveAttribute("type", "button");
    expect(button.className).toContain("border-danger");
    expect(screen.queryByRole("alertdialog")).toBeNull();
    openDialog();
    expect(screen.getByRole("alertdialog", { name: "Delete your account?" })).toBeInTheDocument();
    expect(m.deleteMyAccount).not.toHaveBeenCalled();
  });

  it("Cancel keeps everything: the action is never called", async () => {
    render(<DeleteAccountForm />);
    openDialog();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(m.deleteMyAccount).not.toHaveBeenCalled();
  });

  it("Escape cancels too", async () => {
    render(<DeleteAccountForm />);
    openDialog();
    fireEvent.keyDown(screen.getByRole("alertdialog"), { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(m.deleteMyAccount).not.toHaveBeenCalled();
  });

  it("the dialog's confirm button is an explicit button wired to the page's form", () => {
    render(<DeleteAccountForm />);
    openDialog();
    const confirm = screen.getByRole("button", { name: "Delete account" });
    expect(confirm).toHaveAttribute("type", "button");
    expect(document.getElementById("delete-account-form")).toBeInstanceOf(HTMLFormElement);
  });

  it("a REAL click on the dialog's confirm button runs the action exactly once (not just requestSubmit)", async () => {
    m.deleteMyAccount.mockResolvedValue({ ok: false, error: "failed" });
    render(<DeleteAccountForm />);
    openDialog();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Delete account" }));
    });
    expect(m.deleteMyAccount).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  });
});

describe("DeleteAccountForm — states", () => {
  const submit = async (container: HTMLElement) => {
    await act(async () => {
      container.querySelector("form")!.requestSubmit();
    });
  };

  it("a failure shows calm retry copy (it is safe to retry) and keeps the button", async () => {
    m.deleteMyAccount.mockResolvedValue({ ok: false, error: "failed" });
    const { container } = render(<DeleteAccountForm />);
    await submit(container);
    expect(screen.getByText(/safe to retry/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Delete my account" })).toBeEnabled();
    expect(await axe(container)).toHaveNoViolations();
  });

  it("an expired session sends the user back through sign-in, returning here", async () => {
    m.deleteMyAccount.mockResolvedValue({ ok: false, error: "unauthenticated" });
    const { container } = render(<DeleteAccountForm />);
    await submit(container);
    const link = screen.getByRole("link", { name: "Sign in again" });
    expect(link).toHaveAttribute("href", "/auth/signin?next=%2Faccount%2Fdelete");
    expect(link.className).toContain("min-h-[44px]");
    expect(await axe(container)).toHaveNoViolations();
  });

  it("while pending: the button is disabled and busy, with a polite status line", async () => {
    let resolve!: (v: unknown) => void;
    m.deleteMyAccount.mockReturnValue(new Promise((r) => (resolve = r)));
    const { container } = render(<DeleteAccountForm />);
    await submit(container);
    const button = screen.getByRole("button", { name: /Delete my account|Loading/ });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute("aria-busy", "true");
    expect(screen.getByText("Deleting your account…")).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
    await act(async () => resolve({ ok: false, error: "failed" }));
  });

  it("offers a way back that deletes nothing, with a >=44px target", () => {
    render(<DeleteAccountForm />);
    const link = screen.getByRole("link", { name: "Keep my account" });
    expect(link).toHaveAttribute("href", "/account");
    expect(link.className).toContain("min-h-[44px]");
  });

  it("passes axe: idle and with the dialog open", async () => {
    const { container } = render(<DeleteAccountForm />);
    expect(await axe(container)).toHaveNoViolations();
    openDialog();
    expect(await axe(document.body)).toHaveNoViolations();
  });
});
