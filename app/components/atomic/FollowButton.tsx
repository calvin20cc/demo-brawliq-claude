"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { followTarget, unfollowTarget, type FollowActionResult } from "@/app/actions/follows";
import { trackFunnelEvent } from "@/app/lib/analytics/events";
import { MAX_FOLLOWS_PER_USER, type FollowTargetKind } from "@/app/lib/follows/constants";
import { cn } from "@/app/lib/utils/cn";

import { FollowStarIcon, followControlClass } from "./FollowButtonFallback";

export type { FollowTargetKind };

export interface FollowButtonProps {
  targetType: FollowTargetKind;
  targetId: string;
  /** Fighter name / fight title / event name — used in the accessible label. */
  name: string;
  initialFollowing: boolean;
  /** Comes from the server (session cookies are HttpOnly — never read auth client-side). */
  isSignedIn: boolean;
  /** Internal path to return to after sign-in, e.g. "/ufc/fighter/jon-jones". */
  nextPath: string;
  className?: string;
}

// How long the inline "Undo" stays after a toggle (UX-DR42).
export const UNDO_WINDOW_MS = 5000;

const ERROR_COPY: Record<string, string> = {
  limit: `You've reached the ${MAX_FOLLOWS_PER_USER}-follow limit.`,
};
const GENERIC_ERROR = "Couldn't update your follows. Please try again.";

export function FollowButton({
  targetType,
  targetId,
  name,
  initialFollowing,
  isSignedIn,
  nextPath,
  className,
}: FollowButtonProps) {
  const [following, setFollowing] = useState(initialFollowing);
  const [prevInitial, setPrevInitial] = useState(initialFollowing);
  const [pending, setPending] = useState(false);
  const [undoTo, setUndoTo] = useState<boolean | null>(null);
  const [announcement, setAnnouncement] = useState("");
  // The server said our session is gone: behave as signed out (link to sign in) from now on.
  const [sessionExpired, setSessionExpired] = useState(false);
  const inFlight = useRef(false);
  const mounted = useRef(true);
  const undoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const undoRef = useRef<HTMLButtonElement>(null);

  // Follow the server's value if it changes (e.g. a router refresh) — unless a write is pending.
  if (prevInitial !== initialFollowing) {
    setPrevInitial(initialFollowing);
    if (!pending) setFollowing(initialFollowing);
  }

  const clearUndoTimer = useCallback(() => {
    if (undoTimer.current !== null) {
      clearTimeout(undoTimer.current);
      undoTimer.current = null;
    }
  }, []);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      clearUndoTimer();
    };
  }, [clearUndoTimer]);

  const toggleTo = useCallback(
    async (next: boolean, offerUndo: boolean) => {
      if (inFlight.current) return; // ignore taps while a write is pending
      inFlight.current = true;
      clearUndoTimer();
      setUndoTo(null);
      setAnnouncement(""); // so an identical message announces again, and none lingers after a failure
      setFollowing(next); // optimistic
      setPending(true);

      let result: FollowActionResult;
      try {
        result = await (next ? followTarget : unfollowTarget)({ targetType, targetId });
      } catch {
        result = { ok: false, error: "failed" };
      }

      inFlight.current = false;
      // Funnel (Story 5.10): the row is already written, so count the first follow even if the user
      // navigated away mid-write — otherwise it could never fire (later follows have count > 0).
      if (result.ok && next && result.firstFollow) trackFunnelEvent("first_follow");
      if (!mounted.current) return; // navigated away mid-write: nothing left to update
      setPending(false);

      if (result.ok) {
        setAnnouncement(next ? `Following ${name}` : `Unfollowed ${name}`);
        if (offerUndo) {
          setUndoTo(!next);
          undoTimer.current = setTimeout(() => {
            // Don't strand keyboard focus on a button that is about to unmount.
            if (undoRef.current && document.activeElement === undoRef.current) {
              toggleRef.current?.focus();
            }
            setUndoTo(null);
            undoTimer.current = null;
          }, UNDO_WINDOW_MS);
        }
        return;
      }

      setFollowing(!next); // revert
      if (result.error === "unauthenticated") {
        setSessionExpired(true);
        toast.error("Your session expired. Please sign in again.", {
          id: `follow-error-${targetId}`,
        });
      } else {
        toast.error(ERROR_COPY[result.error] ?? GENERIC_ERROR, { id: `follow-error-${targetId}` });
      }
    },
    [clearUndoTimer, name, targetId, targetType]
  );

  if (!isSignedIn || sessionExpired) {
    return (
      // A plain anchor: /auth/signin is a Route Handler that starts OAuth — never prefetch it.
      <a
        href={`/auth/signin?next=${encodeURIComponent(nextPath)}`}
        aria-label={`Sign in to follow ${name}`}
        className={cn(followControlClass, "text-text-muted hover:text-brand-gold", className)}
      >
        <FollowStarIcon filled={false} />
      </a>
    );
  }

  return (
    <span className={cn("inline-flex items-center gap-1", className)}>
      <button
        ref={toggleRef}
        type="button"
        aria-pressed={following}
        aria-label={following ? `Unfollow ${name}` : `Follow ${name}`}
        aria-busy={pending || undefined}
        onClick={() => void toggleTo(!following, true)}
        className={cn(
          followControlClass,
          following ? "text-brand-gold" : "text-text-muted hover:text-brand-gold",
          pending && "opacity-80"
        )}
      >
        <FollowStarIcon filled={following} />
      </button>
      {undoTo !== null && (
        <button
          ref={undoRef}
          type="button"
          onClick={() => {
            toggleRef.current?.focus(); // Undo unmounts on click; keep focus on the star
            void toggleTo(undoTo, false);
          }}
          className="text-brand-gold min-h-[44px] min-w-[44px] px-2 text-sm underline-offset-2 hover:underline"
        >
          Undo
        </button>
      )}
      <span role="status" aria-live="polite" className="sr-only">
        {announcement}
      </span>
    </span>
  );
}
