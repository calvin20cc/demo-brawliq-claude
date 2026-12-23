// The ingest sources the admin dashboard always lists (Story 6.2), even before they have run.
//
// The Python worker's registry (`SOURCES` in packages/ingest/ingest/sources/__init__.py) can't be
// imported from TypeScript, so this is a second list: ADD A SOURCE IN BOTH PLACES. Only SCHEDULED
// sources belong here — `example` is a dev fixture and is deliberately absent. Any other source name
// that appears in `ingest_runs` is still shown (see mergeSources), so a manual run is never hidden.
export const INGEST_SOURCES = ["ufcstats"] as const;

// Known sources first (in their declared order), then any others seen in the data, A→Z.
// Trimmed, de-duplicated, empty names dropped.
export function mergeSources(known: readonly string[], seen: readonly string[]): string[] {
  const clean = (list: readonly string[]) => list.map((s) => s.trim()).filter((s) => s !== "");
  const out: string[] = [];
  for (const s of clean(known)) if (!out.includes(s)) out.push(s);
  const extra = clean(seen)
    .filter((s) => !out.includes(s))
    .sort((a, b) => a.localeCompare(b));
  for (const s of extra) if (!out.includes(s)) out.push(s);
  return out;
}
