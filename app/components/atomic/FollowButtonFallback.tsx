import { Star } from "lucide-react";

import { cn } from "@/app/lib/utils/cn";

// Shared with FollowButton so the Suspense fallback has the identical footprint (no layout shift).
export const followControlClass =
  "inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-md transition-colors";

export function FollowStarIcon({ filled }: { filled: boolean }) {
  return (
    <Star aria-hidden="true" size={20} strokeWidth={1.75} fill={filled ? "currentColor" : "none"} />
  );
}

// Suspense fallback for FollowButtonSlot: neutral, hidden from assistive tech, not interactive.
// Lives in its own module so server components can import it without pulling in the Server Actions.
export function FollowButtonFallback({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      data-testid="follow-button-fallback"
      className={cn(followControlClass, "text-text-muted opacity-60", className)}
    >
      <FollowStarIcon filled={false} />
    </span>
  );
}
