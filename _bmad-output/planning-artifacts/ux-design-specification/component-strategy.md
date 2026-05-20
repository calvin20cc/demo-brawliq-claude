# Component Strategy

### Design System Components (from shadcn/ui)

The shadcn/ui set covers everything generic. Adopted directly, restyled via Tailwind tokens to match the visual foundation.

| Category | Components from shadcn/ui |
|---|---|
| Inputs & forms | Button, Input, Label, Form, Select, Combobox, Command (cmdk), Switch, Checkbox, Radio Group, Slider |
| Overlays | Dialog, AlertDialog, Sheet, Drawer, Popover, Tooltip, HoverCard |
| Navigation | Tabs, Accordion, Breadcrumb, Navigation Menu, Dropdown Menu |
| Surfaces | Card, Separator, Scroll Area, Aspect Ratio, Skeleton |
| Feedback | Toast / Sonner, Progress |
| Display primitives | Badge, Avatar, Table (base) |

These ship accessibility, keyboard navigation, and focus management out of the box — we never reinvent them.

### Custom Components

Components without an off-the-shelf equivalent. Specified at the level a designer/developer can build from.

#### PredictionBar

- **Purpose.** Visualize a fight prediction as a horizontal probability bar with confidence-range overlay.
- **Anatomy.** Track (surface-2), filled portion (brand-gold), confidence band overlay (gold-soft at ~30% opacity), optional inline percentage labels.
- **States.** Default · Confidence-low · No-confident-pick (replaces with NoConfidentPick) · Result-revealed (post-fight, with outcome marker).
- **Variants.** `large` (fight hero) · `inline` (compact) · `result` (with outcome dot).
- **Accessibility.** `role="img"`, `aria-label` reading "BrawlIQ favors {fighter} with {probability}% probability." Non-color-dependent.

#### PredictionWhy

- **Purpose.** Display the model's one-line "why" as an editorial pull-quote.
- **Anatomy.** Italic serif (Newsreader), 16–17px, padded-left with a 2px brand-gold left border.
- **States.** Default · Loading (skeleton) · Absent (omitted).
- **Content guidelines.** ≤12 words. Subject-first. No hedging.

#### CalibrationLine

- **Purpose.** Show model accuracy on the relevant subset as evidence, not jargon.
- **Anatomy.** Single line of monospace, 10–11px, muted color. Format: `Calibration: {pct}% on {subset} · n={count}`.
- **States.** Default · Low-data · Absent.

#### StatGrid

- **Purpose.** Dense two-column display of paired stats between two fighters.
- **Anatomy.** CSS grid with borders, monospace labels above tabular-numeral values, favored side highlighted in brand gold per row.
- **States.** Default · Hover-row · Tapped-row (expands situational drawer).
- **Variants.** `paired` (MVP default) · `single` · `quad` (future).
- **Accessibility.** Renders as `<table>` with `<th>` for labels; favored side communicated via `aria-label`, not color alone.

#### StatRow

- **Purpose.** Single-stat side-by-side row used in compare views and fight pages.
- **Anatomy.** Three columns (left value, centered label, right value); favored side in gold weight-600.
- **States.** Default · Hover · Tapped (expands).

#### FightHero

- **Purpose.** The editorial above-the-fold hero on a fight page.
- **Anatomy.** Composes Kicker → fight title (serif h1) → meta → PredictionBar → PredictionWhy → CalibrationLine.
- **States.** Default · No-confident-pick.
- **Variants.** `fight-page` · `event-card-row`.

#### NoConfidentPick

- **Purpose.** First-class UI state for when the model has no confident pick. Same visual weight as a prediction.
- **Anatomy.** Replaces PredictionBar. Body: "BrawlIQ doesn't have a confident pick on this one." Sub-line in monospace explaining.

#### FollowButton

- **Purpose.** Toggle fighter/fight in user's follows with instant inline state change.
- **Anatomy.** Star icon (outline → gold-filled), optional label, inline undo for ~5s.
- **States.** Unfollowed · Followed · Toggling (optimistic) · Error.
- **Accessibility.** `aria-pressed`; label reads "Follow/Unfollow {fighter name}."

#### FighterCard

- **Purpose.** Compact display of a fighter for directories, search, follows list.
- **Anatomy.** FighterAvatar + name + record + key stat. Optional inline FollowButton.
- **Variants.** `list-row` · `grid-card` · `mini` (search suggestion).

