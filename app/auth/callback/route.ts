import "server-only";

import type { NextRequest } from "next/server";
import { createClient } from "@/app/lib/auth/server";
import { safeNextPath, siteOrigin } from "@/app/lib/auth/paths";
import { authRedirect } from "@/app/lib/auth/redirect";
import { ACCOUNT_CREATED_PARAM } from "@/app/lib/analytics/section";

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

  let newAccount = false;
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) {
      console.error("[auth] exchangeCodeForSession failed:", error.message);
      return failure();
    }
    newAccount = isNewAccount(data?.user);
  } catch (err) {
    console.error("[auth] callback route threw:", err);
    return failure();
  }

  const target = new URL(`${origin}${safeNextPath(params.get("next"))}`);
  // Funnel (Story 5.10): tell the client this sign-in created the account so it can fire
  // `account_created` (consent permitting). A flag only — no identity in the URL.
  if (newAccount) target.searchParams.set(ACCOUNT_CREATED_PARAM, "1");
  return authRedirect(target.toString());
}

// A sign-in that CREATED the account: Supabase sets last_sign_in_at to (about) created_at for a
// brand-new user, and later for a returning one. Missing/unparseable data → not new (never guess).
const NEW_ACCOUNT_WINDOW_MS = 60_000;
function isNewAccount(user: { created_at?: string; last_sign_in_at?: string } | null | undefined) {
  if (!user?.created_at || !user.last_sign_in_at) return false;
  const created = Date.parse(user.created_at);
  const signedIn = Date.parse(user.last_sign_in_at);
  if (Number.isNaN(created) || Number.isNaN(signedIn)) return false;
  return Math.abs(signedIn - created) <= NEW_ACCOUNT_WINDOW_MS;
}
