# Design Direction Decision

### Design Directions Explored

Four directions were rendered as mobile fight-page mockups in `_bmad-output/planning-artifacts/ux-design-directions.html`:

1. **Editorial Restraint** — generous whitespace, serif headlines, gold as a precise accent, prediction shown as a calm probability bar with the "why" as a serif italic pull-quote. The Athletic × FiveThirtyEight feel.
2. **Statline Dense** — compact newspaper density; gold band frames the prediction; stat grid directly below for depth above the fold. PFF energy.
3. **Card-Based Modular** — discrete cards with subtle borders, dashboard feel; easy to scan and extend with new modules. Linear / Stripe.
4. **Headline Hero** — magazine-cover treatment with a 96px serif display probability as the page's single big claim, supporting evidence below.

### Chosen Direction

**Editorial Restraint (01) as the base, with Statline Dense (02)'s compact stat-grid pattern adopted for the section below the hero.**

The hero region — fight title, prediction probability, confidence, "why," calibration — uses Direction 01's language: serif headlines, generous spacing, gold as a single precise accent, calibration printed in monospace as evidence. The stat-comparison region below adopts Direction 02's two-column stat grid for density: paired cells, tabular numerics, monospace labels, tight rhythm.

### Design Rationale

- **Direction 01 matches every emotional principle from Step 4** — sharp, trusted, restrained, fan-respecting. It earns trust through visual restraint rather than spending it on decoration.
- **Differentiation:** no MMA competitor looks anything like this. Sherdog is wiki-flat; UFC.com is promotional; tipster sites are gambling-coded. An editorial direction is the visual wedge.
- **Direction 04 was rejected as the base** despite its drama because the headline-hero treatment would suffocate fighter profile pages and the Growth-tier custom-viz builder where density is required. Spectacle on one surface, brittleness everywhere else.
- **Direction 03 was rejected** because the modular-card pattern reads "Linear clone" — generic SaaS dashboard rather than editorial sports product. Loses the wedge.
- **Direction 02 was kept partially** because its stat-grid pattern is the right information density for the below-the-hero region, even though its gold-band prediction frame reads slightly heavy. The hybrid keeps the editorial above and dense data below — matching the "generous at the hero, dense at the data" layout principle from Step 8.

### Implementation Approach

- **Hero pattern** uses Direction 01's mechanics: serif (Newsreader) for the fight title and the "why" pull-quote; gold accent left-border on the why; tabular sans-serif for the probability number; monospace mini-line for calibration evidence; thin probability bar with a confidence-range overlay; "no confident pick" treatment occupies the same vertical real estate when applicable.
- **Stat region** uses Direction 02's mechanics: two-column grid with vertical and horizontal borders, monospace labels above tabular values, favored fighter's column highlighted in brand gold per row independently (each row decides its own "favored" side based on the metric).
- **Page composition** generalizes beyond fight pages: fighter profiles use the same editorial hero (large fighter name, key signature stat as the "78%" equivalent) followed by the dense stat grid; comparison views use a doubled stat-grid pattern.
- **Custom-viz builder (Growth)** inherits the editorial-hero language for its toolbar and outputs, with the dense-grid pattern available as a viewer mode.
- **Page templates this design direction will inform:** FightPage, FighterPage, EventPage, ComparePage, HomeView (logged-in), and the SearchResults view. All carry the same hero pattern + dense data convention.
