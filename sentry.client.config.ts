import * as Sentry from "@sentry/nextjs";

Sentry.init({
  dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
  environment: process.env.NEXT_PUBLIC_BRAWLIQ_ENV ?? "local",
  release: process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA,
  tracesSampleRate: 0.1,
  // Only capture errors in non-local environments to avoid noise during dev
  enabled: (process.env.NEXT_PUBLIC_BRAWLIQ_ENV ?? "local") !== "local",
});
