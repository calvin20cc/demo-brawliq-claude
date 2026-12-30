"use client";

import Image from "next/image";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { Search } from "lucide-react";
import { SearchCommandMenu } from "@/app/components/nav/SearchCommandMenu";
import { SignInLink } from "@/app/components/nav/SignInLink";

interface TopNavProps {
  // Auth-state control, rendered server-side (it reads cookies) and passed in as a slot so this
  // client component never touches them. Defaults to the signed-out "Sign in" link.
  authSlot?: ReactNode;
}

export function TopNav({ authSlot }: TopNavProps = {}) {
  const [searchOpen, setSearchOpen] = useState(false);

  return (
    <>
      <header className="sticky top-0 z-40 w-full border-b border-border bg-surface/80 backdrop-blur-sm">
        <nav
          aria-label="Main navigation"
          className="mx-auto grid h-14 max-w-screen-xl grid-cols-[1fr_auto_1fr] items-center gap-4 px-4"
        >
          {/* Left: mark + wordmark */}
          <Link
            href="/"
            className="flex items-center gap-2 font-display font-bold text-brand-gold text-h3 leading-none"
          >
            <Image src="/assets/logo-mark.png" alt="" width={24} height={24} priority />
            BrawlIQ
          </Link>

          {/* Center: desktop search pill — grid center column ensures true centering */}
          <div className="hidden justify-center md:flex">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="flex items-center gap-2 rounded-full border border-border bg-surface-2 px-4 py-1.5 text-body-sm text-text-muted transition-colors hover:border-brand-gold hover:text-text"
              aria-label="Search fighters"
              aria-haspopup="dialog"
              aria-expanded={searchOpen}
              data-testid="search-trigger-desktop"
            >
              <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Search fighters…</span>
              <kbd
                className="hidden rounded border border-border px-1 text-mono text-text-muted lg:inline"
                aria-hidden="true"
              >
                /
              </kbd>
            </button>
          </div>

          {/* Right: mobile search icon + auth state (Sign in / Sign out) */}
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="rounded-md p-2 text-text-muted hover:text-text md:hidden"
              aria-label="Search fighters"
              aria-haspopup="dialog"
              aria-expanded={searchOpen}
              data-testid="search-trigger-mobile"
            >
              <Search className="h-5 w-5" aria-hidden="true" />
            </button>

            {authSlot ?? <SignInLink />}
          </div>
        </nav>
      </header>

      {/* Outside <header> — Radix Dialog portals to document.body */}
      <SearchCommandMenu open={searchOpen} onOpenChange={setSearchOpen} />
    </>
  );
}
