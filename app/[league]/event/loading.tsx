import { EventCardSkeleton } from "@/app/components/composite/EventCard";

export default function EventDirectoryLoading() {
  return (
    <main className="bg-bg mx-auto max-w-7xl px-4 py-8">
      <div className="bg-surface-2 mb-8 h-10 w-48 animate-pulse rounded" aria-hidden="true" />

      {(["Upcoming", "Past"] as const).map((label) => (
        <div key={label} className="mb-12">
          <div className="bg-surface-2 mb-6 h-8 w-32 animate-pulse rounded" aria-hidden="true" />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 6 }, (_, i) => (
              <EventCardSkeleton key={i} />
            ))}
          </div>
        </div>
      ))}
    </main>
  );
}
