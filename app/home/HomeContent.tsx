import { redirect } from "next/navigation";

import {
  HomeEmptyState,
  HomeSectionEmpty,
  HomeViewTemplate,
} from "@/app/components/templates/HomeViewTemplate";
import { getCurrentUserId } from "@/app/lib/auth/user";
import {
  getFollowedTargets,
  hasFollowedParticipants,
  type FollowedTargets,
} from "@/app/lib/db/queries/home";

import { RecentResultsSection, ThisWeekSection, UpcomingBoutsSection } from "./sections";

// The per-user part of /home. Reads cookies, so the page renders it inside <Suspense>
// (cacheComponents). The proxy normally redirects signed-out visitors before we get here; the
// redirect below is the safety net (e.g. a session that expired between proxy and render).
export async function HomeContent() {
  const userId = await getCurrentUserId();
  if (!userId) redirect("/auth/signin?next=%2Fhome");

  // A failed follows read must not take the whole page down (no error.tsx on /home). JSX stays
  // outside try/catch (react-hooks/error-boundaries).
  let targets: FollowedTargets | null = null;
  try {
    targets = await getFollowedTargets(userId);
  } catch (err) {
    console.error("[home] follows read failed:", err);
  }
  if (targets === null) {
    return <HomeSectionEmpty>We couldn&apos;t load your follows right now.</HomeSectionEmpty>;
  }
  if (!hasFollowedParticipants(targets)) return <HomeEmptyState />;

  return (
    <HomeViewTemplate
      upcoming={<UpcomingBoutsSection targets={targets} />}
      results={<RecentResultsSection targets={targets} />}
      thisWeek={<ThisWeekSection targets={targets} />}
    />
  );
}
