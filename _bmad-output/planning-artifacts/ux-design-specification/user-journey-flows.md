# User Journey Flows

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
