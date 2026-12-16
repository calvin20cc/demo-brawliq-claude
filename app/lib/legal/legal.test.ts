import { describe, expect, it } from "vitest";

import {
  LEGAL,
  LEGAL_READY,
  formatLegalDate,
  legalProblems,
  policyRobots,
  staticSitemapPaths,
  type LegalFacts,
} from "./legal";

const READY: LegalFacts = {
  siteName: "BrawlIQ",
  entityName: "Acme Sports Inc.",
  contactEmail: "privacy@acmesports.io",
  jurisdiction: "the laws of the State of Delaware, USA",
  effectiveDate: "2027-01-15",
  lastUpdated: "2027-01-10",
};

describe("legalProblems", () => {
  it("accepts a complete, real set of facts", () => {
    expect(legalProblems(READY)).toEqual([]);
  });

  it.each([
    ["an empty entity name", { entityName: "  " }],
    ["a bracketed placeholder entity", { entityName: "[pending: legal entity name]" }],
    ["a TODO jurisdiction", { jurisdiction: "TODO" }],
    ["a REPLACE-ME value", { entityName: "REPLACE ME" }],
    ["lorem ipsum", { jurisdiction: "lorem ipsum" }],
    ["an example.com contact", { contactEmail: "privacy@example.com" }],
    ["a bracketed contact", { contactEmail: "[pending: privacy contact email]" }],
    ["an invalid email", { contactEmail: "not-an-email" }],
    ["a missing effective date", { effectiveDate: null }],
    ["a malformed effective date", { effectiveDate: "15/01/2027" }],
    ["an impossible date", { effectiveDate: "2027-13-45" }],
    ["a rolled-over date", { effectiveDate: "2027-02-30" }],
    ["a malformed lastUpdated", { lastUpdated: "yesterday" }],
  ])("flags %s", (_n, override) => {
    expect(legalProblems({ ...READY, ...override }).length).toBeGreaterThan(0);
  });
});

describe("placeholder detection is whole-word", () => {
  it("does not flag real names that merely contain todo/replace", () => {
    expect(legalProblems({ ...READY, entityName: "Todoist Ltd" })).toEqual([]);
    expect(legalProblems({ ...READY, entityName: "Replacement Sports LLC" })).toEqual([]);
  });
});

describe("the real LEGAL facts", () => {
  it("while LEGAL_READY is false: every unsupplied field is an explicit [pending: …] marker, never an invented value", () => {
    if (LEGAL_READY) return;
    expect(LEGAL.entityName).toMatch(/^\[pending: .+\]$/);
    expect(LEGAL.contactEmail).toMatch(/^\[pending: .+\]$/);
    expect(LEGAL.jurisdiction).toMatch(/^\[pending: .+\]$/);
    expect(LEGAL.effectiveDate).toBeNull();
    // …and the facts are correctly reported as NOT ready.
    expect(legalProblems(LEGAL).length).toBeGreaterThan(0);
  });

  it("LEGAL_READY can only be true when every fact is real (a placeholder can't ship as 'ready')", () => {
    if (LEGAL_READY) expect(legalProblems(LEGAL)).toEqual([]);
    else expect(legalProblems(LEGAL).length).toBeGreaterThan(0);
  });

  it("the site name is BrawlIQ and the draft date is a valid ISO date", () => {
    expect(LEGAL.siteName).toBe("BrawlIQ");
    expect(LEGAL.lastUpdated).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

describe("draft vs ready behaviour", () => {
  it("while pending the pages are noindex/nofollow and absent from the sitemap", () => {
    expect(policyRobots(false)).toEqual({ index: false, follow: false });
    expect(staticSitemapPaths(false)).toEqual([]);
  });

  it("once ready they are indexable and listed", () => {
    expect(policyRobots(true)).toEqual({ index: true, follow: true });
    expect(staticSitemapPaths(true)).toEqual(["/privacy", "/terms"]);
  });

  it("defaults to the real flag", () => {
    expect(policyRobots().index).toBe(LEGAL_READY);
    expect(staticSitemapPaths()).toEqual(LEGAL_READY ? ["/privacy", "/terms"] : []);
  });
});

describe("formatLegalDate", () => {
  it("formats an ISO date in UTC (no timezone drift)", () => {
    expect(formatLegalDate("2026-12-15")).toBe("15 December 2026");
    expect(formatLegalDate("2027-01-01")).toBe("1 January 2027");
  });
});
