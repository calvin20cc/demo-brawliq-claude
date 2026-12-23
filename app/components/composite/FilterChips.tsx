"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";

export interface FilterChipsProps {
  weightClasses: string[];
  /** Rankings has no "retired" concept (AC1's activity window already covers it) — hide both. */
  showGender?: boolean;
  showStatus?: boolean;
}

const CHIP_INACTIVE =
  "bg-surface border border-border text-text-muted rounded-full px-3 py-1 text-body-sm hover:border-brand-gold transition-colors cursor-pointer";
const CHIP_ACTIVE =
  "bg-brand-gold text-bg rounded-full px-3 py-1 text-body-sm font-medium cursor-pointer";

function chip(active: boolean) {
  return active ? CHIP_ACTIVE : CHIP_INACTIVE;
}

export function FilterChips({
  weightClasses,
  showGender = true,
  showStatus = true,
}: FilterChipsProps) {
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();

  const activeWeightClass = searchParams.get("weightClass") ?? "";
  const activeGender = searchParams.get("gender") ?? "";
  const activeStatus = searchParams.get("status") ?? "";

  function navigate(key: string, value: string) {
    const params = new URLSearchParams(searchParams.toString());
    // Toggle: clicking the active chip clears it
    if (params.get(key) === value) {
      params.delete(key);
    } else {
      params.set(key, value);
    }
    // Any filter change resets cursor pagination
    params.delete("cursor");
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }

  return (
    <div role="group" aria-label="Filter fighters" className="flex flex-wrap gap-2">
      {/* Weight class chips */}
      {weightClasses.length > 0 && (
        <div role="group" aria-label="Filter by weight class" className="flex flex-wrap gap-2">
          {weightClasses.map((wc) => (
            <button
              key={wc}
              type="button"
              aria-pressed={activeWeightClass === wc}
              onClick={() => navigate("weightClass", wc)}
              className={chip(activeWeightClass === wc)}
            >
              {wc}
            </button>
          ))}
        </div>
      )}

      {/* Gender chips */}
      {showGender && (
        <div role="group" aria-label="Filter by gender" className="flex flex-wrap gap-2">
          {(
            [
              { value: "m", label: "Men" },
              { value: "f", label: "Women" },
            ] as const
          ).map(({ value, label }) => (
            <button
              key={value}
              type="button"
              aria-pressed={activeGender === value}
              onClick={() => navigate("gender", value)}
              className={chip(activeGender === value)}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {/* Status chips */}
      {showStatus && (
        <div role="group" aria-label="Filter by status" className="flex flex-wrap gap-2">
          {(
            [
              { value: "active", label: "Active" },
              { value: "retired", label: "Retired" },
            ] as const
          ).map(({ value, label }) => (
            <button
              key={value}
              type="button"
              aria-pressed={activeStatus === value}
              onClick={() => navigate("status", value)}
              className={chip(activeStatus === value)}
            >
              {label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function FilterChipsSkeleton() {
  return (
    <div aria-hidden="true" className="flex flex-wrap gap-2">
      {[80, 96, 64, 48, 72, 56].map((w) => (
        <span
          key={w}
          className="bg-surface-2 h-8 animate-pulse rounded-full"
          style={{ width: w }}
        />
      ))}
    </div>
  );
}
