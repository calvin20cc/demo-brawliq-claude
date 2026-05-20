# Non-Functional Requirements

### Performance

- **NFR-P1**: Top page templates (homepage, fighter, fight, event) meet Core Web Vitals "Good" thresholds at p75 mobile: LCP < 2.5s, INP < 200ms, CLS < 0.1.
- **NFR-P2**: First-load JavaScript on SEO-critical pages does not exceed 150KB gzipped.
- **NFR-P3**: TTFB from CDN-cached pages is < 200ms p75.
- **NFR-P4**: ML prediction rendering on a fighter comparison or fight page occurs within 500ms p95 of page-interactive.
- **NFR-P5**: Performance regressions below the above thresholds block deployment to production.

### Security

- **NFR-S1**: All traffic uses HTTPS; HTTP requests redirect to HTTPS.
- **NFR-S2**: User credentials are never stored by BrawlIQ; authentication is delegated to OAuth providers.
- **NFR-S3**: Session tokens are stored in HTTP-only, Secure, SameSite-strict cookies.
- **NFR-S4**: Data is encrypted in transit (TLS 1.2+) and at rest (database-level encryption).
- **NFR-S5**: Admin and data-operations functionality is gated by role-based authorization; no public route exposes admin capabilities.
- **NFR-S6**: The system follows OWASP Top 10 mitigations as a baseline (XSS, SQLi, CSRF, etc.).
- **NFR-S7**: Secrets (API keys, DB credentials, OAuth client secrets) are managed via a secrets manager, never committed to source.
- **NFR-S8**: When the premium tier launches, payment processing is delegated to a PCI-DSS compliant processor (e.g., Stripe); BrawlIQ does not store card data.

### Scalability

- **NFR-SC1**: The system supports a 10× traffic spike on fight nights relative to weekly baseline without serving errors or exceeding p95 latency targets.
- **NFR-SC2**: Read-heavy traffic is absorbed by edge CDN caching of canonical fighter/fight/event pages; the origin scales horizontally for cache misses.
- **NFR-SC3**: The system supports growth to 100K MAU on launch infrastructure without architectural rewrite.
- **NFR-SC4**: The database schema supports league-agnostic data — adding a new league does not require schema migration.

### Reliability & Availability

- **NFR-R1**: The production system achieves 99.5% monthly uptime, measured by external monitoring.
- **NFR-R2**: Ingest scheduled runs achieve ≥ 99% first-attempt success across a rolling 30-day window.
- **NFR-R3**: Critical user paths (fighter view, fight view, comparison) degrade gracefully when the ML prediction service is unavailable — pages still render with last-known data and a "prediction temporarily unavailable" placeholder.
- **NFR-R4**: Cache misses do not cascade into origin overload — origin requests are coalesced per cache key.
- **NFR-R5**: Recovery time objective (RTO) for a complete outage is < 4 hours.

### Accessibility

- **NFR-A1**: Public site meets WCAG 2.1 AA across all primary page templates.
- **NFR-A2**: Keyboard navigation operates all interactive surfaces (comparison, filter, save, custom views).
- **NFR-A3**: Color contrast meets AA against background variants on all load-bearing text and UI elements.
- **NFR-A4**: Charts and visualizations provide text-equivalent summaries accessible to screen readers.
- **NFR-A5**: Reduced-motion user preference is respected for animated content.

### Privacy & Compliance

- **NFR-PR1**: The system complies with GDPR for users in scope: cookie consent, data export on request, account deletion on request.
- **NFR-PR2**: The system complies with CCPA for users in scope.
- **NFR-PR3**: Personal data collected is limited to what is required for service operation (email, display name, OAuth subject identifier, follows list).
- **NFR-PR4**: Cookie consent is explicit and granular (essential vs analytics vs marketing).
- **NFR-PR5**: A privacy policy and terms of service are published and linked from every page.

### Observability

- **NFR-O1**: Core Web Vitals are collected from real users (RUM) and visible on an internal dashboard.
- **NFR-O2**: Funnel events (landing → prediction view → account creation → first follow) are tracked and visible on an internal dashboard.
- **NFR-O3**: Ingest job status, latency, and failure history are visible on an internal dashboard with alerting.
- **NFR-O4**: Application errors (frontend and backend) are captured to a centralized error tracking system.
- **NFR-O5**: Logs and metrics retain ≥ 30 days of history for incident investigation.

### Integration

- **NFR-I1**: Authentication integrates with Google OAuth at MVP; additional providers (Apple, Email) may be added in Growth.
- **NFR-I2**: Data ingest integrates with UFCStats at MVP behind a source abstraction that allows additional sources to be added without changes to downstream consumers.
- **NFR-I3**: Payment integration (Growth) uses a PCI-DSS compliant processor; webhook handling is idempotent.
- **NFR-I4**: Email delivery (Growth, for digests) uses a transactional email provider with bounce/complaint handling.
