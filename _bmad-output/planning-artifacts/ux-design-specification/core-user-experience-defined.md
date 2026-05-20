# Core User Experience (Defined)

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
