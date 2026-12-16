import "server-only";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// Server-only Supabase client authenticated with the SECRET key (Story 5.8). It BYPASSES row-level
// security and Storage policies, so:
//   - it must never be imported from a client component (the `server-only` import enforces that),
//   - callers derive every path / user id from a VERIFIED session, never from request input,
//   - the key never leaves this process (do not log it, do not pass it to the browser).
//
// Env: NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SECRET_KEY (the new-style `sb_secret_…` key — NOT the
// legacy `service_role` JWT; Story 1.3 decision).

export class AdminClientConfigError extends Error {
  constructor(missing: string) {
    super(`Supabase admin client is not configured: ${missing} is missing`);
    this.name = "AdminClientConfigError";
  }
}

export function createAdminClient(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  if (!url) throw new AdminClientConfigError("NEXT_PUBLIC_SUPABASE_URL");
  if (!secretKey) throw new AdminClientConfigError("SUPABASE_SECRET_KEY");

  return createClient(url, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
