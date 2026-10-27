import "server-only";

import type { NextRequest } from "next/server";
import { createClient } from "@/app/lib/auth/server";
import { safeNextPath, siteOrigin } from "@/app/lib/auth/paths";
import { authRedirect } from "@/app/lib/auth/redirect";

// GET /auth/signin?next=<path> — starts the Google OAuth (PKCE) flow. A plain GET so the
// TopNav link and the proxy's unauthenticated-redirect can target it. Login-CSRF exposure is
// negligible: an attacker can only start *your* Google flow, not obtain a session.
export async function GET(request: NextRequest) {
  const origin = siteOrigin(request.url);
  const next = safeNextPath(request.nextUrl.searchParams.get("next"));
  const failure = () => authRedirect(`${origin}/?auth_error=1`);

  try {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${origin}/auth/callback?next=${encodeURIComponent(next)}`,
      },
    });

    if (error || !data?.url) {
      console.error("[auth] signInWithOAuth failed:", error?.message ?? "no redirect URL returned");
      return failure();
    }
    return authRedirect(data.url);
  } catch (err) {
    console.error("[auth] signin route threw:", err);
    return failure();
  }
}
