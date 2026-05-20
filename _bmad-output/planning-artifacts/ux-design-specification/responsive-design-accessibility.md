# Responsive Design & Accessibility

### Responsive Strategy

**Mobile-first, in earnest.** The mobile layout is canonical; desktop is a larger view of the same layout, not a separate design. Every component is designed at 360px width first and tested before scaling up.

**Desktop strategy:**

- Use the extra width for side-by-side patterns the mobile flow forces into vertical stacks. Comparison views become true side-by-side rather than stacked.
- Maximum content width 1280px — the page never feels like an empty hallway on ultrawide monitors.
- A subtle secondary nav row appears under the top bar on `lg+`, providing direct browse-tab access. Replaced by the bottom tab bar on mobile.

**Tablet strategy:**

- Tablet renders as enlarged mobile up to ~768px, then transitions to desktop layout for `md+`.
- Comparison view becomes side-by-side at `md`.
- Touch ergonomics persist — tap targets remain ≥44px (NFR-A2).

**Mobile strategy:**

- Bottom tab navigation (Home / Explore / Follows / Account) is permanent on mobile.
- Filter chips for SituationalSplits open in a bottom Sheet.
- Side-by-side stat grids collapse to vertical stat rows; favored-side gold accent persists.
- Fight hero stays editorial (serif title, prediction prominent) — never collapsed into a generic mobile card.

### Breakpoint Strategy

Standard Tailwind breakpoints, used consistently:

| Token | Width | Use |
|---|---|---|
| (default) | < 640px | Mobile portrait |
| `sm:` | ≥ 640px | Mobile landscape / very small tablets |
| `md:` | ≥ 768px | Tablet portrait — comparison view starts side-by-side here |
| `lg:` | ≥ 1024px | Desktop — secondary nav row appears, full layouts engage |
| `xl:` | ≥ 1280px | Wide desktop — content max-width caps; layout stops growing |
| `2xl:` | ≥ 1536px | Marketing/landing may use extra width; product pages do not |

**Principle: design transitions, not breakpoints.** Components shouldn't snap visibly between breakpoints; spacing, type, and column counts scale smoothly where possible.

**Touch ergonomics at all sizes:** 44px minimum tap target regardless of breakpoint. Hover-only interactions never load-bearing.

### Accessibility Strategy

**Target: WCAG 2.1 AA across the public site** (NFR-A1). AAA not pursued — it's rarely justified for consumer products and often forces design trade-offs that hurt the broader user base.

**Compliance scope:**

| Surface | Compliance level |
|---|---|
| Public marketing + content pages (fighter, fight, event, home) | WCAG 2.1 AA |
| Authenticated product surfaces (comparison, follows, custom views) | WCAG 2.1 AA |
| Admin dashboard (internal users only) | Best-effort AA; keyboard navigation required, screen-reader testing not gated |
| Decorative animations | Respect `prefers-reduced-motion` (NFR-A5) |

**Key accessibility considerations:**

- **Color contrast** — minimum 4.5:1 on normal text, 3:1 on large text and UI elements. Brand gold on dark BG = 6.8:1 (pass). `--brand-gold-deep` used when gold needs to sit on light surfaces.
- **Color independence** — prediction palette uses gold + neutral grey, no red/green. Position and opacity augment color encoding throughout.
- **Keyboard navigation** — all interactive elements reachable and operable. Focus order follows visual reading order. Skip-link "Skip to main content" on every page.
- **Focus indicators** — 2px gold outline on every focusable element. `outline: none` never used without a styled replacement.
- **Screen reader support** — semantic HTML throughout. Stats tables use real `<table>` markup with `<th>` headers. Charts include text-equivalent descriptions (NFR-A4). ARIA live regions for AI-generated content updates (Growth).
- **Touch targets** — minimum 44×44px (NFR-A2). Filter chip rows include padding to satisfy this on mobile.
- **Text scaling** — supports browser zoom up to 200% without layout breakage.
- **Forms** — labels always associated with inputs. Errors announced via `aria-live` polite regions. Required fields explicitly marked.
- **Motion** — `prefers-reduced-motion` respected for all animations: chart transitions, hover transitions, modal entrances.

### Testing Strategy

**Responsive testing**

- Real-device testing on at least one Android phone, one iPhone (current and 2-gen-old), one tablet. BrowserStack for OS/browser variants.
- Browser matrix per PRD: latest 2 versions of Chrome, Safari (incl. iOS), Firefox, Edge.
- Network throttling: slow-3G and fast-3G runs to validate Core Web Vitals targets (NFR-P1). CI runs Lighthouse against representative pages.
- Viewport-edge verification at 360px, 768px, 1024px, 1280px on every layout change.

**Accessibility testing**

- **Automated** — axe-core in CI; blocks PRs that introduce new violations.
- **Screen reader** — manual VoiceOver (iOS + macOS) on the critical journeys before any production release. NVDA spot-check on Windows.
- **Keyboard-only** — full critical-journey walkthroughs without a mouse. Required on every interactive surface.
- **Color-blindness simulation** — devtools or sim.daltonlens.org check on the prediction surface.
- **User testing** (post-MVP, when budget allows) — at least one user with assistive technology in usability rounds.

**Release gates**

- No PR ships with new axe violations or new Core Web Vitals regressions below "Good" thresholds (NFR-P5).
- Manual a11y checklist completed on the critical journeys before any version bump.

### Implementation Guidelines

**Responsive development**

- Tailwind v4 mobile-first prefixes (default = mobile, scale up via `sm:` / `md:` / `lg:` / `xl:`).
- `rem`-based spacing and type (Tailwind defaults). Raw `px` only for borders and 1–2px details.
- Container queries (`@container`) where component-level responsiveness is needed independent of viewport.
- Next.js `<Image>` for all fighter portraits, event posters, hero images. AVIF/WebP preferred. Explicit width/height to prevent CLS.
- DevTools emulation never substitutes for real-device verification.

**Accessibility development**

- Semantic HTML by default — `<nav>`, `<main>`, `<article>`, `<section>`, `<button>` (never `<div onclick>`). Stats tables use real `<table>` markup.
- Radix primitives (under shadcn/ui) ship accessibility — trust their `aria-*` attributes; never override blindly.
- Documented focus order per page template.
- `prefers-reduced-motion` checked in animation utilities — affects PerRoundTimeline, chart transitions, modal entrance, hover transitions.
- Screen-reader-only text via Tailwind's `sr-only` utility where visual users get context from layout.
- Form controls always have proper labels — no placeholder-as-label antipattern.
- Skip-to-content link is the first focusable element on every page.

**Performance constraints feeding accessibility**

- Hydration must not block content rendering — Server Components render the prediction first; interactive islands hydrate after.
- Charts use SVG (Recharts / Visx) not Canvas — keeps them keyboard- and screen-reader-accessible.
