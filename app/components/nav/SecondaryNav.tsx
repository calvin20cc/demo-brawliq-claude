"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { PRIMARY_NAV, getActiveNavKey, type PrimaryNavKey } from "@/app/lib/nav/primaryNav";
import { cn } from "@/app/lib/utils/cn";

// Desktop (≥ lg) secondary nav row under the TopNav (Story 5.6) — the same four destinations as
// the mobile BottomTabBar, which it replaces. Not sticky: TopNav stays the only sticky bar.

function Row({ activeKey }: { activeKey: PrimaryNavKey | null }) {
  return (
    <nav aria-label="Secondary" className="border-border bg-surface hidden border-b lg:block">
      <ul role="list" className="mx-auto flex h-11 max-w-screen-xl items-stretch gap-6 px-4">
        {PRIMARY_NAV.map(({ key, label, href }) => {
          const active = key === activeKey;
          return (
            <li key={key} className="flex">
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "text-body-sm flex min-h-[44px] items-center border-b-2 px-1 font-medium transition-colors",
                  active
                    ? "border-brand-gold text-text"
                    : "text-text-muted hover:text-text border-transparent"
                )}
              >
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export function SecondaryNav() {
  const pathname = usePathname();
  return <Row activeKey={getActiveNavKey(pathname)} />;
}

export function SecondaryNavFallback() {
  return <Row activeKey={null} />;
}
