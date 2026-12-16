import { redirect } from "next/navigation";

import { FollowsViewTemplate, OrphanNotice } from "@/app/components/templates/FollowsViewTemplate";
import { HomeEmptyState, HomeSectionEmpty } from "@/app/components/templates/HomeViewTemplate";
import { getCurrentUserId } from "@/app/lib/auth/user";
import { getFollowsList, type FollowsList } from "@/app/lib/db/queries/follows-list";

// The per-user part of /follows. Reads cookies, so the page renders it inside <Suspense>
// (cacheComponents). The proxy normally redirects signed-out visitors first; the redirect below is
// the safety net (a session that expired between proxy and render).
export async function FollowsContent() {
  const userId = await getCurrentUserId();
  if (!userId) redirect("/auth/signin?next=%2Ffollows");

  // A failed read must not take the whole page down. JSX stays outside try/catch
  // (react-hooks/error-boundaries).
  let list: FollowsList | null = null;
  try {
    list = await getFollowsList(userId);
  } catch (err) {
    console.error("[follows] list read failed:", err);
  }
  if (list === null) {
    return <HomeSectionEmpty>We couldn&apos;t load your follows right now.</HomeSectionEmpty>;
  }

  const total = list.fighters.length + list.fights.length + list.events.length;
  // Zero follows — or only orphans — gets the same warm empty state as /home; orphans are still
  // mentioned so the user knows why they may be near the follow cap.
  if (total === 0) {
    return (
      <>
        <HomeEmptyState />
        <OrphanNotice count={list.orphanCount} />
      </>
    );
  }
  return <FollowsViewTemplate list={list} />;
}
