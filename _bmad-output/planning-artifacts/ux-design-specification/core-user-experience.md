# Core User Experience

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
