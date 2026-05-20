# Innovation & Novel Patterns

### Detected Innovation Areas

**1. ML fight prediction as a hero surface, not a sidebar.** No major MMA analytics site (Sherdog, Tapology, UFC.com, ESPN MMA) publishes predictions as a first-class product surface. Prediction sites exist (often pay-walled, often gambling-adjacent), but no one combines free, predictive, and deeply researchable in one fan-facing tool. BrawlIQ occupies that gap.

**2. AI-native exploration UX (Growth tier).** Natural-language queries over the data and generated narrative explanations of matchups treat AI as the interaction layer, not a sidebar widget. Most "AI-enabled" analytics sites today bolt on a chatbot — this approach treats AI as the way you navigate the data.

**3. Computer-vision-based fight data extraction from raw video (Vision tier).** This is the genuinely category-redefining piece. No MMA analytics site today produces its own fight statistics. They all consume statistics published by promotions. CV-from-video means BrawlIQ can produce statistics for any fight that exists on video — instantly making it the only viable analytics platform for regional, amateur, and emerging-league MMA.

**4. League-agnostic data architecture, on day one.** Architectural rather than feature-level innovation: structuring URLs, taxonomy, and data model to accept multiple ingest sources (including the future CV source) and multiple leagues from MVP, even when v1 only ships UFCStats / UFC. This is a quiet decision that compounds for years.

### Market Context & Competitive Landscape

- **Sherdog / Tapology** — comprehensive but descriptive-only. Hand-curated records and per-fight stats. No predictions. No customization. No AI.
- **UFC.com / ESPN MMA** — promotion- and media-driven. Strong content, weak analytical depth. No predictions.
- **Boutique prediction sites and Twitter accounts** — predictive but narrow, often manual rather than ML, often gambling-adjacent. Lack the breadth, IA, and trust to be a fan's primary analytics destination.
- **Newer AI-flavored sites in adjacent sports** — football and basketball have a handful of AI/analytics sites worth studying (e.g. PFF). MMA is meaningfully behind those sports analytically — which is why the lane is open.

### Validation Approach

For the **ML prediction surface**, validation must be transparent and public from MVP:

- **Calibration tracking** — predicted probability vs. realized outcome, surfaced in-product.
- **Launch bar (usefulness).** BrawlIQ predictions must beat a naive *"always pick the favorite by record"* baseline by **≥ 5 percentage points** across a launch-window backtest. If the model cannot clear this bar, launch is gated on the model team raising it — not on softening the surface.
- **In-product honesty** — confidence intervals and historical accuracy displayed alongside every prediction.

For the **CV pipeline** (Vision-tier):

- Bench against manually-annotated ground truth from a sample of fights where UFC stats already exist — extracted stats must match published stats within tolerance.
- Start CV-only data on low-stakes statistics (e.g. position time, head movement metrics) before promoting it to headline statistics (strike counts, takedown attempts).

### Risk Mitigation

| Risk | Mitigation |
|---|---|
| Predictions are bad, fans feel burned (cf. Journey 2) | Publish calibration; show confidence; never present low-confidence predictions as headlines; fallback to "BrawlIQ doesn't have a confident pick" treatment instead of forcing a guess. |
| Prediction overshadows analytics (becomes a betting-bait site by accident) | IA puts prediction and exploration on equal footing. Comparison view is always one click from any prediction. No odds, lines, or affiliates — ever. |
| UFCStats changes structure / shuts down scraping | Pipeline designed for source swap from day one. Adjacent sources (Tapology, MMA Decisions) identified as fallback ingest paths even if not in MVP. |
| CV pipeline output is wrong on live promotion data | Hybrid approach: CV-derived stats labeled in-product ("BrawlIQ-derived") until accuracy clears bar; human-in-the-loop QA on a sample. |
| AI-generated explanations hallucinate (Growth tier) | Explanations grounded against verified database values only; refuse to generate when supporting data is missing; show "based on these stats" provenance. |
