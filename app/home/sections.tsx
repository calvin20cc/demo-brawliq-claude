import {
  HomeBoutList,
  HomeEventList,
  HomeSectionEmpty,
} from "@/app/components/templates/HomeViewTemplate";
import {
  getRecentResults,
  getThisWeekEvents,
  getUpcomingBouts,
  type FollowedTargets,
} from "@/app/lib/db/queries/home";

// Async server components for the three /home sections. Each isolates its own failure: a thrown
// query renders a calm line (and logs) instead of taking the whole page down — the other sections
// keep streaming. Public data only; `targets` was read through withUserContext by the page.
// (JSX stays outside try/catch — react-hooks/error-boundaries — so the query result is captured
// first and rendered after.)

const SECTION_ERROR = "We couldn't load this section right now.";

async function settle<T>(label: string, run: () => Promise<T>): Promise<T | null> {
  try {
    return await run();
  } catch (err) {
    console.error(`[home] ${label} failed:`, err);
    return null;
  }
}

export async function UpcomingBoutsSection({ targets }: { targets: FollowedTargets }) {
  const bouts = await settle("upcoming bouts", () => getUpcomingBouts(targets));
  if (bouts === null) return <HomeSectionEmpty>{SECTION_ERROR}</HomeSectionEmpty>;
  if (bouts.length === 0) {
    return <HomeSectionEmpty>No upcoming bouts for the fighters you follow.</HomeSectionEmpty>;
  }
  return <HomeBoutList bouts={bouts} />;
}

export async function RecentResultsSection({ targets }: { targets: FollowedTargets }) {
  const results = await settle("recent results", () => getRecentResults(targets));
  if (results === null) return <HomeSectionEmpty>{SECTION_ERROR}</HomeSectionEmpty>;
  if (results.length === 0) return <HomeSectionEmpty>No recent results yet.</HomeSectionEmpty>;
  return <HomeBoutList bouts={results} />;
}

export async function ThisWeekSection({ targets }: { targets: FollowedTargets }) {
  const events = await settle("this-week events", () => getThisWeekEvents(targets));
  if (events === null) return <HomeSectionEmpty>{SECTION_ERROR}</HomeSectionEmpty>;
  if (events.length === 0) return <HomeSectionEmpty>No events this week.</HomeSectionEmpty>;
  return <HomeEventList events={events} />;
}
