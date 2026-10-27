import type { NextRequest } from "next/server";
import { updateSession } from "@/app/lib/auth/proxy";

// Next.js 16 renamed the `middleware` file convention to `proxy`.
export async function proxy(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  matcher: [
    // Page routes only. Excludes static assets/image optimisation, metadata files and /api/*
    // (ingest/revalidate webhooks must not pay session-refresh latency or be redirected).
    "/((?!api/|_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml|.*\\.(?:svg|png|jpg|jpeg|gif|webp|avif|ico|css|js|map|json|txt|xml|webmanifest|woff|woff2|ttf|otf|mp4|webm|pdf)$).*)",
  ],
};
