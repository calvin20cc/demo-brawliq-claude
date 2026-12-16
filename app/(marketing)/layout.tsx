import type { ReactNode } from "react";

// (marketing) route group — public, static content pages (Story 5.10: /privacy and /terms). The
// group adds no URL segment. The root layout already renders the TopNav, the footer and the consent
// UI, so this layout only exists to give the group a home (and a place for future marketing pages);
// each page renders its own <main>.
export default function MarketingLayout({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
