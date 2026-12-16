"use client";

import Link from "next/link";
import { useActionState } from "react";

import { deleteMyAccount, type DeleteAccountActionState } from "@/app/actions/deleteAccount";
import { AlertDialog } from "@/app/components/atomic/AlertDialog";
import { Button } from "@/app/components/atomic/Button";

// The destructive form for /account/delete (Story 5.9). The button only OPENS an AlertDialog; the
// dialog's confirm button submits this form (native `form` attribute), so nothing is deleted by a
// single stray click. A successful deletion redirects away (the action never returns); a failure
// stays here with calm retry copy in a polite live region — the steps are idempotent, so retrying
// is safe.

const FORM_ID = "delete-account-form";

export function DeleteAccountForm() {
  const [state, formAction, pending] = useActionState<DeleteAccountActionState, FormData>(
    deleteMyAccount,
    null
  );

  return (
    <form id={FORM_ID} action={formAction} className="flex flex-col gap-4">
      <div role="status" aria-live="polite" className="flex flex-col gap-2">
        {pending ? <p className="text-text-muted text-body">Deleting your account…</p> : null}
        {!pending && state?.error === "failed" ? (
          <p className="text-text text-body">
            Something went wrong and your account wasn&apos;t fully deleted. Please try again —
            it&apos;s safe to retry.
          </p>
        ) : null}
        {!pending && state?.error === "unauthenticated" ? (
          <p className="text-text text-body">
            Your session has expired.{" "}
            <Link
              href="/auth/signin?next=%2Faccount%2Fdelete"
              className="text-brand-gold inline-flex min-h-[44px] items-center underline-offset-2 hover:underline"
            >
              Sign in again
            </Link>{" "}
            to continue.
          </p>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <AlertDialog
          trigger={
            <Button type="button" variant="destructive" isLoading={pending} disabled={pending}>
              Delete my account
            </Button>
          }
          title="Delete your account?"
          description={
            <p>
              This permanently deletes your account and everything you follow. It cannot be undone,
              and you&apos;ll be signed out right away.
            </p>
          }
          cancelLabel="Cancel"
          confirmLabel="Delete account"
          confirmForm={FORM_ID}
        />
        <Link
          href="/account"
          className="text-text-muted hover:text-text inline-flex min-h-[44px] items-center px-2 text-sm font-medium underline-offset-2 hover:underline"
        >
          Keep my account
        </Link>
      </div>
    </form>
  );
}
