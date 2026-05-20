# Executive Summary

**BrawlIQ** is an MMA analytics web platform that turns fight data into prediction and personalized exploration for fans. The current site (brawliq.com) is a client-rendered React SPA offering fighter stat comparison; this PRD covers a full redesign of both the product surface and the user-facing capability set.

**Problem.** Today's MMA analytics market — Sherdog, Tapology, UFC.com, ESPN MMA — is stuck in a descriptive, static-stats era. Sites show what happened, not what will happen. Their coverage stops where the major promotions stop publishing data. None offer personalization, custom analytics, or AI-driven insight. Fans who want depth have to leave the analytics sites and assemble their own picture from podcasts, Reddit, and Twitter.

**Solution.** A predictive, personalized, AI-native fan platform that:

- Predicts fight outcomes with ML rather than only reporting past results.
- Offers fighter comparisons with materially more depth than incumbents.
- Surfaces stats and signals nobody else publishes.
- Lets users build, save, and revisit their own visualizations and analytics views.
- (Roadmap) Generates proprietary fight data via computer-vision analysis of fight video — enabling coverage of regional, amateur, and emerging leagues that no competitor reaches.

**Primary users.** MMA fans (primary). Fighters and bettors (secondary). Pure consumer surface; no B2B in scope. No betting odds, lines, or affiliate sportsbook integrations.

**Business model.** Free today. Premium tiers planned for deeper data access; pricing TBD.

**Behavior loop.** A fan opens BrawlIQ during fight week to (a) see how their favorite fighters have performed and (b) see how those fighters are predicted to perform next. Both halves of the loop must work for the redesign to succeed.

**Why this redesign now.** Three forces converge in 2026: MMA viewership has reached mainstream peak, commodity AI tooling has made fight prediction and CV-based data extraction newly accessible to a small team, and the incumbent stats sites have not modernized. The current BrawlIQ stack — CRA-style SPA with no SSR, no SEO surface, no sitemap — leaves the entire organic-search funnel on the table. Modernizing the stack while introducing the prediction and personalization layer is the wedge.

### What Makes This Special

The core insight: the same wave of AI capability that makes fight *prediction* commercially viable also makes fight *data extraction from video* viable. Two capabilities, same enabling tech, compound to define a new category — **AI-native MMA analytics not bottlenecked by which league hands you a CSV**.

Specific differentiators:

1. **Predictive engine as first-class surface** — ML fight forecasts are the hero, not a sidebar widget.
2. **Custom analytics fabric** — users build and save personal visualizations and dashboards, turning the site from a brochure into a tool.
3. **Depth beyond the standard records-and-recent-fights view** — multi-dimensional comparison, situational splits, unique signals.
4. **League-agnostic data architecture (from day one)** — taxonomy, URLs, and data model are designed to absorb leagues that currently have no published stats, anticipating the CV-extraction roadmap.
5. **AI-native UX** — natural-language exploration, generated explanations, and AI-assisted analytics discovery are treated as core, not bolted on.

Together these create a moat that competitors cannot quickly close by adding charts to their existing sites — the prediction model, the customization fabric, and (eventually) the proprietary data layer are each independent advantages that compound.
