import { FighterCardSkeleton } from "@/app/components/composite/FighterCard";
import { FilterChipsSkeleton } from "@/app/components/composite/FilterChips";

export default function FighterDirectoryLoading() {
  return (
    <main className="bg-bg mx-auto max-w-7xl px-4 py-8">
      <div className="bg-surface-2 mb-6 h-10 w-48 animate-pulse rounded" aria-hidden="true" />

      <div className="mb-6">
        <FilterChipsSkeleton />
      </div>

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
        {Array.from({ length: 24 }, (_, i) => (
          <FighterCardSkeleton key={i} variant="grid-card" />
        ))}
      </div>
    </main>
  );
}
