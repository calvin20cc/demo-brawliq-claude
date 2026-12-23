// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@sentry/nextjs", () => ({
  captureMessage: vi.fn(),
}));

import { captureMessage } from "@sentry/nextjs";
import { getMatchupPrediction } from "./predictMatchup";

const FIGHTER_A_ID = "11111111-1111-1111-1111-111111111111";
const FIGHTER_B_ID = "22222222-2222-2222-2222-222222222222";

const originalFetch = global.fetch;
const originalUrl = process.env.ML_SERVICE_URL;
const originalKey = process.env.ML_SERVICE_API_KEY;

beforeEach(() => {
  vi.clearAllMocks();
  process.env.ML_SERVICE_URL = "https://ml.example.com";
  process.env.ML_SERVICE_API_KEY = "test-key";
});

afterEach(() => {
  global.fetch = originalFetch;
  if (originalUrl === undefined) delete process.env.ML_SERVICE_URL;
  else process.env.ML_SERVICE_URL = originalUrl;
  if (originalKey === undefined) delete process.env.ML_SERVICE_API_KEY;
  else process.env.ML_SERVICE_API_KEY = originalKey;
  vi.restoreAllMocks();
});

function mockFetch(status: number, body?: unknown) {
  const fn = vi
    .fn()
    .mockResolvedValue(new Response(body !== undefined ? JSON.stringify(body) : null, { status }));
  global.fetch = fn as unknown as typeof fetch;
  return fn;
}

const SUCCESS_BODY = {
  probFighterA: 0.64,
  confidenceBand: { low: 0.55, high: 0.73 },
  confident: true,
  oneLine: "Edge in striking accuracy",
};

describe("getMatchupPrediction", () => {
  it("returns null without calling fetch when ML_SERVICE_URL is unset", async () => {
    delete process.env.ML_SERVICE_URL;
    const fn = mockFetch(200, SUCCESS_BODY);
    const result = await getMatchupPrediction(FIGHTER_A_ID, FIGHTER_B_ID);
    expect(result).toBeNull();
    expect(fn).not.toHaveBeenCalled();
  });

  it("calls the right URL with both fighter IDs and the bearer token", async () => {
    const fn = mockFetch(200, SUCCESS_BODY);
    await getMatchupPrediction(FIGHTER_A_ID, FIGHTER_B_ID);
    expect(fn).toHaveBeenCalledTimes(1);
    const [url, init] = fn.mock.calls[0]!;
    const parsed = new URL(url as string);
    expect(parsed.origin + parsed.pathname).toBe("https://ml.example.com/v1/predict/matchup");
    expect(parsed.searchParams.get("fighter_a_id")).toBe(FIGHTER_A_ID);
    expect(parsed.searchParams.get("fighter_b_id")).toBe(FIGHTER_B_ID);
    expect(init.headers).toMatchObject({ Authorization: "Bearer test-key" });
  });

  it("returns the parsed prediction on 200", async () => {
    mockFetch(200, SUCCESS_BODY);
    const result = await getMatchupPrediction(FIGHTER_A_ID, FIGHTER_B_ID);
    expect(result).toEqual({
      probFighterA: 0.64,
      confidenceLow: 0.55,
      confidenceHigh: 0.73,
      confident: true,
      oneLine: "Edge in striking accuracy",
    });
  });

  it("returns null without reporting to Sentry on 422 (insufficient history)", async () => {
    mockFetch(422, { detail: "insufficient history" });
    const result = await getMatchupPrediction(FIGHTER_A_ID, FIGHTER_B_ID);
    expect(result).toBeNull();
    expect(captureMessage).not.toHaveBeenCalled();
  });

  it("returns null and reports to Sentry on a non-200/422 response", async () => {
    mockFetch(500);
    const result = await getMatchupPrediction(FIGHTER_A_ID, FIGHTER_B_ID);
    expect(result).toBeNull();
    expect(captureMessage).toHaveBeenCalledWith(
      "ml_matchup_prediction_unavailable",
      expect.objectContaining({ level: "warning" })
    );
  });

  it("returns null and reports to Sentry when fetch itself throws (network error)", async () => {
    global.fetch = vi.fn().mockRejectedValue(new Error("network down")) as unknown as typeof fetch;
    const result = await getMatchupPrediction(FIGHTER_A_ID, FIGHTER_B_ID);
    expect(result).toBeNull();
    expect(captureMessage).toHaveBeenCalledTimes(1);
  });

  it("never throws even if Sentry itself throws", async () => {
    vi.mocked(captureMessage).mockImplementation(() => {
      throw new Error("sentry down");
    });
    global.fetch = vi.fn().mockRejectedValue(new Error("network down")) as unknown as typeof fetch;
    await expect(getMatchupPrediction(FIGHTER_A_ID, FIGHTER_B_ID)).resolves.toBeNull();
  });
});
