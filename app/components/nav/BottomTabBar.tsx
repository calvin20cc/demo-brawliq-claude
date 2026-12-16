"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Compass, Home, Star, User, type LucideIcon } from "lucide-react";

import { PRIMARY_NAV, getActiveNavKey, type PrimaryNavKey } from "@/app/lib/nav/primaryNav";
import { cn } from "@/app/lib/utils/cn";

// Mobile bottom tab bar (Story 5.6, UX-DR37). Visible below `lg`; the SecondaryNav takes over from
// `lg` up. Rendered for everyone: it reads no cookies (so the layout stays static) — a signed-out
// tap on Home/Follows/Account goes through the proxy's sign-in redirect and returns to the tab.

// The bar's height (excluding the iOS safe area) is the `--bottom-tab-bar-h` CSS variable in
// globals.css — the page padding, toast offset and scroll-padding in the layout/CSS read the same
// variable, so there is nothing to keep in sync by hand.

const ICONS: Record<PrimaryNavKey, LucideIcon> = {
  home: Home,
  explore: Compass,
  follows: Star,
  account: User,
};

function TabList({ activeKey }: { activeKey: PrimaryNavKey | null }) {
  return (
    <nav
      aria-label="Primary"
      className="border-border bg-surface fixed inset-x-0 bottom-0 z-40 border-t pb-[env(safe-area-inset-bottom)] lg:hidden"
    >
      <ul role="list" className="mx-auto flex h-[var(--bottom-tab-bar-h)] max-w-screen-xl">
        {PRIMARY_NAV.map(({ key, label, href }) => {
          const active = key === activeKey;
          const Icon = ICONS[key];
          return (
            <li key={key} className="flex-1">
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative flex h-full min-h-[44px] flex-col items-center justify-center gap-0.5 text-xs font-medium transition-colors",
                  active ? "text-brand-gold" : "text-text-muted hover:text-text"
                )}
              >
                {active ? (
                  <span
                    aria-hidden="true"
                    data-testid="active-indicator"
                    className="bg-brand-gold absolute inset-x-4 top-0 h-0.5 rounded-b"
                  />
                ) : null}
                <Icon className="h-5 w-5" aria-hidden="true" />
                <span>{label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export function BottomTabBar() {
  const pathname = usePathname();
  return <TabList activeKey={getActiveNavKey(pathname)} />;
}

// Suspense fallback: identical shape (no layout shift), no tab active yet.
export function BottomTabBarFallback() {
  return <TabList activeKey={null} />;
}
