# Functional Requirements

### Data Pipeline & Operations

- **FR1** [MVP]: The system ingests fighter, fight, and event data from UFCStats on a scheduled cadence.
- **FR2** [MVP]: New fight results land in the database within 24 hours of the fight ending.
- **FR3** [MVP]: Ingest runs are observable — status, last successful run, and failure history are queryable from an admin dashboard.
- **FR4** [MVP]: Ingest failures trigger alerts to the data operations team.
- **FR5** [MVP]: A data operations engineer can manually re-run a failed ingest for a specific event or date.
- **FR6** [MVP]: A data operations engineer can trigger a selective cache/CDN purge for affected pages following data corrections.
- **FR7** [MVP]: The system maintains an audit log of ingest runs and admin actions.
- **FR8** [Growth]: The system ingests data from additional configured sources beyond UFCStats (Bellator, PFL, ONE, Tapology supplement, etc.).
- **FR9** [Vision]: The system ingests fight statistics extracted from fight video footage via a computer-vision pipeline.
- **FR10** [Vision]: CV-derived statistics are tagged in the database with their provenance and confidence; the product distinguishes "promotion-published" data from "BrawlIQ-derived" data.

### Content Discovery & Navigation

- **FR11** [MVP]: A fan can search for fighters by name from any page.
- **FR12** [MVP]: A fan can browse fighters by weight class, gender, league, and status (active/retired).
- **FR13** [MVP]: A fan can browse upcoming and past events.
- **FR14** [MVP]: Every fighter, fight, event, and weight class has a unique canonical URL.
- **FR15** [MVP]: Every public page is server-rendered and indexable by search engines.
- **FR16** [MVP]: The system publishes a sitemap reflecting all canonical URLs.

### Fighter, Fight & Event Information

- **FR17** [MVP]: A fan can view a fighter's profile containing record, recent results, and key statistics.
- **FR18** [MVP]: A fan can view per-round and situational statistics for a fighter (round-by-round splits, opponent-stance splits, etc.).
- **FR19** [MVP]: A fan can view a side-by-side comparison of any two fighters.
- **FR20** [MVP]: A fan can view an event page listing every fight on the card.
- **FR21** [MVP]: A fan can view a fight page showing the matchup, prediction, and key comparison points.

### Prediction & Trust Layer

- **FR22** [MVP]: A fan can see the ML prediction (probability and method) on every upcoming fight page.
- **FR23** [MVP]: A fan can see the model's confidence interval and historical calibration alongside any prediction.
- **FR24** [MVP]: A fan can see a brief explanation of why the model favors one fighter.
- **FR25** [MVP]: When the model's confidence is below threshold, the system displays "no confident pick" rather than forcing a prediction.
- **FR26** [MVP]: A fan can compare model predictions to actual results for past fights.
- **FR27** [MVP]: The system does not present betting odds, lines, or sportsbook affiliate links anywhere in the product (structural constraint).

### User Accounts & Personalization

- **FR28** [MVP]: A visitor can create an account via Google OAuth.
- **FR29** [MVP]: An authenticated user can sign in and out across sessions and devices.
- **FR30** [MVP]: An authenticated user can follow fighters.
- **FR31** [MVP]: An authenticated user can follow fights and events.
- **FR32** [MVP]: An authenticated user sees a personalized home view showing followed fighters' upcoming fights and recent results.
- **FR33** [Growth]: An authenticated user receives a fight-week digest summarizing followed fighters' upcoming fights.
- **FR34** [Growth]: A fan can subscribe to a premium tier.
- **FR35** [Growth]: A premium user has access to gated data and advanced analytics not available on the free tier.

### Rankings & Ratings

- **FR43** [Growth]: A fan can view an Elo-based fighter ranking for a league, filterable by weight class, computed from completed fight results.
- **FR44** [Growth]: A fan can see a fighter's current Elo rating, rank, and rating history on their profile, and each fighter's pre-fight rating on a fight page. Ratings are presented as rankings only — never as odds or betting lines (FR27).

### Sharing & Public Views

- **FR36** [MVP]: A fan can share a fighter comparison via a public URL viewable without an account.
- **FR37** [Growth]: An authenticated user can share a saved custom analytics view via a public URL viewable without an account.
- **FR38** [Vision]: A developer or partner can query BrawlIQ data via a public, documented API.

### Customization & AI Exploration

- **FR39** [Growth]: An authenticated user can build a custom analytics view filtering by attributes such as opponent stance, weight class, era, round, and time-window.
- **FR40** [Growth]: An authenticated user can save, name, and revisit custom analytics views.
- **FR41** [Growth]: An authenticated user can ask a natural-language question of the data and receive an answer grounded in the database.
- **FR42** [Growth]: An authenticated user can request a narrative explanation of a matchup or prediction; the system refuses to generate when supporting data is insufficient.
