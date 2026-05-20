# Success Criteria

### User Success

A successful BrawlIQ experience for a fan looks like this: they arrive looking for fighter info during fight week, they reach a fighter or fight prediction within seconds, they discover something they couldn't easily get elsewhere, and they come back the next fight week with at least one saved fighter in "My follows."

Measurable user outcomes:

- **Aha moment:** ≥ TBD% of first-time visitors view at least one ML prediction within 60 seconds of landing.
- **Engagement depth:** ≥ TBD% of sessions include either a fighter comparison or a prediction view (not just a single stat page).
- **Personalization adoption:** ≥ TBD% of authenticated users follow at least one fighter within their first session.
- **Custom analytics adoption** (post-Growth launch): ≥ TBD% of authenticated users save at least one custom visualization within their first 30 days.
- **Return behavior:** ≥ TBD% of users who visit during a fight week return within 14 days for the next card.

### Business Success

- **Audience growth:**
  - 3 months post-launch: MAU = TBD
  - 12 months post-launch: MAU = TBD
- **Organic acquisition:** monthly organic-search sessions reach TBD by month 6, TBD by month 12. (Current site contributes ~0 because there is no SSR surface — this is a redesign-specific opportunity.)
- **Premium conversion (post-launch of paid tiers):** free → paid conversion rate of TBD% within TBD days of premium availability. Industry consumer-freemium benchmark is 2–5%.
- **Revenue:** TBD (depends on premium pricing, to be defined in a future step or follow-on doc).

### Technical Success

- **Core Web Vitals on top page templates** (homepage, fighter, fight, event): LCP < 2.5s, INP < 200ms, CLS < 0.1 (Google "Good" thresholds) — measured at p75 on mobile.
- **First-load JS budget** for SEO-critical pages: < 150KB gzipped. (Current SPA loads chunked client-rendered JS — this is a forcing function for the redesign architecture.)
- **SEO coverage:** every fighter, fight, and event has a server-rendered, crawlable, canonical page indexed in Google within 30 days of launch.
- **ML prediction latency:** prediction visible on a fighter comparison or fight page in < 500ms p95.
- **Data freshness:** new fight results land in the database within 24 hours of the fight ending. Ingest is scheduled, idempotent, and observable.
- **Ingest reliability:** scheduled scrapes succeed ≥ 99% on first attempt with auto-retry; failures alert and have a documented manual repair path.
- **Uptime:** 99.5% monthly (consumer-grade — fight-night spikes must not exceed this).

### Measurable Outcomes

The redesign is considered successful 12 months after launch if all the following are true:

1. MAU reaches the TBD 12-month target.
2. Organic traffic surpasses the TBD month-12 target (this is the redesign's most concrete commercial result, since baseline is effectively zero).
3. Predictions ship with measured accuracy (TBD calibration target) and are surfaced on every fight and comparison page.
4. Premium tiers launch and convert at or above TBD%.
5. No SEO regressions vs. month-6 baseline; no Core Web Vitals regressions below "Good" on the top page templates.
