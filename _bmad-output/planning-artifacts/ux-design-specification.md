---
stepsCompleted:
  - step-01-init
  - step-02-discovery
  - step-03-core-experience
  - step-04-emotional-response
  - step-05-inspiration
  - step-06-design-system
  - step-07-defining-experience
  - step-08-visual-foundation
  - step-09-design-directions
  - step-10-user-journeys
  - step-11-component-strategy
  - step-12-ux-patterns
  - step-13-responsive-accessibility
  - step-14-complete
workflowStatus: complete
completedAt: 2026-05-20
inputDocuments:
  - _bmad-output/planning-artifacts/prd.md
workflowType: 'ux-design'
project_name: 'demo-brawliq-claude'
user_name: 'Calvin'
date: '2026-05-19'
---

# UX Design Specification demo-brawliq-claude

**Author:** Calvin
**Date:** 2026-05-19

---

<!-- UX design content will be appended sequentially through collaborative workflow steps -->

## Executive Summary

### Project Vision

BrawlIQ is a modern, design-forward MMA analytics web platform that gives fans prediction-plus-depth in seconds, with trust mechanisms surfaced in the experience. The redesign reconciles two product identities — content site (SEO-driven discovery) and data tool (interactive exploration) — on a single mobile-first surface. Existing branding (logo, name) carries forward; everything else is refreshed.

### Target Users

- **Primary: MMA fans.** Tech-comfortable consumer audience. Mobile-heavy, especially Thurs–Sun during fight weeks. Arrive with a specific fighter or fight in mind, often via Google search.
- **Secondary: fighters** scouting opponents and **bettors** researching picks. Different motivations, similar information needs, similar devices.

### Key Design Challenges

1. **Dual identity (content site + data tool)** on a single navigation.
2. **Prediction visualization** that reads analytical, not gambling-coded.
3. **Information density on mobile** for per-round and situational stats.
4. **Onboarding the custom-viz builder** (Growth tier) for fans with no "I can build a chart" mental model.
5. **AI-native UX without chatbot stigma** — grounded, provenance-tagged, not bolted-on assistant.

### Design Opportunities

1. **Visually distinct in a stale market** — competitors look 2010.
2. **Greenfield prediction surface** — define the pattern for the category.
3. **Honesty-as-UX** — calibration and confidence as trust scaffolding.
4. **Mobile-first stat density** — competitors are desktop-first; their mobile experiences are afterthoughts.
5. **"No betting" positioning** felt across IA, language, and visual design.

## Core User Experience

### Defining Experience

A fan arrives at a fight or fighter page, sees the BrawlIQ prediction with its confidence in context, and explores enough to either accept it or build a counter-view. The atomic interaction is "view a prediction in context"; everything else flows from getting that surface right.

### Platform Strategy

- Web only; no native app in MVP.
- Mobile-first, touch-primary. Fight-week behaviors are phone-dominant.
- Modern evergreen browsers per PRD matrix.
- No offline; no real-time / live in-fight data in MVP.

### Effortless Interactions

1. Google → fight page → prediction visible above the fold, mobile, <1s.
2. Any fighter name is a tap to that fighter's page; any two fighters reach a comparison in one tap.
3. One-tap follow; no modal, no confirmation, undo inline.
4. Sign-in is one tap (Google OAuth); home view appears immediately afterwards with follows surfaced.
5. Site-wide search from every page; suggestions in <100ms; diacritics handled correctly.

### Critical Success Moments

1. **SEO landing moment** — first-time fan from Google; fast, modern, prediction visible. Primary acquisition channel; bounce here is fatal.
2. **First follow** — the moment a free user becomes a returning user. Must be one tap; anything more loses them.
3. **Return moment** — logged-in fan returns next fight week; their follows are surfaced at the top of the home view.
4. **Comparison click** — selecting a second fighter; comparison view renders with prediction and key stats in <500ms (NFR-P4).
5. **First custom view (Growth)** — the moment the product flips from "stats site" to "tool they own."

### Experience Principles

1. **Prediction-forward.** ML insight is above the fold on every fight or comparison page. Users never have to "find" the prediction.
2. **Honesty in plain sight.** Confidence, calibration, and "no confident pick" are first-class UI elements, not hidden tooltips.
3. **Mobile is the canvas.** Designed phone-first; desktop is a larger version of the same canonical layout.
4. **Tools and content cross-link both ways.** Dual identity (data tool + content site) is held together by linking, not mode-switching.
5. **Quiet about gambling.** Restraint is the brand. No odds language, no moneyline color-coding, no sportsbook links.

