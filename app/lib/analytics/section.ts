import type { LandingSection } from "./events";

// Query flag the auth callback adds after a sign-in that created the account (Story 5.10).
export const ACCOUNT_CREATED_PARAM = "account_created";

// Coarse section for the `landing` event. NEVER the raw path: slugs/ids identify fighters, fights and
// events, and a bare pathname would put them in analytics. Only this closed set leaves the browser.
export function sectionForPath(pathname: string | null | undefined): LandingSection {
  const first = (pathname ?? "").split("?")[0]!.split("/").filter(Boolean);
  if (first.length === 0) return "home";
  if (first[0] === "home") return "home";
  if (first[0] === "search") return "search";
  if (first[0] === "compare") return "compare";
  // /{league}/{fighter|fight|event|calibration}/…
  const kind = first[1];
  if (kind === "fighter" || kind === "fight" || kind === "event" || kind === "calibration") {
    return kind;
  }
  return "other";
}
