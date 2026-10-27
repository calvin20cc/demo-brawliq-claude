import "server-only";

import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/app/lib/auth/server";
import { safeNextPath, siteOrigin } from "@/app/lib/auth/paths";

// GET /auth/signin?next=<path> — starts the Google OAuth (PKCE) flow. A plain GET so the
// TopNav link and the proxy's unauthenticated-redirect can target it. Login-CSRF exposure is
// negligible: an attacker can only start *your* Google flow, not obtain a session.
export async function GET(request: NextRequest) {
  const origin = siteOrigin(request.url);
  const next = safeNextPath(request.nextUrl.searchParams.get("next"));

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: `${origin}/auth/callback?next=${encodeURIComponent(next)}`,
    },
  });

  if (error || !data?.url) {
    return NextResponse.redirect(`${origin}/?auth_error=1`);
  }
  return NextResponse.redirect(data.url);
}