#### FightCard

- **Purpose.** Compact display of a fight for event pages and home feed.
- **Anatomy.** Two FighterAvatars + names, inline PredictionBar (compact), one-line PredictionWhy, kicker.
- **States.** Upcoming · Live (Growth) · Past-result.
- **Variants.** `event-list` · `home-feed` · `card-walkthrough`.

#### EventCard

- **Purpose.** Event listing card for upcoming/past events.
- **Anatomy.** Event name (serif h3), date/venue (mono kicker), main-event line, card-size indicator.
- **States.** Upcoming · This-week · Past.

#### ProbabilityBadge

- **Purpose.** Small inline probability indicator.
- **Variants.** `large` · `inline` · `mini`.

#### PerRoundTimeline

- **Purpose.** Visualize per-round strike/control/significant-strike density.
- **Anatomy.** Horizontal stacked bar per round, color-encoded in gold + neutral tones (never red/green).
- **States.** Default · Comparison · Empty.

#### SituationalSplits

- **Purpose.** Toggle group + result panel for filtering stats by stance/era/round.
- **Anatomy.** ToggleGroup of filter chips above StatRow/StatGrid result panel.
- **States.** Default · Filtered · Empty · Loading.

#### ComparisonView template

- **Purpose.** Doubled stat-grid layout for `/compare` URLs.
- **Anatomy.** Two FighterAvatars + names, inline PredictionBar, StatGrid (paired), SituationalSplits toggle row.
- **Variants.** `shared-link` (read-only) · `interactive`.

#### ShareableLinkCopy

- **Purpose.** Generate and copy a public URL with toast confirmation.
- **States.** Default · Generating · Copied · Error.

#### AdminJobStatus

- **Purpose.** Admin dashboard component for ingest job status (Journey 5).
- **Anatomy.** Job name, last-run timestamp, status indicator, error trace preview, action buttons (Re-run / Inspect / Purge cache).
- **States.** Healthy · Failing · Running · Stale.
- **Visibility.** Admin-only; role-gated.

#### CustomVizCanvas (Growth)

- **Purpose.** User-built visualization surface (FR39/40).
- **Anatomy.** Filter strip + chart canvas (Visx) + save/load/share affordances.
- **Onboarding.** Contextual entry via "Save this view" inside a normal comparison — never a top-level menu.

#### AskBrawlIQ (Growth)

- **Purpose.** Contextual natural-language query input (FR41).
- **Anatomy.** Single-line input with editorial placeholder, grounded answer rendered below with provenance pills.
- **States.** Idle · Querying · Answered · Refused.
- **Constraint.** Embedded contextually in data views, never as a global chatbot.

#### NarrativeExplainer (Growth)

- **Purpose.** Generated narrative panel explaining a prediction or matchup (FR42).
- **Anatomy.** Serif body, ~80–160 words, inline provenance pills linking to supporting stats. Mono disclaimer: "Generated from BrawlIQ data."
- **States.** Default · Loading · Refused (when grounding data is missing) · User-flagged.

### Component Implementation Strategy

- All custom components styled via Tailwind tokens from the Visual Foundation. No inline color literals.
- Where shadcn/ui has a relevant primitive, custom components compose on top of it rather than replace.
- Local UI state via React; server state via the standard data layer (SWR or React Query — final choice in architecture doc).
- Animation uses Tailwind transition utilities; respects `prefers-reduced-motion` (NFR-A5).
- Every custom component is documented in Storybook (or Ladle) with default, edge, error, and skeleton states visible side-by-side. Visual regression checks in CI on representative compositions.

### Implementation Roadmap

**MVP Phase 1 — highest-leverage, unblocks all critical journeys:**

- PredictionBar
- PredictionWhy
- CalibrationLine
- StatGrid (paired variant)
- StatRow
- FollowButton
- FighterCard (list-row + grid-card)
- FightCard (event-list + home-feed)
- FightHero
- NoConfidentPick

**MVP Phase 2 — supporting (rounds out MVP templates):**

- FighterAvatar
- EventCard
- ProbabilityBadge
- SituationalSplits
- ComparisonView template
- ShareableLinkCopy
- AdminJobStatus
- PerRoundTimeline

**Growth Phase 3 — unlocks Journey 2 (Sara) and AI-native exploration:**

- CustomVizCanvas
- AskBrawlIQ
- NarrativeExplainer
