// Legal facts for the Privacy Policy and Terms (Story 5.10) — the ONE place they live.
//
// Calvin has not supplied the legal facts yet (entity name, privacy contact, governing law, effective
// date), so the product ships SAFE BY DEFAULT: `LEGAL_READY` is false, the unsupplied fields hold an
// explicit `[pending: …]` marker (never an invented value), and while it is false the policy pages
//   - show a visible "Draft — legal details pending" notice,
//   - are `noindex`, and
//   - are left out of the sitemap.
// Flipping `LEGAL_READY` to true is only possible once every field is real: `legalProblems()` is
// asserted by a test, so a placeholder can't reach production as "ready".
//
// LAUNCH CHECKLIST: supply the facts below → set LEGAL_READY = true → have counsel review the policy
// text in `policyContent.tsx` (it is a plain-language draft built from what the product actually
// does; it is not legal advice).

export const LEGAL_READY = false;

export interface LegalFacts {
  siteName: string;
  /** Legal entity that operates the site, e.g. "Acme Sports Inc." */
  entityName: string;
  /** Where privacy / legal requests go. */
  contactEmail: string;
  /** Governing law and venue for the Terms, e.g. "the laws of the State of Delaware, USA". */
  jurisdiction: string;
  /** ISO date (YYYY-MM-DD) the policies take effect; null while pending. */
  effectiveDate: string | null;
  /** ISO date (YYYY-MM-DD) the policy text was last revised. */
  lastUpdated: string;
}

const pending = (what: string): string => `[pending: ${what}]`;

export const LEGAL: LegalFacts = {
  siteName: "BrawlIQ",
  entityName: pending("legal entity name"),
  contactEmail: pending("privacy contact email"),
  jurisdiction: pending("governing law / jurisdiction"),
  effectiveDate: null,
  lastUpdated: "2026-12-15",
};

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const EMAIL = /^[^\s@[\]]+@[^\s@[\]]+\.[^\s@[\]]+$/;
// Whole words only, so a real name like "Todoist Ltd" or "Replacement Sports LLC" is not flagged.
const PLACEHOLDER =
  /\[|\]|\b(todo|tbd|replace(?:\s+me)?|lorem|ipsum)\b|example\.(com|org)|your[- ]company/i;

function isValidIsoDate(value: string | null): boolean {
  if (value === null || !ISO_DATE.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  // Round-trip: JS rolls 2027-02-30 over to March, so the formatted date must equal the input.
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

// Everything that would make `facts` unfit to be published as "ready". Empty = ready.
export function legalProblems(facts: LegalFacts): string[] {
  const problems: string[] = [];
  for (const key of ["siteName", "entityName", "jurisdiction"] as const) {
    const value = facts[key].trim();
    if (value === "") problems.push(`${key} is empty`);
    else if (PLACEHOLDER.test(value)) problems.push(`${key} is a placeholder`);
  }
  if (!EMAIL.test(facts.contactEmail) || PLACEHOLDER.test(facts.contactEmail)) {
    problems.push("contactEmail is not a real email address");
  }
  if (!isValidIsoDate(facts.effectiveDate)) problems.push("effectiveDate is missing or invalid");
  if (!isValidIsoDate(facts.lastUpdated)) problems.push("lastUpdated is missing or invalid");
  return problems;
}

// While the facts are pending the pages must not be indexed or listed.
export function policyRobots(ready: boolean = LEGAL_READY): { index: boolean; follow: boolean } {
  return { index: ready, follow: ready };
}

export function staticSitemapPaths(ready: boolean = LEGAL_READY): string[] {
  return ready ? ["/privacy", "/terms"] : [];
}

export function formatLegalDate(iso: string): string {
  return new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeZone: "UTC" }).format(
    new Date(`${iso}T00:00:00Z`)
  );
}
