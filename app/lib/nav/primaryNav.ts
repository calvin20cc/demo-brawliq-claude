import { normalizePathname } from "@/app/lib/auth/paths";
import { DEFAULT_LEAGUE_SLUG } from "@/app/lib/follows/constants";

// Single source of truth for the four primary destinations (Story 5.6): the mobile BottomTabBar
// and the desktop SecondaryNav both render this list. Pure — no React/Next imports.

export type PrimaryNavKey = "home" | "explore" | "follows" | "account";

export interface PrimaryNavItem {
  key: PrimaryNavKey;
  label: string;
  href: string;
}

export const PRIMARY_NAV: readonly PrimaryNavItem[] = [
  { key: "home", label: "Home", href: "/home" },
  { key: "explore", label: "Explore", href: `/${DEFAULT_LEAGUE_SLUG}/fighter` },
  { key: "follows", label: "Follows", href: "/follows" },
  { key: "account", label: "Account", href: "/account" },
];

function matches(path: string, prefix: string): boolean {
  return path === prefix || path.startsWith(`${prefix}/`);
}

// Public browse surfaces: `/`, `/{league}/{fighter|event|fight|calibration}[/…]`, `/compare/…`,
// `/search`. (5.6 review: an explicit list, so /auth/*, 404s and error pages highlight nothing
// instead of falsely claiming "Explore is the current page".)
const EXPLORE_LEAGUE_SECTION = /^\/[^/]+\/(?:fighter|event|fight|calibration|rankings)(?:\/|$)/;

function isExplorePath(path: string): boolean {
  return (
    path === "/" ||
    matches(path, "/compare") ||
    matches(path, "/search") ||
    EXPLORE_LEAGUE_SECTION.test(path)
  );
}

// Exact-or-`prefix/` matching on the normalised path (never a bare prefix: `/homepage` is not
// Home). Returns null when the page belongs to none of the four tabs.
export function getActiveNavKey(pathname: string): PrimaryNavKey | null {
  const path = normalizePathname(pathname);
  if (matches(path, "/home")) return "home";
  if (matches(path, "/follows")) return "follows";
  if (matches(path, "/account")) return "account";
  if (isExplorePath(path)) return "explore";
  return null;
}
