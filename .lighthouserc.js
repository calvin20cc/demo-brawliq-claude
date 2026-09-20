// Lighthouse CI configuration.
// URLs are dynamically set from LHCI_DEPLOYMENT_URL in the workflow.
// See .github/workflows/lighthouse.yml for how this env var is populated.
const BASE = (process.env.LHCI_DEPLOYMENT_URL ?? "http://localhost:3000").replace(/\/$/, "");

// Hardcoded fighter slug for the fighter-page CWV check.
// Update if this fighter is ever removed from the DB.
const FIGHTER_SLUG = "conor-mcgregor";

module.exports = {
  ci: {
    collect: {
      url: [`${BASE}/`, `${BASE}/ufc/fighter/${FIGHTER_SLUG}`],
      numberOfRuns: 1,
      settings: {
        onlyCategories: ["performance"],
        formFactor: "mobile",
        // Simulate a mid-range mobile device on a 4G connection
        throttling: {
          rttMs: 40,
          throughputKbps: 10240,
          cpuSlowdownMultiplier: 4,
        },
      },
    },
    assert: {
      assertions: {
        // CWV "Good" thresholds (NFR-P5). These are hard errors — failing blocks the workflow.
        "largest-contentful-paint": ["error", { maxNumericValue: 2500 }],
        "cumulative-layout-shift": ["error", { maxNumericValue: 0.1 }],
        // INP is reported as a warning (lab-simulated INP is less reliable than field data).
        "interaction-to-next-paint": ["warn", { maxNumericValue: 200 }],
        // Overall performance score sanity check.
        "categories:performance": ["warn", { minScore: 0.85 }],
      },
    },
    upload: {
      // Publishes results to a temporary URL and posts a link to the PR comment.
      target: "temporary-public-storage",
    },
  },
};
