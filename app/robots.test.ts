import { afterEach, describe, expect, it, vi } from "vitest";
import robots from "@/app/robots";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("robots", () => {
  it("allows all user agents at the root path", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://brawliq.com");
    const result = robots();
    const rules = Array.isArray(result.rules) ? result.rules[0] : result.rules;
    expect(rules!.userAgent).toBe("*");
    expect(rules!.allow).toBe("/");
  });

  it("disallows /api/ to block crawlers from internal routes", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://brawliq.com");
    const result = robots();
    const rules = Array.isArray(result.rules) ? result.rules[0] : result.rules;
    expect(rules!.disallow).toContain("/api/");
  });

  it("disallows /account, which (prefix match) also covers /account/data-export", () => {
    const result = robots();
    const rules = Array.isArray(result.rules) ? result.rules[0] : result.rules;
    expect(rules!.disallow).toContain("/account");
  });

  it("does NOT name /admin: robots.txt is public and would announce the route (noindex + the proxy keep it out)", () => {
    const result = robots();
    const rules = Array.isArray(result.rules) ? result.rules[0] : result.rules;
    const disallow = ([] as string[]).concat(rules!.disallow ?? []);
    expect(disallow.some((d) => d.includes("admin"))).toBe(false);
  });

  it("does NOT disallow the public policy pages /privacy and /terms", () => {
    const result = robots();
    const rules = Array.isArray(result.rules) ? result.rules[0] : result.rules;
    const disallow = ([] as string[]).concat(rules!.disallow ?? []);
    for (const path of ["/privacy", "/terms"]) {
      expect(disallow.some((d) => path.startsWith(d))).toBe(false);
    }
  });

  it("disallows /auth/ to block crawlers from sign-in stub", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://brawliq.com");
    const result = robots();
    const rules = Array.isArray(result.rules) ? result.rules[0] : result.rules;
    expect(rules!.disallow).toContain("/auth/");
  });

  it("disallows the private per-user pages (/home, /follows, /account)", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://brawliq.com");
    const result = robots();
    const rules = Array.isArray(result.rules) ? result.rules[0] : result.rules;
    expect(rules!.disallow).toEqual(expect.arrayContaining(["/home", "/follows", "/account"]));
  });

  it("points sitemap to /sitemap.xml under the site base URL", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://brawliq.com");
    const result = robots();
    const sitemaps = Array.isArray(result.sitemap) ? result.sitemap : [result.sitemap];
    expect(sitemaps[0]).toBe("https://brawliq.com/sitemap.xml");
  });

  it("strips trailing slash from NEXT_PUBLIC_SITE_URL in the sitemap URL", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://brawliq.com/");
    const result = robots();
    const sitemaps = Array.isArray(result.sitemap) ? result.sitemap : [result.sitemap];
    expect(sitemaps[0]).toBe("https://brawliq.com/sitemap.xml");
  });

  it("falls back to localhost:3000 when NEXT_PUBLIC_SITE_URL is unset", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "");
    const result = robots();
    const sitemaps = Array.isArray(result.sitemap) ? result.sitemap : [result.sitemap];
    expect(sitemaps[0]).toContain("localhost:3000");
    expect(sitemaps[0]).toContain("/sitemap.xml");
  });
});
