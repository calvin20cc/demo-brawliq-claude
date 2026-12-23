// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  GITHUB_REF,
  GITHUB_REPO_NAME,
  GITHUB_REPO_OWNER,
  GITHUB_WORKFLOW_FILE,
  triggerIngestWorkflow,
} from "./githubDispatch";

vi.mock("server-only", () => ({}));

const originalFetch = global.fetch;
const originalToken = process.env.GITHUB_ACTIONS_TOKEN;

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  process.env.GITHUB_ACTIONS_TOKEN = "ghp_test_token_value";
});

afterEach(() => {
  global.fetch = originalFetch;
  if (originalToken === undefined) delete process.env.GITHUB_ACTIONS_TOKEN;
  else process.env.GITHUB_ACTIONS_TOKEN = originalToken;
  vi.restoreAllMocks();
});

function mockFetch(status: number) {
  const fn = vi.fn().mockResolvedValue(new Response(null, { status }));
  global.fetch = fn as unknown as typeof fetch;
  return fn;
}

describe("triggerIngestWorkflow", () => {
  it("POSTs the exact dispatch URL, headers and body — never source-derived", async () => {
    const fn = mockFetch(204);
    await triggerIngestWorkflow("ufcstats");
    expect(fn).toHaveBeenCalledTimes(1);
    const [url, init] = fn.mock.calls[0]!;
    expect(url).toBe(
      `https://api.github.com/repos/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}/actions/workflows/${GITHUB_WORKFLOW_FILE}/dispatches`
    );
    expect(init.method).toBe("POST");
    expect(init.headers).toMatchObject({
      Authorization: "Bearer ghp_test_token_value",
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
    });
    const body = JSON.parse(init.body as string);
    expect(body).toEqual({ ref: GITHUB_REF });
    expect(body).not.toHaveProperty("inputs");
  });

  it("204 is ok", async () => {
    mockFetch(204);
    await expect(triggerIngestWorkflow("ufcstats")).resolves.toEqual({ ok: true });
  });

  it.each([
    [401, "unauthorized"],
    [403, "unauthorized"],
    [404, "not_found"],
    [422, "invalid_request"],
    [500, "network"],
  ] as const)("maps status %s to reason %s", async (status, reason) => {
    mockFetch(status);
    await expect(triggerIngestWorkflow("ufcstats")).resolves.toEqual({ ok: false, reason });
  });

  it("maps a thrown/network error to 'network' and logs a sanitised line", async () => {
    global.fetch = vi
      .fn()
      .mockRejectedValue(new Error("fetch failed: ECONNRESET")) as unknown as typeof fetch;
    await expect(triggerIngestWorkflow("ufcstats")).resolves.toEqual({
      ok: false,
      reason: "network",
    });
    expect(console.error).toHaveBeenCalled();
  });

  it("is 'not_configured' (and does not call fetch) when the token is unset or blank", async () => {
    const fn = mockFetch(204);
    delete process.env.GITHUB_ACTIONS_TOKEN;
    await expect(triggerIngestWorkflow("ufcstats")).resolves.toEqual({
      ok: false,
      reason: "not_configured",
    });
    expect(fn).not.toHaveBeenCalled();

    process.env.GITHUB_ACTIONS_TOKEN = "   ";
    await expect(triggerIngestWorkflow("ufcstats")).resolves.toEqual({
      ok: false,
      reason: "not_configured",
    });
    expect(fn).not.toHaveBeenCalled();
  });

  it("never logs the token, across every outcome", async () => {
    for (const status of [204, 401, 403, 404, 422, 500]) {
      mockFetch(status);
      await triggerIngestWorkflow("ufcstats");
    }
    global.fetch = vi.fn().mockRejectedValue(new Error("boom")) as unknown as typeof fetch;
    await triggerIngestWorkflow("ufcstats");
    delete process.env.GITHUB_ACTIONS_TOKEN;
    await triggerIngestWorkflow("ufcstats");

    const logged = JSON.stringify((console.error as ReturnType<typeof vi.fn>).mock.calls);
    expect(logged).not.toContain("ghp_test_token_value");
  });
});