## Desired Emotional Response

### Primary Emotional Goals

1. **Sharp.** Using BrawlIQ feels like reading a respected MMA analyst's column — not a betting tipster, not a fan blog.
2. **Trusted.** Honesty mechanisms (calibration, confidence intervals, "no confident pick" states) make users feel BrawlIQ respects their intelligence. This is the feeling that survives a wrong prediction.
3. **In control.** Follows, comparison, and (Growth) custom views let users shape the experience rather than be shaped by it.

Supporting: **curious** (depth rewards exploration), **connected** ("for fans like me").

### Emotions to Avoid

- Hype / anxiety — no urgency UI, no countdown timers, no breaking-news patterns.
- Gambling-coded — no moneyline colors, no odds language, no sportsbook UI.
- Wiki-dry — escape Sherdog's encyclopedic flatness.
- Chatbot-y — AI surfaces feel like an analyst's tool, not conversational.
- Patronizing — never explain MMA to the user; the audience knows the sport.

### Emotional Journey

| Stage | Desired Feeling |
|---|---|
| First arrival from Google | Intrigued — "different kind of MMA site" |
| Viewing the prediction | Confident — "sharp read on this fight" |
| Going deeper | Rewarded — every dig produces something new |
| First follow | Invested — "this is my BrawlIQ now" |
| Returning fight week | Anticipated — routine includes a BrawlIQ check |
| Model is wrong | Respected, not deceived — uncertainty was visible |
| First custom view (Growth) | Empowered — "I can shape this how I want" |

### Micro-Emotions

Trust > skepticism · confidence > confusion · accomplishment > frustration · curiosity > boredom · belonging > isolation.

### Design Implications

- **Trust** → calibration and confidence intervals first-class on every prediction surface; explicit "no confident pick" treatment; visible model-accuracy history.
- **Sharp / analytical** → editorial typography, restrained color, generous whitespace, no aggressive gradients or shadows.
- **In control** → save/follow/build affordances visible, never hidden; undo always available; persistent comparison and custom-view state.
- **Curious** → data-driven "related" cross-links (not engagement-bait); unique stats highlighted with light editorial framing.
- **Engaged, not anxious** → no countdown timers, no urgency notifications, no live-scoreboard patterns. Fight-week amplification is editorial.
- **Restraint from gambling** → brand-neutral colors on probability bars; never use "lock," "play," "pick," "edge" in their gambling sense; no outbound sportsbook links even when a user might expect them.

### Emotional Design Principles

1. **Show uncertainty plainly.** The trust mechanism that survives wrong predictions.
2. **Reward the curious.** Depth is the engagement engine — digging always pays off.
3. **Let restraint be the voice.** What we don't do is as much of the feeling as what we do.
4. **Information density without coldness.** Editorial typography and pacing turn a stats site into a reading experience.
5. **Fan-respecting tone.** Assume the audience knows MMA; never over-explain.

## UX Pattern Analysis & Inspiration

### Inspiring Products Analysis

**Primary inspirations** — products that solve adjacent problems beautifully:

1. **Pro Football Focus (PFF)** — closest functional analog. Their grade system established the visual language for "a number that says something" in football the way BrawlIQ's prediction needs to in MMA. Lessons: signature metric as hero, methodology transparency, dense-but-readable player pages, mobile-respectful.
2. **FiveThirtyEight / ABC News election forecasts** — canonical model for "calibrated probabilities shown honestly." Confidence intervals, model accuracy tracking, restrained design. Spiritual parent of BrawlIQ's "honesty in plain sight" principle.
3. **Baseball Savant (MLB Statcast)** — deep stats tool with situational splits, custom queries, and high-quality visualization. Closest reference to "data tool" identity. Lessons: how to layer information density without overwhelming.
4. **The Athletic** — sharp editorial sports content, beautiful typography, restraint over hype, mobile-first. Lessons: voice and tone for the "respected analyst feel."

**Secondary references** — adjacent UX problems we will face:

