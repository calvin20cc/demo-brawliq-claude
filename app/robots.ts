import type { MetadataRoute } from "next";

// Synchronous and DB-free so /robots.txt renders reliably even on cold deploys
// before the DB cache is warm. Points to /sitemap.xml — the auto-generated
// sitemap index that lists all individual sitemap files (fighters, events,
// fights, weight-classes). Next.js generates it when generateSitemaps returns
// more than one entry.
export default function robots(): MetadataRoute.Robots {
  const base = (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/$/, "");

  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/api/", "/auth/", "/home", "/follows", "/account"],
    },
    sitemap: `${base}/sitemap.xml`,
  };
}
