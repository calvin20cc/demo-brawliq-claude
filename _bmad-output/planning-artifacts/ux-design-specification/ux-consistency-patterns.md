# UX Consistency Patterns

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