5. **Linear** — modern product feel, information density done well, keyboard-first power-user affordances alongside friendly defaults. Lessons: how to scale from casual to power user on one surface.
6. **Stripe Dashboard** — analytical-not-conversational AI features ("Ask Stripe"). Lessons for Growth-tier AI: grounded answers with provenance, not chatbot fluff.
7. **Strava** — personal-data-as-storytelling, follow-based home feed, no toxic gamification despite being competitive. Lessons: personalization without anxiety.

### Transferable UX Patterns

**Adopt directly:**

- **From PFF** — signature-metric-as-hero pattern; methodology transparency affordance; per-weight-class detail pages.
- **From FiveThirtyEight** — calibration tracking surfaced in-product; probability bars with confidence intervals; "the model says X but here's why it might be wrong" framing.
- **From Baseball Savant** — filterable situational splits; named/saveable queries (foreshadowing Growth's custom views).
- **From The Athletic** — editorial typography stack; reading-experience pacing on otherwise data-heavy pages.

**Adapt:**

- **From Linear** — keyboard-power-user affordances, but de-emphasized. MMA fans aren't engineers, so this is a "discoverable depth" pattern, not default-visible.
- **From Stripe Dashboard** — grounded-AI-with-provenance pattern, but introduced contextually inside data views rather than as a top-level "Ask BrawlIQ" surface.
- **From Strava** — follow-driven home feed, *without* social leaderboards or comparison-with-friends gamification. BrawlIQ's "social" surface is read-only shareable views, not feed dynamics.

### Anti-Patterns to Avoid

1. **Sherdog / Tapology wiki-flat layouts** — no information hierarchy; mobile is the desktop site shrunk; user has no entry-point cue; navigation is a fire-hose of links. Avoid undifferentiated hyperlink soup and treating mobile as an afterthought.
2. **UFC.com / ESPN MMA promotional framing** — breaking-news urgency, "main event" countdown UI, content competing with podcasts and YouTube. Avoid editorial urgency patterns and hype-driven hero treatments.
3. **Boutique MMA prediction sites and tipster Twitter** — gambling-coded colors (green wins / red losses), odds language, affiliate sportsbook integrations, no calibration disclosure. Avoid every visual and verbal pattern from this category.
4. **Generic AI-stapled-on dashboards** — chatbot UI bolted on, low-quality answers without grounding, "AI assistant" framing. Avoid treating AI as a sidebar; never a chatbot interaction model.
5. **Engagement-bait sports apps** — "trending now," "people are reading," push notifications for non-actionable events. Avoid all of these.

### Design Inspiration Strategy

**What to adopt:** signature-metric hero (PFF); calibration and confidence display (538); situational-splits builder foreshadow (Baseball Savant); editorial typography pacing (The Athletic).

**What to adapt:** discoverable keyboard depth (Linear); contextual grounded AI (Stripe); follows-driven home without leaderboards (Strava).

**What to avoid:** wiki-flat IA (Sherdog), hype framing (UFC.com), gambling visual language (tipster sites), bolted-on chatbot AI, engagement-bait patterns.

## Design System Foundation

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

## Core User Experience (Defined)

### Defining Experience

**"Read a fight, with the model's homework shown."**

A user lands on a fight page (most often from Google), and within seconds sees the BrawlIQ prediction, the one-line *why*, and the supporting stats arranged so they can either accept the model's read or push back with their own analysis. The fan describes BrawlIQ as "Sherdog plus a forecast that actually shows its work."

### User Mental Model

Fans arrive with a question: "what happens in this fight?" Their existing answer paths are records sites, podcasts, betting odds, and Twitter. BrawlIQ collapses all four into one surface — a forecast plus the model's reasoning plus the underlying data, in a fan-respecting voice without the gambling framing.

Confusion risks:

- "Calibration" must do its work visually, never requiring explanation.
- "Confidence interval" reads as gambling-coded if presented as ±points; presented as a visual range instead.
- "Custom view" (Growth) needs a contextual entry point, not a top-level menu item — fans have no "I can build a chart" mental model yet.

### Success Criteria for the Core Interaction

| Signal | Threshold |
|---|---|
| Prediction visible without scroll on mobile from search landing | <1s render |
| One-line "why" visible without tapping | Always inline |
| Drill into a specific supporting reason | ≤2 taps from prediction |
| Comparison view loads with prediction and key stats | <500ms (NFR-P4) |
| Follow a fighter | Single tap, inline undo |
| Model "no confident pick" state | First-class, not hidden |

### Novel vs. Established Patterns

- Fight preview page, side-by-side comparison — established; we execute them better.
- ML prediction with confidence + calibration shown in-product — novel for MMA. 538 / PFF set the pattern in other domains.
- "Homework shown" framing — novel editorial twist; the prediction is presented like an analyst's argument, not an oracle's verdict.
- Custom-view builder (Growth) — novel for MMA; needs onboarding via contextual surface, not top-level menu.

### Experience Mechanics

**Initiation.** Most arrivals are organic search landings on a fight or fighter page. Page content is the start; no explicit begin gesture.

**Interaction (mobile, above the fold on a fight page):**

- Two fighter portraits and names.
- Prediction: probability bar with favored fighter in brand color (not green); other side brand-neutral grey (not red).
- One-line *why*: ≤12 words from the model's top features.
- Confidence: visual range overlay on the probability bar.

**Interaction (below the fold):**

- Side-by-side stat breakdown.
- Tap "Compare deeper" → comparison view.
- Tap a fighter name → fighter profile.
- Inline follow (star icon, single tap).

**Feedback.** The prediction itself is the primary feedback. Stat rows are interactive — tap reveals tooltip with situational context. The probability bar reveals model accuracy on the relevant weight class as evidence, not jargon. "No confident pick" gets the same typographic weight as a prediction would.

**Completion.** Implicit. Next affordances: follow fighter, share comparison, next-on-the-card navigation, or (for returning users) other followed fighters' upcoming bouts on home view.

## Visual Design Foundation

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

## Design Direction Decision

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

## User Journey Flows

### Journey 1 — Discovery & First Follow

Primary acquisition flow: organic search landing → engagement → conversion to logged-in user.

```mermaid
flowchart TD
    A[Google search:<br/>'Topuria vs Holloway prediction'] --> B[Land on Fight Page<br/>SSR, <1s mobile]
    B --> C{Prediction visible<br/>above the fold?}
    C -->|No → bounce| Z[Lost user]
    C -->|Yes| D[Scan prediction<br/>+ one-line why]
    D --> E{Curious to go deeper?}
    E -->|No → leaves| Y[Returning visitor<br/>future tracking]
    E -->|Yes| F[Tap stat row<br/>or fighter name]
    F --> G[See per-round /<br/>situational detail]
    G --> H{Want to keep up<br/>with this fighter?}
    H -->|Yes| I[Tap 'Follow ★']
    I --> J{Authenticated?}
    J -->|No| K[Google OAuth<br/>one-tap modal]
    J -->|Yes| L[Follow toggled,<br/>inline undo]
    K --> L
    L --> M[Continue on page<br/>OR redirected to Home]
    M --> N[Next fight week:<br/>direct return to brawliq.com]
    N --> O[Home view shows<br/>followed fighter's<br/>upcoming bouts]
    O --> P[Returning fan loop]
```

**Critical points.** The bounce gate at C is the redesign's load-bearing moment. The OAuth flow at K must not interrupt the page they were reading; on return the user lands back where they followed from, not on a generic "welcome" screen.

### Journey 2 — Fighter Comparison

Core data-tool action. Two fighter profiles converge into one comparison surface.

```mermaid
flowchart TD
    A[Entry: fighter page<br/>or search] --> B[Tap 'Compare with...']
    B --> C[Compare drawer opens<br/>with search field]
    C --> D{Type opponent name}
    D --> E[Suggestions appear<br/>in <100ms]
    E --> F[Select opponent]
    F --> G[Comparison View loads<br/>in <500ms p95]
    G --> H[See prediction<br/>+ side-by-side stats]
    H --> I{Want to share<br/>this comparison?}
    I -->|No → keep exploring| J[Tap individual stats<br/>for deeper context]
    I -->|Yes| K[Tap 'Share']
    K --> L[Public URL copied<br/>to clipboard]
    L --> M[Recipient opens link<br/>no account required]
    J --> N{Want a saved view?<br/>Growth tier only}
    N -->|No| O[Continue exploring]
    N -->|Yes Growth| P[Tap 'Save view'<br/>→ Custom Analytics flow]
```

**Critical points.** Speed at G is the data-tool credibility moment. The share-link at L is a viral mechanism. The Growth branch at N is the discovery vector for the custom-viz builder.

### Journey 3 — Event Card Walkthrough

Multi-fight browsing pattern. A bettor or methodical fan works through an entire card.

```mermaid
flowchart TD
    A[Entry: event page<br/>via Google or home] --> B[See full card list<br/>top-to-bottom]
    B --> C[Each fight row shows:<br/>fighters, prediction %,<br/>1-line why]
    C --> D[Tap first fight]
    D --> E[Fight page with<br/>full prediction + stats]
    E --> F{Form an opinion?}
    F -->|Convinced by model| G[Note pick, return to card]
    F -->|Disagree or unsure| H[Tap into comparison<br/>or fighter pages]
    H --> I[Build counter-view<br/>from stats]
    I --> G
    G --> J{Next fight on card?}
    J -->|Yes| K[Tap 'Next on the card']
    K --> E
    J -->|No, card done| L[Returns Sunday post-fights]
    L --> M[Event page now shows<br/>actual results vs predictions]
    M --> N[Calibration intuition<br/>builds over weeks]
```

**Critical points.** Per-fight friction must be minimal. The "Next on the card" affordance at K is what makes the flow tolerable. The post-fight retro at M compounds trust over time.

### Journey 4 — Returning Fan Home

The retention loop. The "earned return" payoff for following.

```mermaid
flowchart TD
    A[Direct entry:<br/>brawliq.com] --> B{Authenticated?}
    B -->|No| C[Marketing home<br/>w/ event highlights]
    C --> D[CTA: 'Sign in to<br/>track your fighters']
    D --> E[OAuth flow]
    E --> F[Authenticated home]
    B -->|Yes| F
    F --> G[Top section:<br/>followed fighters'<br/>upcoming bouts]
    G --> H[Section 2:<br/>recent results<br/>for followed fighters]
    H --> I[Section 3:<br/>this week's events]
    I --> J{Found something<br/>to dig into?}
    J -->|Yes| K[Tap fighter or fight<br/>→ enter Journey 1 or 2]
    J -->|No| L[Leaves, returns<br/>next fight week]
```

**Critical points.** Section ordering at G/H/I is the retention contract. If followed fighters don't appear above the fold, the home view feels generic and the "follow" action loses meaning.

### Journey 5 — Admin Incident Response

Internal operations flow. Lower visual investment, tight functional requirements.

```mermaid
flowchart TD
    A[Slack alert fires:<br/>'UFCStats parse error'] --> B[Click link → Admin Dashboard]
    B --> C{Authenticated as admin?}
    C -->|No| D[OAuth + role check]
    D --> E[Dashboard]
    C -->|Yes| E
    E --> F[See failed job<br/>with error trace]
    F --> G[Inspect source HTML<br/>via admin tools panel]
    G --> H[Patch parser in repo,<br/>deploy hot-fix]
    H --> I[Manual re-run for<br/>affected event]
    I --> J{Ingest succeeded?}
    J -->|No → loop| F
    J -->|Yes| K[Trigger selective<br/>cache/CDN purge<br/>for affected pages]
    K --> L[Verify users see<br/>correct data]
    L --> M[Log incident<br/>+ update runbook]
    M --> N[Add parser regression<br/>test for new pattern]
```

**Critical points.** Steps B → F must be one click — when ingest is broken, time-to-context matters. The "selective cache purge" at K avoids the cost of a full-cache purge.

### Journey Patterns

**Navigation patterns**

- **Cross-link convention:** fighter names everywhere are links to that fighter's page; fight headers are links to fight pages; event names are links to event pages. No exceptions.
- **Context preservation:** users are never returned to a generic landing after a sub-flow (OAuth, save view, share). They go back to where they were, with state preserved.
- **No deep-link breaks:** every page in the journey graph is a canonical URL safe to share, bookmark, or return to.

**Decision patterns**

- **Prediction → drill-in:** going deeper is tap-on-stat, not a separate "explore" button. Data is the affordance.
- **Account-gate avoidance:** auth is requested only at the moment of intent (follow, save view), never preemptively. No "sign up to continue" walls before value is delivered.
- **Calibration as context-not-jargon:** anywhere a prediction appears, the calibration line appears nearby in a smaller mono treatment — never modal, never explained with prose.

**Feedback patterns**

- **Instant inline state changes** — follow, unfollow, save: UI updates immediately; server confirms in background; inline undo offered for ~5 seconds.
- **Performance as feedback** — fast renders communicate "the tool is working." Long loads in prediction surfaces erode trust faster than any visible loader.
- **Absence as message** — "BrawlIQ doesn't have a confident pick on this one" is a deliberate UI state, not an error. Same typographic weight as a confident prediction.

### Flow Optimization Principles

1. **Minimize steps to first value.** Fight page → prediction visible: zero taps.
2. **Don't gate value behind auth.** First-time visitors see the prediction and depth; "Follow to come back" is value-driven, not friction.
3. **Preserve context across micro-flows.** OAuth, share, save — none of them yank the user out of where they were.
4. **Make returning users feel like returning users.** Home view is unmistakably "yours" within one viewport: your fighters, your upcoming, your recent.
5. **Treat model uncertainty as a first-class flow state.** "No confident pick" is not an error path; it's a normal page state with equal visual investment.

## Component Strategy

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

## UX Consistency Patterns

### Button Hierarchy

Three tiers. One primary per surface, never two.

| Tier | Visual | When | Example |
|---|---|---|---|
| **Primary** | Filled brand-gold on warm-dark, brand-ink text | One per surface — the "commit" action | "Compare deeper" · "Save view" · "Follow" when hero CTA |
| **Secondary** | Outline (1px gold), gold text, transparent fill | Supporting actions | "Share" alongside "Compare" · "View fighter" |
| **Tertiary** | Text-only, gold, underline-on-hover | Inline navigational actions, in-prose links | "See all fighters" · "Why this prediction?" |
| **Destructive** | Outline rust (`--danger`), rust text — never solid red | Always paired with confirmation Dialog | "Remove all follows" |

Mobile: Primary and Secondary stretch to 100% width inside their container, never less than 44px tap target. Tertiary stays inline.

Every tier has Default / Hover / Active / Focused / Disabled / Loading states. Focus ring is 2px gold (NFR-A2). Loading replaces label with a spinner without changing dimensions.

### Feedback Patterns

| Pattern | When |
|---|---|
| **Toast (Sonner)** | Non-blocking confirmations: "Following Topuria" · "Comparison copied" · "View saved" |
| **Inline state change** | Toggles and saves. UI updates immediately; server confirms in background. Inline undo for 5s. |
| **Empty-state component** | When a list/grid has no items. Warm copy + suggested action. |
| **Error banner (page-level)** | Blocking failures only. Includes Retry. Uses rust-toned `--danger`, never gambling red. |
| **Dialog (AlertDialog)** | Reserved for destructive confirmations. |
| **Refusal state (AI, Growth)** | When grounding data is missing, render a refusal in plain serif text — never an error, never a hallucinated answer. |

**Never used:** confetti, celebratory animations, "Awesome!" microcopy, push-style modal popups for non-critical events.

**Voice.** Calm, sentence-case, no exclamation points. "Following Topuria." not "✓ Followed!"

### Form Patterns

BrawlIQ has minimal forms — OAuth replaces account forms, follows are 1-tap, custom-viz uses chips and toggles instead of text. Forms are mostly for search and (Growth) custom-view naming.

| Element | Pattern |
|---|---|
| Field layout | Label above the input. No floating labels. |
| Input style | shadcn `Input`, surface-2 background, 1px border, 8px radius. Focus ring 2px gold. |
| Validation timing | On blur for first validation. Inline thereafter — never on every keystroke. |
| Error message | Below the field, rust-toned, 13px mono. Clear corrective action. |
| Helper text | Below the field, muted, 12px. Used to set expectations. |
| Submit button | Primary tier; disabled until required fields are valid; loading-state on submit. |
| Cancel | Tertiary or close icon; never as prominent as submit. |
| OAuth | One button: "Continue with Google." No alternate paths in MVP. |

### Navigation Patterns

**Top navigation (every page, all viewports):**

- Left: BrawlIQ wordmark links to `/`.
- Center (desktop) / collapsed (mobile): Search affordance (cmdk-style global search via shadcn `Command`).
- Right: Sign in (visitor) / Avatar + dropdown (authenticated).

**Section navigation (desktop only):** horizontal sub-nav on browse pages — Fighters · Events · Upcoming · Past · (Growth) Saved Views. Mobile uses a bottom sheet menu instead.

**Bottom navigation (mobile only):** four icons — Home / Explore / Follows / Account. Active tab gets a gold underline above the icon. Tap targets ≥ 44px.

**Breadcrumbs:** shadcn `Breadcrumb`, appear on deep pages, truncate intelligently on mobile (first + ellipsis + current).

**Search:**

- Keyboard shortcut `/` opens the cmdk panel on desktop.
- Suggestions in <100ms, ranked by fighter relevance with fights and events grouped beneath.
- Recent searches appear when input is empty (logged-in users only).
- Diacritics normalized in matching.

### Modal & Overlay Patterns

| Pattern | Use case |
|---|---|
| **Dialog (centered modal)** | Blocking destructive confirms only. Rare. |
| **Sheet (slide-in from right)** | Mobile compare-from-this-page picker; situational-splits chips overflow; (Growth) custom-viz settings. |
| **Popover** | Inline contextual info — calibration explainer, stat tooltips. |
| **HoverCard** | Desktop-only previews on hover (fighter quick-look). |
| **Toast** | Confirmations. |
| **Drawer (slide-up from bottom, mobile)** | Filter chips, sort controls, share options. |

**Never used:** full-screen takeovers, interstitial modals for non-critical content, "Welcome!" onboarding modals.

**Dismissibility.** Every overlay has visible close affordance + ESC + backdrop click (except AlertDialog destructive confirms which require explicit Cancel/Confirm).

### Empty States & Loading States

| State | Treatment |
|---|---|
| Loading content (fighter page, comparison) | Skeleton matching the final layout. No spinners on content surfaces. |
| Loading action (save view, share) | Spinner inside the button; button stays the same size; rest of page interactive. |
| Empty (no matches in search) | Warm copy: "No fighters matching 'jone smitth' — check spelling, or browse by weight class." Includes tertiary "browse" link. |
| Empty (no fights match filters) | Warm copy: "No fights match these filters. Loosen the date range or weight class." Includes "Clear filters" tertiary action. |
| Empty (no follows yet) | Warm copy on home: "You're not following anyone yet. Tap the star on any fighter to start." Faint star icon, not punishing emptiness. |
| Skeleton timing | Render immediately on navigation; never a blank screen for more than 100ms. |

**Voice for empty states.** Calm, helpful, sentence-case. Never apologetic, never overly cheerful.

### Search & Filtering Patterns

**Global search (cmdk):**

- Trigger: search icon in top nav, or `/` keyboard shortcut.
- Grouped suggestions: Fighters · Fights · Events · (Growth) Saved Views.
- Each suggestion is keyboard-navigable; Enter selects, Esc dismisses.
- Last item: "View all results for '{query}'" → SearchResults page.

**On-page filters (e.g., SituationalSplits):**

- ToggleGroup chips for categorical filters (stance, weight class, era).
- "Reset filters" tertiary action always visible when filters are applied.
- Active filters render with gold accents; inactive are muted.
- Filter changes update the result panel optimistically; loading skeleton appears for ~150ms if slow.

**Mobile.** Filters open in a Sheet (slide-up drawer) so chips don't crowd the result panel.

### Prediction-Specific Patterns

Reinforcing consistency for the patterns unique to BrawlIQ.

| Pattern | Rule |
|---|---|
| **Probability bar coloring** | Favored: brand-gold. Other: warm neutral grey. Never red/green/team-colors. |
| **Confidence display** | Lighter-gold overlay band on the probability bar, never a separate "±5%" text label alone. |
| **Calibration line** | Always within visual proximity of any prediction. Monospace, muted, ≤60 chars. |
| **No-confident-pick** | Same vertical real estate, same typographic weight as a confident prediction. Body in serif, sub-line in mono. |
| **One-line "why"** | Italic serif (Newsreader), 2px gold left border, ≤12 words, no hedging language. |
| **Result-revealed (post-fight)** | Small marker dot on the probability bar showing actual outcome. Neutral colors, never red/green. |
| **Generated narrative (Growth)** | Always paired with provenance pills linking to supporting data. Always tagged "Generated from BrawlIQ data." |

### Pattern Documentation Practices

- Every pattern documented in Storybook/Ladle as a standalone story with default, edge, and dark-mode views.
- Implementation notes alongside each pattern: which Tailwind tokens, which shadcn primitives, accessibility requirements (`aria-*` attributes, keyboard interactions).
- Visual regression in CI catches pattern drift before it ships.
- Pattern library is the source of truth — designers and engineers reference the same canonical examples.

## Responsive Design & Accessibility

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
