import { FollowButton, type FollowTargetKind } from "@/app/components/atomic/FollowButton";
import { FollowButtonFallback } from "@/app/components/atomic/FollowButtonFallback";
import { getCurrentUserId } from "@/app/lib/auth/user";
import { getFollowState } from "@/app/lib/db/queries/follows";

export interface FollowButtonSlotProps {
  targetType: FollowTargetKind;
  targetId: string;
  name: string;
  /** Internal path the user returns to after signing in. */
  nextPath: string;
  className?: string;
}

// Server component that supplies the per-user part of the FollowButton (signed-in? already
// following?). It reads session cookies, so it MUST render inside <Suspense> under
// `cacheComponents` — same pattern as AuthControls. Follow state is deliberately NOT part of the
// cached page queries (it would leak between users or fragment the cache).
export async function FollowButtonSlot({
  targetType,
  targetId,
  name,
  nextPath,
  className,
}: FollowButtonSlotProps) {
  const userId = await getCurrentUserId();

  let initialFollowing = false;
  if (userId) {
    try {
      initialFollowing = await getFollowState(userId, targetType, targetId);
    } catch (err) {
      // Don't break the page, but don't guess either: showing "Follow" to someone who already
      // follows would make a tap (and its Undo) silently unfollow. Render the inert star instead.
      console.error("[follows] could not read follow state:", err);
      return <FollowButtonFallback className={className} />;
    }
  }

  return (
    <FollowButton
      targetType={targetType}
      targetId={targetId}
      name={name}
      initialFollowing={initialFollowing}
      isSignedIn={userId !== null}
      nextPath={nextPath}
      className={className}
    />
  );
}
