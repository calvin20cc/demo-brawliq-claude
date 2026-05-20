# User Journeys

### Journey 1 — Marcus, the Fight-Week Fan (primary, happy path)

**Who.** 32, software engineer in Toronto, three years of UFC fandom, watches every card.

**Opening scene.** Friday night before UFC 320. Marcus is curious about a featherweight fight he hasn't followed closely. He Googles *"Topuria vs Holloway prediction"* and lands on a BrawlIQ fight page.

**Rising action.** The page loads in under a second, mobile-optimized. The BrawlIQ ML prediction is the hero: **78% Topuria, decision** with a one-line "why" — striking output edge across recent fights. Below it, a side-by-side stat breakdown. He taps Topuria's name, lands on the fighter page, and finds a stat he's never seen before: significant-strike differential by round. He's hooked.

**Climax.** Account creation in two taps (Google OAuth). He follows both fighters.

**Resolution.** Saturday night, mid-card, he checks the prediction against what's happening. Sunday morning he returns to see whether BrawlIQ was right. The next fight week, his logged-in home view shows him both fighters' upcoming bouts before he even thinks to search.

**Capabilities revealed.** SSR/SEO fight + fighter pages; prominent prediction with one-line explanation; deep per-round stat breakdowns; fast mobile experience; one-click auth (Google); follow + personalized home view.

### Journey 2 — Sara, the Returning Fan Who Felt Burned (primary, edge case)

**Who.** 28, marketing manager, casual MMA fan, used BrawlIQ for two months after launch then drifted away when a high-confidence prediction went the wrong way.

**Opening scene.** UFC 320 is coming up. She types brawliq.com directly into her browser. She's skeptical.

**Rising action.** Her saved follows are still there. Her favorite, Tatiana Suarez, has a fight booked. The prediction page now shows confidence intervals and the model's historical calibration ("BrawlIQ predictions hit at 68% accuracy on women's 115lb"). Sara realizes the platform's honesty has improved. She wants to dig deeper — specifically how Suarez performs against southpaws.

**Climax.** She finds the custom analytics builder, filters Suarez's strike accuracy by opponent stance, and sees a clear pattern. She saves the view.

**Resolution.** The saved view becomes a permanent reference for her. Trust is rebuilt. She becomes a power user, returning weekly even outside fight weeks.

**Capabilities revealed.** Persistent account state across long gaps; prediction confidence + model-calibration display; user-customizable analytics builder; situational splits (stance, weight class, era); save/load custom views.

### Journey 3 — Devon, the Active Fighter (secondary)

**Who.** Regional bantamweight in Phoenix, five UFC fights, training out of a small gym, scouts every opponent.

**Opening scene.** His opponent for his next fight is announced — a fighter he's never faced. His coach mentions BrawlIQ as a scouting tool.

**Rising action.** Devon searches his opponent on BrawlIQ. The fighter page shows striking landing rates, takedown defense, position-time averages, and signature combinations. He uses the comparison view to put his own profile next to his opponent's. He spots a tendency: his opponent's striking output drops sharply after round 1.

**Climax.** He saves the comparison and shares it with his coach via a link — no account needed to view.

**Resolution.** BrawlIQ becomes a routine part of his fight camp. He tells his teammates.

**Capabilities revealed.** Searchable fighter directory (including lesser-known fighters); fighter-vs-fighter comparison; granular per-round stats; public shareable view links (read-only without account); mobile usability (he's looking in the gym between rounds).

### Journey 4 — Jake, the Methodical Bettor (secondary)

**Who.** Recreational bettor, places small bets on most cards, prides himself on actually doing the research.

**Opening scene.** Thursday afternoon before a Friday card. He has two hours to work through every fight.

**Rising action.** He opens the event page on BrawlIQ — every fight on the card listed top-to-bottom, each with the BrawlIQ prediction and a one-line explanation. For close fights, he opens the comparison view to form his own opinion. He builds a custom visualization comparing main-event fighters' Q4 performance. He places his picks externally (BrawlIQ has no betting integration and never will).

**Climax.** Sunday morning he comes back to see which BrawlIQ signals correlated best with results. He starts to develop his own sense of which model outputs to trust.

**Resolution.** He becomes a returning power user on a weekly cadence, treating BrawlIQ as his research tool. He never expects odds or affiliate links — and respects the site more for not offering them.

**Capabilities revealed.** Event/card page with full card view; prediction explanations on every fight; comparison view; custom visualization builder; explicit non-presence of odds/affiliate (a positioning choice that shows up in IA, not as a feature).

### Journey 5 — Priya, the Data Ops Engineer (internal / admin)

**Who.** BrawlIQ's data engineer. Owns the ingest pipeline.

**Opening scene.** Sunday morning after UFC 320. Slack alert fires: *"UFCStats event-page parse error. Three fights from last night's card missing results."* Users will start hitting stale pages within the hour.

**Rising action.** She opens the admin dashboard. The failed scrape is visible with the specific error. She inspects the live UFCStats event page — they've changed the HTML structure of the results table. She patches the parser, re-runs the ingest for that event, and verifies the three fights now have correct results.

**Climax.** She triggers a targeted cache purge for the affected event and fighter pages. Within five minutes, users see correct data.

**Resolution.** She logs the incident, adds a parser regression test against the new HTML pattern, and updates the runbook. Total incident duration: 22 minutes.

**Capabilities revealed.** Ingest job observability + alerting; admin dashboard with per-source job status; manual re-run capability; selective cache/CDN purge; runbook + audit log.

### Journey Requirements Summary

**Discovery & SEO** (Journeys 1, 3)

- Server-rendered fighter / fight / event pages indexed in Google
- Searchable fighter directory covering both stars and lesser-known fighters
- One-line prediction explanations on every fight page (good for search snippets too)

**The hero experience: predictions** (Journeys 1, 2, 4)

- Prediction shown prominently on fight pages and comparison views
- Confidence interval + model calibration visible (honesty as a trust feature)
- Per-fight reasoning, even if terse

**Fighter & comparison depth** (Journeys 1, 3)

- Fighter detail page with per-round, situational, and uncommon stats
- Side-by-side fighter comparison
- Granularity competitors don't offer (round-by-round, opponent-stance, etc.)

**Personalization** (Journeys 1, 2)

- One-click auth (Google OAuth at minimum)
- Follow fighters and fights
- Logged-in home view driven by follows
- State persists across long gaps

**Customization** (Journeys 2, 4 — Growth-tier)

- Custom analytics view builder
- Save / load / name custom views
- Share-link for views (read-only)

**Event & card browsing** (Journey 4)

- Event page listing every fight on a card
- Per-fight prediction inline on the event page

**Sharing** (Journeys 3, 4)

- Public shareable URLs for comparisons and saved views (no account required to view)

**Performance & mobile** (all journeys)

- Fast first paint on mobile
- Responsive across phones and desktops

**Data operations** (Journey 5)

- Scheduled, observable ingest pipeline against UFCStats
- Alerting on scrape failure
- Admin dashboard for job status and manual re-run
- Targeted cache/CDN purge
- Runbook + audit trail for incidents

**Trust / positioning** (Journeys 2, 4)

- No odds, no lines, no affiliate sportsbook links — encoded in IA, not a feature flag
- Explicit calibration / confidence disclosure for predictions
