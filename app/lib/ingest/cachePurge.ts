// Pure cache-purge input validator (Story 6.3). No I/O — `app/actions/adminCache.ts` calls the
// real `revalidatePath`/`revalidateTag` for whatever this classifies as `paths`/`tags`.
//
// Only the app's REAL route and tag shapes are accepted (grep-verified against the queries that
// set cacheTag(), 2026-12): a free-typed path or tag that doesn't match one of these is rejected,
// never silently dropped — a typo should be visible, not a no-op.

// Lives here, not in the "use server" adminCache.ts, because a "use server" file may only export
// async functions — a plain string constant there breaks the whole module's exports at build time.
export const AUDIT_ACTION_CACHE_PURGE = "admin.cache.purge";

export const KNOWN_TAGS = ["fighters", "events", "predictions", "ratings"] as const;
export type KnownTag = (typeof KNOWN_TAGS)[number];

export const PURGE_MAX_ITEMS = 20;

const SLUG = "[a-z0-9](?:[a-z0-9-]*[a-z0-9])?";
const PATH_PATTERNS: RegExp[] = [
  new RegExp(`^/${SLUG}/fighter/${SLUG}$`),
  new RegExp(`^/${SLUG}/fight/${SLUG}/${SLUG}$`),
  new RegExp(`^/${SLUG}/event/${SLUG}$`),
];
const ENTITY_TAG_PATTERNS: RegExp[] = [
  new RegExp(`^fighter:${SLUG}$`),
  new RegExp(`^fight:${SLUG}:${SLUG}$`),
  new RegExp(`^event:${SLUG}$`),
];

export interface RejectedEntry {
  value: string;
  reason: "unknown-shape" | "too-many";
}

export interface ParsedPurgeInput {
  paths: string[];
  tags: string[];
  rejected: RejectedEntry[];
}

function classify(entry: string): "path" | "tag" | null {
  if (PATH_PATTERNS.some((re) => re.test(entry))) return "path";
  if (ENTITY_TAG_PATTERNS.some((re) => re.test(entry))) return "tag";
  if ((KNOWN_TAGS as readonly string[]).includes(entry)) return "tag";
  return null;
}

export function parsePurgeInput(raw: string | undefined | null): ParsedPurgeInput {
  const entries = (raw ?? "")
    .split(/[\n,]/)
    .map((s) => s.trim())
    .filter((s) => s !== "");

  const paths: string[] = [];
  const tags: string[] = [];
  const rejected: RejectedEntry[] = [];

  for (const entry of entries) {
    if (paths.length + tags.length >= PURGE_MAX_ITEMS) {
      rejected.push({ value: entry, reason: "too-many" });
      continue;
    }
    const kind = classify(entry);
    if (kind === "path") paths.push(entry);
    else if (kind === "tag") tags.push(entry);
    else rejected.push({ value: entry, reason: "unknown-shape" });
  }

  return { paths, tags, rejected };
}
