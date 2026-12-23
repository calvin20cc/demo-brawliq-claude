// The single definition of "this verified JWT belongs to an admin" (Story 6.1). Pure — no I/O, no
// server-only import — so the proxy, the server helpers and tests share it.
//
// The marker lives in `app_metadata.role`, NOT the top-level `role` claim (that is the Postgres role
// Supabase switches to for RLS — setting it to "admin" would break the user's own requests) and
// NEVER in `user_metadata` (users can write their own). `app_metadata` is writable only by the
// service role / dashboard / SQL.
export const ADMIN_ROLE = "admin";

export function isAdminClaims(claims: unknown): boolean {
  if (typeof claims !== "object" || claims === null) return false;
  const appMetadata = (claims as { app_metadata?: unknown }).app_metadata;
  if (typeof appMetadata !== "object" || appMetadata === null) return false;
  return (appMetadata as { role?: unknown }).role === ADMIN_ROLE;
}
