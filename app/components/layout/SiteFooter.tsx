import Link from "next/link";

import { ManageCookiesButton } from "./ManageCookiesButton";

// SiteFooter (Stories 5.7 + 5.10) — on every page: the legal links (Privacy, Terms) and the "Manage
// cookies" control that reopens the consent sheet.
const footerLink =
  "text-text-muted hover:text-text text-body-sm inline-flex min-h-[44px] items-center px-1 underline-offset-2 transition-colors hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current";

export function SiteFooter() {
  return (
    <footer className="border-border mt-auto border-t">
      <div className="mx-auto flex max-w-screen-xl flex-wrap items-center gap-x-6 gap-y-1 px-4 py-3">
        <Link href="/privacy" className={footerLink}>
          Privacy
        </Link>
        <Link href="/terms" className={footerLink}>
          Terms
        </Link>
        <ManageCookiesButton />
      </div>
    </footer>
  );
}
