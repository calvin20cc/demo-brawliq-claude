import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs";

const nextConfig: NextConfig = {
  // Enable the new Cache Components model (Next.js 16): unlocks "use cache" directive,
  // cacheTag(), and cacheLife() from 'next/cache'. Required for the stale-while-revalidate
  // tags wired in Story 1.9 (revalidateTag("fighters", "max")) to work end-to-end.
  cacheComponents: true,
  images: {
    // Fighter portraits are served from Supabase Storage (FighterAvatar, Story 1.5).
    // next/image rejects any remote host not allowlisted here, so without this every
    // real portrait throws at render time. `*` matches the per-project subdomain ref.
    remotePatterns: [
      {
        protocol: "https",
        hostname: "*.supabase.co",
        pathname: "/storage/v1/**",
      },
    ],
  },
};

export default withSentryConfig(nextConfig, {
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  // Suppress verbose Sentry build output locally; allow it in CI for debuggability
  silent: !process.env.CI,
  // Upload source maps for readable stack traces in Sentry
  widenClientFileUpload: true,
  // Delete .map files from the public bundle after upload so they aren't served publicly
  sourcemaps: {
    filesToDeleteAfterUpload: [".next/static/**/*.map"],
  },
  // Suppress Sentry logger in production to reduce bundle size
  disableLogger: true,
  // Let builds succeed even when SENTRY_AUTH_TOKEN is absent (e.g. local dev)
  telemetry: false,
});
