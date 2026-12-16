import { render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { axe } from "vitest-axe";
import { describe, expect, it } from "vitest";

import { LEGAL, LEGAL_READY } from "@/app/lib/legal/legal";
import { PRIVACY_SECTIONS } from "@/app/lib/legal/policyContent";

import PrivacyPage, { metadata } from "./page";

describe("/privacy", () => {
  it("has one h1 and an ordered outline: every section is an h2", () => {
    render(<PrivacyPage />);
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1, name: "Privacy Policy" })).toBeInTheDocument();
    const h2 = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(h2).toEqual(["On this page", ...PRIVACY_SECTIONS.map((s) => s.title)]);
  });

  it("covers every required topic with a stable anchor", () => {
    const ids = PRIVACY_SECTIONS.map((s) => s.id);
    for (const id of [
      "who-we-are",
      "what-we-collect",
      "cookies",
      "how-we-use",
      "legal-bases",
      "who-we-share-with",
      "retention",
      "your-rights",
      "security",
      "children",
      "changes",
      "contact",
    ]) {
      expect(ids).toContain(id);
    }
  });

  it("every table-of-contents link targets an existing section id", () => {
    const { container } = render(<PrivacyPage />);
    const links = [...container.querySelectorAll("nav[aria-label='On this page'] a")];
    expect(links).toHaveLength(PRIVACY_SECTIONS.length);
    for (const a of links) {
      const id = a.getAttribute("href")!.slice(1);
      expect(container.querySelector(`section#${id}`), id).not.toBeNull();
    }
  });

  it("is rendered on the SERVER: the full text is in the HTML without client JS", () => {
    const html = renderToString(<PrivacyPage />);
    expect(html).toContain("Privacy Policy");
    expect(html).toContain("Cookies and similar technologies");
    expect(html).toContain("brawliq_consent");
    expect(html).toContain("permanently purged 30 days after you delete");
    expect(html).toContain("Vercel Analytics");
  });

  it("describes the product truthfully: retention, processors, no marketing cookies, 12-month consent", () => {
    const html = renderToString(<PrivacyPage />);
    expect(html).toMatch(/24 hours/);
    expect(html).toMatch(/12 months/);
    expect(html).toMatch(/Supabase/);
    expect(html).toMatch(/Sentry/);
    expect(html).toMatch(/don(&#x27;|')t use any marketing or advertising cookies/);
    expect(html).toMatch(/do not sell your personal data/);
  });

  it("links to the features that implement the user's rights", () => {
    render(<PrivacyPage />);
    expect(screen.getByRole("link", { name: "export your data" })).toHaveAttribute(
      "href",
      "/account/data-export"
    );
    expect(screen.getByRole("link", { name: "delete your account" })).toHaveAttribute(
      "href",
      "/account/delete"
    );
    expect(screen.getAllByText(/Manage cookies/).length).toBeGreaterThan(0);
  });

  it("uses the legal facts from the single constants module (pending markers while not ready)", () => {
    const html = renderToString(<PrivacyPage />);
    expect(html).toContain(LEGAL.siteName);
    expect(html).toContain(LEGAL.contactEmail);
    expect(html).toContain(LEGAL.entityName.replace(/&/g, "&amp;"));
  });

  it("shows the visible DRAFT notice and noindex metadata while the legal facts are pending", () => {
    render(<PrivacyPage />);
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
    expect(metadata.title).toBe("Privacy Policy — BrawlIQ");
    expect(metadata.description).toMatch(/personal data/);
    expect((metadata.alternates as { canonical: string }).canonical).toMatch(
      /^https?:\/\/.+\/privacy$/
    );
  });

  it("shows the last-updated date in a <time> element", () => {
    const { container } = render(<PrivacyPage />);
    expect(container.querySelector(`time[datetime='${LEGAL.lastUpdated}']`)).not.toBeNull();
  });

  it("passes axe", async () => {
    const { container } = render(<PrivacyPage />);
    expect(await axe(container)).toHaveNoViolations();
  });
});
