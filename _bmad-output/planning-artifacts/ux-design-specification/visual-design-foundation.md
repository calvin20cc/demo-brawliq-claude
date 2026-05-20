# Visual Design Foundation

### Color System

Brand primaries derived from the existing logo (black mark on mustard-gold ground).

| Token | Value | Use |
|---|---|---|
| `--brand-gold` | `#C8962E` | Signature accent; primary brand color |
| `--brand-gold-soft` | `#D9AD4F` | Hover, lighter accents |
| `--brand-gold-deep` | `#A07820` | Pressed states, AA-safe on light |
| `--brand-ink` | `#0F0D0A` | Warm near-black for headings and the logo mark |
| `--paper` | `#F7F2E6` | Tinted off-white for light-mode surfaces |

Dark mode (default) uses warm near-black, not pure black, to honor the hand-drawn logo's warmth. Light mode is offered, not default.

**Dark mode tokens:**

| Token | Value | Use |
|---|---|---|
| `--bg` | `#0B0A08` | Base background (warm near-black) |
| `--surface` | `#15130F` | Card / panel surfaces |
| `--surface-2` | `#1F1C16` | Elevated surfaces (modals, popovers) |
| `--text` | `#F4F1EA` | Primary text — warm off-white |
| `--text-muted` | `#A8A29B` | Secondary text |
| `--border` | `#2A2620` | Subtle borders |

**Light mode tokens:**

| Token | Value | Use |
|---|---|---|
| `--bg` | `#FAF6EC` | Tinted paper |
| `--surface` | `#FFFFFF` | Cards |
| `--text` | `#0F0D0A` | Brand ink |
| `--text-muted` | `#5A554D` | Warm grey |

**Prediction palette** — by explicit design, contains no green or red. The favored fighter uses brand gold; the other side uses a warm neutral grey; confidence is rendered as a lighter-gold range band; "no confident pick" uses a warm slate.

**Functional colors** (used sparingly, never on prediction surfaces): success in muted forest, warning re-uses brand gold, danger uses desaturated rust (never gambling red), info uses slate.

### Typography System

Editorial serif paired with a clean grotesque sans for UI:

- **Display / headlines:** Newsreader (open source).
- **Body UI:** Geist (already in the Next.js scaffold).
- **Tabular numbers (stats, probabilities):** Geist Mono or Geist with `font-variant-numeric: tabular-nums`.

**Type scale** (modular, 1.25 ratio):

| Token | Size / Line height (px) | Use |
|---|---|---|
| `text-display` | 56 / 72 | Page heroes |
| `text-h1` | 40 / 56 | Section heads |
| `text-h2` | 28 / 36 | Subsections |
| `text-h3` | 22 / 28 | Card titles |
| `text-body-lg` | 18 / 28 | Prose paragraphs |
| `text-body` | 16 / 24 | Default body |
| `text-body-sm` | 14 / 20 | Captions, secondary |
| `text-stat` | 14 / 18 (tabular) | Stat values |
| `text-stat-hero` | 32 / 36 (tabular) | Hero probability ("78%") |
| `text-mono` | 14 / 20 (mono) | Inline code, IDs |

Line heights tighten on display sizes (1.1–1.2) and relax on body (1.5–1.6). Stat values use tabular numerals so columns align cleanly.

### Spacing & Layout Foundation

- 4px base unit (Tailwind default scale).
- One-column flow on mobile; 12-column grid on desktop; max content width 1280px.
- Generous at the hero (24–48px vertical rhythm), dense at the data (8–16px in stat tables and comparison views).
- Reading-line widths capped at ~70ch on prose blocks.

**Density modes per surface:**

- Hero / marketing surfaces: roomy, 24–48px vertical rhythm.
- Fighter profile / fight page: editorial above the fold, denser below.
- Comparison view: information-first, 12–16px rhythm.
- Custom-viz builder (Growth): tool-density, 8–12px rhythm.

### Accessibility Considerations

- Brand gold on dark background: contrast ratio ~6.8:1 (AA Normal pass). Pure brand gold never used as load-bearing body text on light surfaces; `--brand-gold-deep` substitutes when needed.
- Prediction palette is fully distinguishable for protanopia/deuteranopia (no red/green dependence); confidence uses opacity + position, not hue.
- Body base 16px; minimum non-decorative text 14px.
- Semantic HTML headings reflect hierarchy; tables use proper `<table>` markup per project-type requirements (no div-grid hacks).
- `prefers-reduced-motion` respected for chart animations and transitions.
- Visible 2px gold focus ring on all focusable elements; `outline: none` is never used without a replacement.
