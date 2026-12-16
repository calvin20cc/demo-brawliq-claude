import { ManageCookiesButton } from "./ManageCookiesButton";

// SiteFooter (Story 5.7) — minimal on purpose: the "Manage cookies" control the consent AC needs
// on every page. Story 5.10 adds the Privacy / Terms links here (the slot below). Do not link to
// routes that don't exist yet.
export function SiteFooter() {
  return (
    <footer className="border-border mt-auto border-t">
      <div className="mx-auto flex max-w-screen-xl flex-wrap items-center gap-x-6 gap-y-1 px-4 py-3">
        {/* 5.10: <Link href="/privacy">Privacy</Link> · <Link href="/terms">Terms</Link> */}
        <ManageCookiesButton />
      </div>
    </footer>
  );
}
