import "server-only";

import { redirect, unstable_rethrow } from "next/navigation";

import { describeFailure } from "@/app/lib/account/sanitize";
import { isCurrentlyAdmin } from "@/app/lib/db/queries/adminRole";
import { isUuid } from "@/app/lib/utils/isUuid";

import { isAdminClaims } from "./adminClaims";
import { createClient } from "./server";

// Server-side admin helpers (Story 6.1, AR20). They re-check admin status INDEPENDENTLY of the
// proxy: the proxy's matcher excludes /api/*, and a future path could slip past it. Never imported
// by client code (server-only) — there is deliberately no client-side "is admin".

export type AdminActionResult = { ok: true; userId: string } | { ok: false; error: "forbidden" };

// The verified id of a user whose JWT carries the admin claim, else null. Never throws.
// Claim-only: fine for rendering read-only pages; mutations must use requireAdminAction().
export async function getAdminUserId(): Promise<string | null> {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.getClaims();
    if (error) {
      console.error("[auth] getClaims failed in getAdminUserId:", describeFailure(error));
      return null;
    }
    const claims = data?.claims;
    if (!isAdminClaims(claims)) return null;
    const sub = (claims as { sub?: unknown }).sub;
    return isUuid(sub) ? sub : null;
  } catch (err) {
    // Next's control-flow signals (e.g. "cookies() rejects during prerendering") must propagate,
    // not be mistaken for an auth failure and logged.
    unstable_rethrow(err);
    console.error("[auth] getAdminUserId failed:", describeFailure(err));
    return null;
  }
}

// For Server Components/layouts: non-admins are redirected to "/" (same as the proxy, nothing
// revealed). redirect() throws Next's control-flow signal, so it is called OUTSIDE any try/catch.
export async function requireAdmin(): Promise<{ userId: string }> {
  const userId = await getAdminUserId();
  if (!userId) redirect("/");
  return { userId };
}

// For pages that EXPOSE operational data (e.g. /admin/ingest): the claim check PLUS the current role
// from the database, so a revoked or banned admin loses access on the next render/refresh instead of
// when their token expires. Redirects to "/" otherwise (outside any try/catch).
export async function requireAdminStrict(): Promise<{ userId: string }> {
  const result = await requireAdminAction();
  if (!result.ok) redirect("/");
  return { userId: result.userId };
}

// For Server Actions and Route Handlers: claim check PLUS the current role from the database, so a
// revoked admin is denied on the very next action rather than when their token expires.
export async function requireAdminAction(): Promise<AdminActionResult> {
  const userId = await getAdminUserId();
  if (!userId) return { ok: false, error: "forbidden" };
  if (!(await isCurrentlyAdmin(userId))) return { ok: false, error: "forbidden" };
  return { ok: true, userId };
}

// Response for a Route Handler that fails requireAdminAction(). 404 with an empty body: it names
// nothing, and an /api/admin/* path looks like any other missing route.
export function forbiddenResponse(): Response {
  return new Response(null, { status: 404, headers: { "Cache-Control": "private, no-store" } });
}
