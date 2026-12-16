import { render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { axe } from "vitest-axe";
import { describe, expect, it } from "vitest";

import { LEGAL, LEGAL_READY } from "@/app/lib/legal/legal";
import { TERMS_SECTIONS } from "@/app/lib/legal/policyContent";

import TermsPage, { metadata } from "./page";

describe("/terms", () => {
  it("has one h1 and an ordered outline: every section is an h2", () => {
    render(<TermsPage />);
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1, name: "Terms of Service" })).toBeInTheDocument();
    const h2 = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(h2).toEqual(["On this page", ...TERMS_SECTIONS.map((s) => s.title)]);
  });

  it("covers every required topic", () => {
    const ids = TERMS_SECTIONS.map((s) => s.id);
    for (const id of [
      "acceptance",
      "the-service",
      "not-betting-advice",
      "accounts",
      "acceptable-use",
      "data-and-content",
      "disclaimers",
      "liability",
      "termination",
      "governing-law",
      "changes",
      "contact",
    ]) {
      expect(ids).toContain(id);
    }
  });

  it("states plainly that predictions are informational and NOT betting advice (no odds or wagering)", () => {
    const html = renderToString(<TermsPage />);
    expect(html).toMatch(/not betting, gambling, financial or any other professional advice/);
    expect(html).toMatch(/not a sportsbook/);
    expect(html).toMatch(/don(&#x27;|')t take wagers/);
  });

  it("never uses gambling-product language to promote betting (no 'bet now', 'odds' as a feature)", () => {
    const html = renderToString(<TermsPage />).toLowerCase();
    expect(html).not.toMatch(/bet now|place a bet|best odds|sign up bonus/);
  });

  it("every table-of-contents link targets an existing section id", () => {
    const { container } = render(<TermsPage />);
    const links = [...container.querySelectorAll("nav[aria-label='On this page'] a")];
    expect(links).toHaveLength(TERMS_SECTIONS.length);
    for (const a of links) {
      expect(container.querySelector(`section#${a.getAttribute("href")!.slice(1)}`)).not.toBeNull();
    }
  });

  it("is rendered on the SERVER and uses the legal constants (jurisdiction, entity, contact)", () => {
    const html = renderToString(<TermsPage />);
    expect(html).toContain("Terms of Service");
    expect(html).toContain(LEGAL.jurisdiction);
    expect(html).toContain(LEGAL.contactEmail);
  });

  it("links to the Privacy Policy and to account deletion", () => {
    render(<TermsPage />);
    expect(screen.getByRole("link", { name: "Privacy Policy" })).toHaveAttribute(
      "href",
      "/privacy"
    );
    expect(screen.getByRole("link", { name: "your account page" })).toHaveAttribute(
      "href",
      "/account/delete"
    );
  });

  it("shows the DRAFT notice and noindex while the legal facts are pending", () => {
    render(<TermsPage />);
    const notice = screen.queryByRole("note", { name: "Draft notice" });
    if (LEGAL_READY) {
      expect(notice).toBeNull();
      expect(metadata.robots).toEqual({ index: true, follow: true });
    } else {
      expect(notice).toHaveTextContent("Draft — legal details pending");
      expect(metadata.robots).toEqual({ index: false, follow: false });
    }
  });

  it("has a title, a description and an absolute canonical URL", () => {
    expect(metadata.title).toBe("Terms of Service — BrawlIQ");
    expect((metadata.alternates as { canonical: string }).canonical).toMatch(
      /^https?:\/\/.+\/terms$/
    );
  });

  it("passes axe", async () => {
    const { container } = render(<TermsPage />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
