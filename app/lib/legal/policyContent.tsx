import Link from "next/link";
import type { ReactNode } from "react";

import { LEGAL } from "./legal";

// The text of the Privacy Policy and the Terms (Story 5.10) as typed section lists, so the pages, the
// table of contents and the tests share ONE source.
//
// Accuracy rule: every statement here must match what the product actually does. When behaviour
// changes (cookies, processors, retention, deletion), change this file in the same PR. Anchors (`id`)
// are stable — the cookie-consent sheet and other pages link to `#cookies`, `#retention`,
// `#your-rights`.
//
// STATUS: a plain-language draft built from the code. It is not legal advice and must be reviewed by
// counsel before launch (see the launch checklist in legal.ts).

export interface PolicySection {
  id: string;
  title: string;
  body: ReactNode;
}

const link = "text-brand-gold underline-offset-2 hover:underline";

export const PRIVACY_SECTIONS: PolicySection[] = [
  {
    id: "who-we-are",
    title: "Who we are",
    body: (
      <p>
        {LEGAL.entityName} (&ldquo;we&rdquo;, &ldquo;us&rdquo;) operates {LEGAL.siteName}, a site
        for fighter statistics, fight breakdowns and calibrated predictions. This policy explains
        what personal data we handle, why, who else handles it, and the choices you have. Questions
        or requests: <span className="text-text">{LEGAL.contactEmail}</span>.
      </p>
    ),
  },
  {
    id: "what-we-collect",
    title: "What we collect",
    body: (
      <>
        <p>You can browse {LEGAL.siteName} without an account. If you create one, we handle:</p>
        <ul>
          <li>
            <strong>Account details</strong> — when you sign in with Google we receive your email
            address, your name, and an internal account identifier (through our authentication
            provider, Supabase). We do not receive your Google password.
          </li>
          <li>
            <strong>What you follow</strong> — the fighters, fights and events you choose to follow,
            and when.
          </li>
          <li>
            <strong>Requests you make</strong> — if you ask for a copy of your data or delete your
            account, we keep a minimal record that the request happened (see{" "}
            <a className={link} href="#retention">
              How long we keep data
            </a>
            ).
          </li>
          <li>
            <strong>Technical data</strong> — like most sites, our hosting provider processes
            standard request data (such as your IP address and browser type) to deliver and secure
            the site.
          </li>
        </ul>
        <p>
          We do not store which predictions or pages you view. If you allow analytics cookies, usage
          and error data are collected by the tools described under{" "}
          <a className={link} href="#cookies">
            Cookies and similar technologies
          </a>
          .
        </p>
      </>
    ),
  },
  {
    id: "cookies",
    title: "Cookies and similar technologies",
    body: (
      <>
        <p>
          <strong>Essential</strong> (always on — the site can&apos;t work without them):
        </p>
        <ul>
          <li>
            Session cookies that keep you signed in (their names start with <code>sb-</code>), set
            by our authentication provider.
          </li>
          <li>Your light/dark theme choice, stored in your browser.</li>
          <li>
            A cookie called <code>brawliq_consent</code> that remembers your cookie choices. It
            lasts 12 months, after which we ask again.
          </li>
        </ul>
        <p>
          <strong>Analytics</strong> (off until you say yes):
        </p>
        <ul>
          <li>
            Vercel Analytics — anonymous usage measurements such as page views and a few
            product-journey events (the first visit in a session, viewing a prediction, creating an
            account, following something for the first time). These events never include names,
            emails or the specific fighter or fight.
          </li>
          <li>Sentry — error reports that help us find and fix bugs in your browser.</li>
          <li>
            Session storage in your browser, used only after you accept analytics, so the same visit
            isn&apos;t counted twice.
          </li>
        </ul>
        <p>
          <strong>Marketing</strong>: we don&apos;t use any marketing or advertising cookies today.
          The setting exists so that, if we ever add them, they stay off until you choose.
        </p>
        <p>
          You can change your choices at any time with <strong>Manage cookies</strong> in the footer
          of every page. Turning analytics off stops further measurement immediately; it does not
          delete data that was already collected.
        </p>
      </>
    ),
  },
  {
    id: "how-we-use",
    title: "How we use your data",
    body: (
      <ul>
        <li>To create and secure your account and keep you signed in.</li>
        <li>
          To show your followed fighters&apos; upcoming bouts and recent results on your home page.
        </li>
        <li>To respond to your requests (export, deletion, questions).</li>
        <li>
          If you allow analytics: to understand how the site is used and to find and fix errors.
        </li>
        <li>To prevent abuse and meet our legal obligations.</li>
      </ul>
    ),
  },
  {
    id: "legal-bases",
    title: "Our legal bases",
    body: (
      <ul>
        <li>
          <strong>Consent</strong> — for optional analytics and error monitoring in your browser.
          You can withdraw it at any time with <em>Manage cookies</em> in the footer.
        </li>
        <li>
          <strong>Contract</strong> — to create your account, keep you signed in and provide the
          features you use, such as following fighters.
        </li>
        <li>
          <strong>Legitimate interests</strong> — to keep the service secure, prevent abuse and fix
          errors, balanced against your rights.
        </li>
        <li>
          <strong>Legal obligation</strong> — where the law requires us to keep or disclose
          information.
        </li>
      </ul>
    ),
  },
  {
    id: "who-we-share-with",
    title: "Who handles your data",
    body: (
      <>
        <p>
          We use a small number of service providers (&ldquo;processors&rdquo;) that handle data on
          our behalf. We do not sell your personal data.
        </p>
        <ul>
          <li>
            <strong>Supabase</strong> — database, sign-in and file storage (your account details,
            follows and data-export files).
          </li>
          <li>
            <strong>Google</strong> — the &ldquo;Sign in with Google&rdquo; flow.
          </li>
          <li>
            <strong>Vercel</strong> — hosting, and Vercel Analytics if you allow it.
          </li>
          <li>
            <strong>Sentry</strong> — error monitoring, if you allow it (server-side error
            monitoring runs on our servers regardless).
          </li>
        </ul>
        <p>
          These providers may process data in countries other than yours. We rely on the safeguards
          our providers offer for such transfers.
        </p>
      </>
    ),
  },
  {
    id: "retention",
    title: "How long we keep data",
    body: (
      <ul>
        <li>Account details and follows: while your account exists.</li>
        <li>
          If you delete your account: your follows and data exports are removed immediately, your
          profile is anonymized and your sign-in disconnected, and the rest of your data is
          permanently purged 30 days after you delete.
        </li>
        <li>
          Data exports: the download link expires after 24 hours, and the file is replaced by your
          next export or removed when you delete your account.
        </li>
        <li>
          A minimal record that an export or deletion request took place is kept for accountability.
          Once an account is purged, that record no longer identifies you.
        </li>
        <li>Cookie choices: 12 months.</li>
      </ul>
    ),
  },
  {
    id: "your-rights",
    title: "Your rights and choices",
    body: (
      <>
        <p>Depending on where you live, you may have the right to:</p>
        <ul>
          <li>
            <strong>Access and take a copy</strong> of your data —{" "}
            <Link className={link} href="/account/data-export">
              export your data
            </Link>{" "}
            when signed in.
          </li>
          <li>
            <strong>Delete</strong> your account and data —{" "}
            <Link className={link} href="/account/delete">
              delete your account
            </Link>{" "}
            when signed in.
          </li>
          <li>
            <strong>Withdraw consent</strong> to analytics cookies at any time with{" "}
            <strong>Manage cookies</strong> in the footer.
          </li>
          <li>
            <strong>Correct, restrict or object</strong> to our use of your data, or{" "}
            <strong>complain</strong> to your local data-protection authority — contact us at{" "}
            <span className="text-text">{LEGAL.contactEmail}</span>.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: "security",
    title: "Security",
    body: (
      <p>
        We protect your data with access controls and encryption in transit (HTTPS). Your follows
        and account details are only readable by you and by our systems that operate the service. No
        online service can guarantee absolute security.
      </p>
    ),
  },
  {
    id: "children",
    title: "Children",
    body: (
      <p>
        {LEGAL.siteName} is not directed at children under 16, and we don&apos;t knowingly collect
        their personal data. If you believe a child has created an account, contact us and we will
        delete it.
      </p>
    ),
  },
  {
    id: "changes",
    title: "Changes to this policy",
    body: (
      <p>
        We may update this policy as the product changes. The &ldquo;last updated&rdquo; date at the
        top shows the latest revision; for significant changes we will take reasonable steps to let
        you know.
      </p>
    ),
  },
  {
    id: "contact",
    title: "Contact us",
    body: (
      <p>
        {LEGAL.entityName} — <span className="text-text">{LEGAL.contactEmail}</span>
      </p>
    ),
  },
];

export const TERMS_SECTIONS: PolicySection[] = [
  {
    id: "acceptance",
    title: "Accepting these terms",
    body: (
      <p>
        By using {LEGAL.siteName} you agree to these terms and to our{" "}
        <Link className={link} href="/privacy">
          Privacy Policy
        </Link>
        . If you don&apos;t agree, please don&apos;t use the site. {LEGAL.entityName} operates{" "}
        {LEGAL.siteName}.
      </p>
    ),
  },
  {
    id: "the-service",
    title: "The service",
    body: (
      <p>
        {LEGAL.siteName} publishes fighter statistics, fight breakdowns and machine-learning
        predictions about the outcomes of professional combat-sports bouts. We may change, suspend
        or discontinue any part of the service at any time.
      </p>
    ),
  },
  {
    id: "not-betting-advice",
    title: "Predictions are informational — not betting advice",
    body: (
      <>
        <p>
          Predictions are statistical estimates for information and entertainment. They can be
          wrong, they are not guarantees, and they are{" "}
          <strong>not betting, gambling, financial or any other professional advice</strong>.
        </p>
        <p>
          {LEGAL.siteName} is not a sportsbook: we don&apos;t take wagers, publish betting odds or
          encourage gambling. Any decision you make based on the content is your own responsibility.
        </p>
      </>
    ),
  },
  {
    id: "accounts",
    title: "Your account",
    body: (
      <ul>
        <li>You sign in with Google. You are responsible for activity on your account.</li>
        <li>Keep your sign-in secure and tell us if you think it has been compromised.</li>
        <li>
          You can delete your account at any time from{" "}
          <Link className={link} href="/account/delete">
            your account page
          </Link>
          .
        </li>
      </ul>
    ),
  },
  {
    id: "acceptable-use",
    title: "Acceptable use",
    body: (
      <>
        <p>You agree not to:</p>
        <ul>
          <li>break the law or infringe anyone&apos;s rights;</li>
          <li>
            scrape, copy or resell the service&apos;s data at scale, or overload or disrupt it;
          </li>
          <li>circumvent security, rate limits or access controls;</li>
          <li>use the service to harass others or to attempt to gain unauthorized access.</li>
        </ul>
      </>
    ),
  },
  {
    id: "data-and-content",
    title: "Data, predictions and intellectual property",
    body: (
      <p>
        Fight records and statistics come from public sources and may contain errors or delays.
        Predictions and the way this site presents information are the work of {LEGAL.entityName}{" "}
        and its licensors and are protected by intellectual-property laws. You may view and share
        links to pages for personal, non-commercial use; other uses need our written permission.
      </p>
    ),
  },
  {
    id: "disclaimers",
    title: "Disclaimers",
    body: (
      <p>
        The service is provided &ldquo;as is&rdquo; and &ldquo;as available&rdquo;. To the extent
        the law allows, we make no promises that it will be accurate, complete, uninterrupted or
        error-free, and we disclaim all implied warranties.
      </p>
    ),
  },
  {
    id: "liability",
    title: "Limitation of liability",
    body: (
      <p>
        To the extent the law allows, {LEGAL.entityName} is not liable for indirect, incidental or
        consequential losses, or for any loss arising from decisions you make based on the
        service&apos;s content. Nothing in these terms limits liability that cannot be limited by
        law.
      </p>
    ),
  },
  {
    id: "termination",
    title: "Ending your use",
    body: (
      <p>
        You may stop using the service at any time. We may suspend or end access if you breach these
        terms or if we need to protect the service or other people. Sections that by their nature
        should survive (such as disclaimers and liability) continue after you stop.
      </p>
    ),
  },
  {
    id: "governing-law",
    title: "Governing law",
    body: (
      <p>
        These terms are governed by {LEGAL.jurisdiction}. Local consumer-protection laws that cannot
        be waived still apply to you.
      </p>
    ),
  },
  {
    id: "changes",
    title: "Changes to these terms",
    body: (
      <p>
        We may update these terms. The &ldquo;last updated&rdquo; date at the top shows the latest
        revision, and continuing to use the service after a change means you accept it.
      </p>
    ),
  },
  {
    id: "contact",
    title: "Contact us",
    body: (
      <p>
        {LEGAL.entityName} — <span className="text-text">{LEGAL.contactEmail}</span>
      </p>
    ),
  },
];
