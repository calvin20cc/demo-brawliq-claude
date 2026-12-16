"use client";

import * as RadixAlertDialog from "@radix-ui/react-alert-dialog";
import type { ReactNode } from "react";

import { Button } from "@/app/components/atomic/Button";

// Destructive-confirmation dialog (Story 5.9, UX-DR44: "Dialog (AlertDialog) — reserved for
// destructive confirmations"). Built on Radix's AlertDialog, which gives us — by construction —
// role="alertdialog", a focus trap, an inert background, focus return to the trigger, **initial
// focus on Cancel**, Esc = Cancel, and NO dismissal by clicking the backdrop (a destructive confirm
// requires an explicit Cancel/Confirm).
//
// The confirm button either submits a form that lives OUTSIDE the portal (`confirmForm` = that
// form's id) or calls `onConfirm`. The form is submitted by calling `requestSubmit()` from the click
// handler, NOT through a native `type=submit form=...` button: Radix closes the dialog on click and
// unmounts the portalled button, which can detach it from its form owner before the browser's
// activation behaviour runs, so the submit could silently never happen.
//
// z-index: above the nav bars (z-40) and the cookie-consent sheet (z-50); sonner toasts stay above.

export interface AlertDialogProps {
  /** The button that opens the dialog. Rendered as-is (asChild), so keep it a real <button>. */
  trigger: ReactNode;
  title: string;
  description: ReactNode;
  cancelLabel?: string;
  confirmLabel: string;
  /** Id of a <form> to submit when the user confirms. */
  confirmForm?: string;
  onConfirm?: () => void;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

function submitForm(formId: string): void {
  const form = document.getElementById(formId);
  if (form instanceof HTMLFormElement) form.requestSubmit();
}

export function AlertDialog({
  trigger,
  title,
  description,
  cancelLabel = "Cancel",
  confirmLabel,
  confirmForm,
  onConfirm,
  open,
  onOpenChange,
}: AlertDialogProps) {
  return (
    <RadixAlertDialog.Root open={open} onOpenChange={onOpenChange}>
      <RadixAlertDialog.Trigger asChild>{trigger}</RadixAlertDialog.Trigger>
      <RadixAlertDialog.Portal>
        <RadixAlertDialog.Overlay className="fixed inset-0 z-[60] bg-black/70" />
        <RadixAlertDialog.Content className="bg-surface border-border fixed top-1/2 left-1/2 z-[60] flex w-[calc(100vw-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 flex-col gap-4 rounded-lg border p-6 shadow-lg">
          <RadixAlertDialog.Title className="font-display text-h3 text-text">
            {title}
          </RadixAlertDialog.Title>
          <RadixAlertDialog.Description asChild>
            <div className="text-text-muted text-body">{description}</div>
          </RadixAlertDialog.Description>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <RadixAlertDialog.Cancel asChild>
              <Button type="button" variant="secondary">
                {cancelLabel}
              </Button>
            </RadixAlertDialog.Cancel>
            <RadixAlertDialog.Action asChild>
              {confirmForm ? (
                <Button type="button" variant="destructive" onClick={() => submitForm(confirmForm)}>
                  {confirmLabel}
                </Button>
              ) : (
                <Button type="button" variant="destructive" onClick={onConfirm}>
                  {confirmLabel}
                </Button>
              )}
            </RadixAlertDialog.Action>
          </div>
        </RadixAlertDialog.Content>
      </RadixAlertDialog.Portal>
    </RadixAlertDialog.Root>
  );
}
