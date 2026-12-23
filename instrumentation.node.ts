import * as Sentry from "@sentry/nextjs";

Sentry.init({
  dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
  environment: process.env.NEXT_PUBLIC_BRAWLIQ_ENV ?? "local",
  release: process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA,
  tracesSampleRate: 0.1,
  enabled: (process.env.NEXT_PUBLIC_BRAWLIQ_ENV ?? "local") !== "local",
  // Story 6.4: a Slack alert routed from a shared Sentry org must say which service raised it.
  initialScope: { tags: { service: "web" } },
});
