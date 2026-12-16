import type { Metadata } from "next";

import { LEGAL, LEGAL_READY, formatLegalDate, policyRobots } from "@/app/lib/legal/legal";
import type { PolicySection } from "@/app/lib/legal/policyContent";

// PolicyPageTemplate (Story 5.10) — the shared, server-rendered shell for /privacy and /terms:
// one <h1>, a "last updated" line, a draft notice while the legal facts are pending, a table of
// contents with in-page anchors, then the sections. Pure server markup (no client JS, no cookies, no
// DB), so it prerenders statically.

function siteBase(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/$/, "");
}

export function policyMetadata(opts: {
  title: string;
  description: string;
  path: string;
}): Metadata {
  return {
    title: `${opts.title} — ${LEGAL.siteName}`,
    description: opts.description,
    alternates: { canonical: `${siteBase()}${opts.path}` },
    // Not indexed while the legal facts are pending (see app/lib/legal/legal.ts).
    robots: policyRobots(),
  };
}

export interface PolicyPageTemplateProps {
  title: string;
  intro: string;
  sections: PolicySection[];
}

export function PolicyPageTemplate({ title, intro, sections }: PolicyPageTemplateProps) {
  return (
    <main className="bg-bg mx-auto flex w-full max-w-3xl flex-col gap-8 px-4 py-8">
      <header className="flex flex-col gap-3">
        <h1 className="font-display text-h1 text-text">{title}</h1>
        <p className="text-text-muted text-body">{intro}</p>
        <p className="text-text-muted text-body-sm">
          Last updated{" "}
          <time dateTime={LEGAL.lastUpdated}>{formatLegalDate(LEGAL.lastUpdated)}</time>
          {" · "}
          Effective{" "}
          {LEGAL.effectiveDate ? (
            <time dateTime={LEGAL.effectiveDate}>{formatLegalDate(LEGAL.effectiveDate)}</time>
          ) : (
            <span>[pending: effective date]</span>
          )}
        </p>
      </header>

      {!LEGAL_READY ? (
        <div
          role="note"
          aria-label="Draft notice"
          className="border-brand-gold bg-surface text-text rounded border-l-4 p-4 text-sm"
        >
          <strong>Draft — legal details pending.</strong> This page describes how {LEGAL.siteName}{" "}
          works today, but the operating entity, contact details and governing law have not been
          finalised and the text has not yet had legal review. Items shown as{" "}
          <span className="font-mono">[pending: …]</span> will be filled in before launch.
        </div>
      ) : null}

      <nav aria-label="On this page" className="bg-surface rounded p-4">
        <h2 className="font-display text-h3 text-text mb-2">On this page</h2>
        <ol className="text-body-sm flex list-decimal flex-col gap-1 pl-5">
          {sections.map((s) => (
            <li key={s.id}>
              <a
                href={`#${s.id}`}
                className="text-brand-gold inline-flex min-h-[44px] items-center underline-offset-2 hover:underline"
              >
                {s.title}
              </a>
            </li>
          ))}
        </ol>
      </nav>

      <div className="flex flex-col gap-8">
        {sections.map((s) => (
          <section
            key={s.id}
            id={s.id}
            aria-labelledby={`${s.id}-title`}
            className="flex scroll-mt-20 flex-col gap-3"
          >
            <h2 id={`${s.id}-title`} className="font-display text-h3 text-text">
              {s.title}
            </h2>
            <div className="text-text-muted text-body [&_code]:bg-surface-2 [&_code]:rounded [&_code]:px-1 [&_p+p]:mt-3 [&_p+ul]:mt-3 [&_strong]:text-text [&_ul]:list-disc [&_ul]:space-y-2 [&_ul]:pl-5">
              {s.body}
            </div>
          </section>
        ))}
      </div>
    </main>
  );
}
