import "server-only";

import { describeFailure } from "@/app/lib/account/sanitize";

// Triggers the existing scheduled ingest workflow on demand (Story 6.3). Vercel cannot run the
// standalone Python worker directly (it's a separate uv/Python package with its own anti-bot
// solver), so "Re-run" means asking GitHub Actions to run the same workflow the daily cron uses.
//
// The call target is a fixed constant below — NEVER built from request input — matching the
// contact URL already in .env.example's INGEST_USER_AGENT. Update it if the repo is renamed/forked.
export const GITHUB_REPO_OWNER = "calvin20cc";
export const GITHUB_REPO_NAME = "demo-brawliq-claude";
export const GITHUB_WORKFLOW_FILE = "cron-ingest-daily.yml";
export const GITHUB_REF = "main";

export type DispatchResult =
  | { ok: true }
  | {
      ok: false;
      reason: "not_configured" | "unauthorized" | "not_found" | "invalid_request" | "network";
    };

// `source` is accepted for forward-compatibility (Open Question 3: today the workflow has no
// `workflow_dispatch.inputs`, so it is NOT sent — there is exactly one scheduled source, so
// dispatching re-runs the workflow's own hardcoded `--source ufcstats --since-days 7`). The caller
// still validates/logs/audits by source; only the HTTP call itself ignores it for now.
export async function triggerIngestWorkflow(source: string): Promise<DispatchResult> {
  void source;

  const token = process.env.GITHUB_ACTIONS_TOKEN?.trim();
  if (!token) {
    console.error("[admin] ingest re-run: GITHUB_ACTIONS_TOKEN is not configured");
    return { ok: false, reason: "not_configured" };
  }

  const url = `https://api.github.com/repos/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}/actions/workflows/${GITHUB_WORKFLOW_FILE}/dispatches`;

  try {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        // The token is NEVER logged — not even on failure (see githubDispatch.test.ts).
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ ref: GITHUB_REF }),
    });

    if (res.status === 204) return { ok: true };
    if (res.status === 401 || res.status === 403) return { ok: false, reason: "unauthorized" };
    if (res.status === 404) return { ok: false, reason: "not_found" };
    if (res.status === 422) return { ok: false, reason: "invalid_request" };

    console.error(`[admin] ingest re-run: unexpected GitHub response status ${res.status}`);
    return { ok: false, reason: "network" };
  } catch (err) {
    console.error("[admin] ingest re-run: dispatch request failed:", describeFailure(err));
    return { ok: false, reason: "network" };
  }
}
