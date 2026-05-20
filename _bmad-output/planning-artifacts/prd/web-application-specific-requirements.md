# Web Application Specific Requirements

### Project-Type Overview

BrawlIQ is a server-rendered web application optimized for both organic discovery and deep interactive analytics. The architecture must reconcile two pressures that pulled the current site apart: SEO requires server-rendered, crawlable, fast-loading pages; the analytical experience requires rich client-side interactivity for comparisons, custom visualizations, and AI-driven exploration. A hybrid SSR+islands model resolves both.

### Technical Architecture Considerations

- **Rendering model.** Hybrid SSR with React Server Components by default, client components for interactive islands (comparison, custom analytics, charts).
- **Routing.** App-router style with stable, canonical URLs per fighter, fight, and event. URLs designed to be league-agnostic from day one (the league enters the URL, not the codebase).
- **State.** Server-side data fetching for content. Client-side state limited to interaction (filters, comparison selections, custom-view editor).
- **API surface (internal).** Backend exposes query endpoints the frontend consumes; same endpoints serve future API/mobile surfaces (Vision tier). No public API in MVP.
- **Caching.** ISR / on-demand revalidation for fighter/fight/event pages — keyed off ingest events. Selective purge available to data ops (per Journey 5).
- **Image handling.** Optimized fighter portraits, event posters; modern formats (AVIF/WebP); lazy loading below the fold.

### Browser Matrix

| Browser | Minimum Supported |
|---|---|
| Chrome (desktop + Android) | latest 2 majors |
| Safari (macOS + iOS) | 16+ |
| Firefox (desktop) | latest 2 majors |
| Edge (Chromium) | latest 2 majors |

Out of scope: IE 11, legacy Edge, Safari < 16, Opera Mini, in-app browsers with no JS.

### Responsive Design

- **Mobile-first.** Layouts designed at 360px first, scaled up.
- **Breakpoints.** Conventional sm/md/lg/xl (use Tailwind defaults).
- **Touch ergonomics.** Tap targets ≥ 44px. Comparison and visualization tools must be operable on mobile — not relegated to desktop.
- **Orientation.** Portrait-first for mobile. Landscape is supported but not optimized for.

### Performance Targets

Performance targets at the web_app layer:

- **Core Web Vitals (p75 mobile)** on top page templates: LCP < 2.5s, INP < 200ms, CLS < 0.1.
- **First-load JS budget** for SEO-critical pages: < 150KB gzipped.
- **TTFB** from CDN-cached pages: < 200ms p75.
- **Interactive-island hydration** must not block content rendering.
- **Image budgets** enforced via build-time linting where practical.

### SEO Strategy

- **Crawlable inventory:** every fighter, every fight, every event, every weight class, every event series gets a unique canonical URL.
- **Server-rendered HTML** with the prediction, key stats, and a one-line summary in the initial response (not behind hydration).
- **Structured data:** `Person` schema for fighters, `Event` / `SportsEvent` schema for fight cards, `SportsTeam`/`Athlete` extensions as appropriate.
- **Internal linking:** dense linking between fighters, fights, events, weight classes — building a coherent topical graph the crawler can traverse.
- **Sitemap + robots.txt** generated and submitted at launch (current site has neither).
- **Meta:** unique titles and descriptions per page, generated from the underlying data (no boilerplate).
- **Open Graph + Twitter Cards** on every page for social shares.
- **Indexable on day one:** target ≥ 90% of inventory indexed by Google within 30 days of launch.

### Accessibility Level

- **Target:** WCAG 2.1 AA across the public site.
- **Keyboard navigation** for all interactive surfaces (comparison, filter, save).
- **Semantic HTML** for stat tables (proper `<table>` markup with headers — not div-grid hacks).
- **Color contrast** on the new branding palette meets AA against background variants.
- **Screen reader support:** charts and visualizations include text-equivalent summaries; ARIA live regions for AI-generated content updates.
- **Reduced-motion** preference respected for chart animations.
- **No accessibility-blocking choices** in the brand refresh (e.g., low-contrast brand colors used only as accents, never as load-bearing text/UI).

### Implementation Considerations

- **Framework choice:** Next.js (already scaffolded in this repo at the latest version) is the working assumption. Final stack decision belongs in the architecture doc.
- **Hosting:** edge-CDN-backed deployment (Vercel-like). Static and ISR pages cached at the edge; database queries hit a regional backend.
- **CI/CD:** preview deploys per branch, performance regressions surfaced in CI (Lighthouse or similar against a fixed set of representative pages).
- **Observability:** Web Vitals collected from real users (RUM), feed into a dashboard with alerts on regression.
- **Out-of-scope for MVP:** native features, CLI surface, offline mode, push notifications, service workers beyond basic asset caching.
