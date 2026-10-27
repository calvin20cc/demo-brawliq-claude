import "server-only";

import type { NextRequest } from "next/server";
import { createClient } from "@/app/lib/auth/server";
import { safeNextPath, siteOrigin } from "@/app/lib/auth/paths";
import { authRedirect } from "@/app/lib/auth/redirect";

// GET /auth/callback?code=…&next=<path> — Supabase redirects here after Google consent.
// Exchanges the PKCE code for a session (cookies are written via the server client's setAll),
// then redirects to the validated `next` path. Any failure lands on `/?auth_error=1`.
// The public.users row is created in Story 5.3, not here.
export async function GET(request: NextRequest) {
  const origin = siteOrigin(request.url);
  const params = request.nextUrl.searchParams;
  const code = params.get("code");
  const failure = () => authRedirect(`${origin}/?auth_error=1`);

  if (params.get("error") || !code) return failure();

  try {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) {
      console.error("[auth] exchangeCodeForSession failed:", error.message);
      return failure();
    }
  } catch (err) {
    console.error("[auth] callback route threw:", err);
    return failure();
  }

  return authRedirect(`${origin}${safeNextPath(params.get("next"))}`);
}
