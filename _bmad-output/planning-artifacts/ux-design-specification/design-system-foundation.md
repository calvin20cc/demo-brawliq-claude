# Design System Foundation

### Design System Choice

**Tailwind CSS v4 + shadcn/ui (Radix UI primitives)** — a themeable foundation that balances brand differentiation with implementation speed for a small team.

For data visualization: **Recharts** for standard charts, hand-built SVG components for BrawlIQ-specific prediction UI, and (Growth tier) **Visx** for the user-built custom-viz canvas.

### Rationale for Selection

- Tailwind v4 is already scaffolded in the project; shadcn/ui is its natural Next.js pairing.
- We own 100% of styling — no Material/Ant look imposed on an editorial sports analytics brand.
- Radix primitives underneath give accessibility-for-free on common patterns (dialog, dropdown, accordion, tabs).
- shadcn/ui components are copy-paste into our codebase, not npm-locked — ideal for the heavy customization the prediction surface requires.
- Small-team friendly: shipped recipes for common components, customizable source for the unusual ones.

### Implementation Approach

1. **Foundation layer** — Tailwind v4 (configured); shadcn/ui CLI for on-demand component generation.
2. **Tokenize the brand** — colors, typography, spacing, radii in `tailwind.config`; gambling-restraint palette explicitly avoids red/green semantics for predictions.
3. **Build BrawlIQ-specific atomic components** — prediction bar, confidence interval indicator, calibration plot, per-round timeline, stat-density table, fighter card.
4. **Compose pages from atoms** — FighterPage, FightPage, EventPage, ComparePage, HomeView.
5. **Component playground** (Storybook or Ladle) for documentation and visual-regression guardrails.

### Customization Strategy

- Theme tokens centralized in Tailwind config; everything brand-related references tokens, never hardcoded values.
- Dark mode is default (preserves brand continuity from current black-themed site); light mode supported.
- shadcn/ui components copied into the codebase and modified directly to match the brand; no theming-via-props patterns.
- Recharts themed via Tailwind tokens; Visx (Growth) introduced when the custom-viz builder ships.
