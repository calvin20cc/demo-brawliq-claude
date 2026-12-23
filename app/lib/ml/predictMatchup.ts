import "server-only";

import { captureMessage } from "@sentry/nextjs";

import { describeFailure } from "@/app/lib/account/sanitize";

// The ONE live, synchronous web → ml-service call in this codebase (see
// docs/runbook/ml-outage.md — every other prediction is read from the
// `predictions` table, written ahead of time by the daily cron). Needed
// because the fighter-comparison tool lets a user pick any two fighters, not
// just ones with a real scheduled/completed fight between them, so there's no
// fight_id to pre-batch against. Requires the always-on ml-service instance
// (ML_SERVICE_URL) — the explicitly non-default deploy option described in
// docs/runbook/ml-service-deploy.md; without it, this gracefully degrades to
// "no prediction" (NFR-R3), same posture as every other ML-unavailable state.
export interface MatchupPrediction {
  probFighterA: number;
  confidenceLow: number;
  confidenceHigh: number;
  confident: boolean;
  oneLine: string | null;
}

const REQUEST_TIMEOUT_MS = 3000;

export async function getMatchupPrediction(
  fighterAId: string,
  fighterBId: string
): Promise<MatchupPrediction | null> {
  const baseUrl = process.env.ML_SERVICE_URL?.trim();
  if (!baseUrl) return null; // feature not available unless the always-on service is configured

  const apiKey = process.env.ML_SERVICE_API_KEY?.trim();
  const url = new URL("/v1/predict/matchup", baseUrl);
  url.searchParams.set("fighter_a_id", fighterAId);
  url.searchParams.set("fighter_b_id", fighterBId);

  try {
    const res = await fetch(url, {
      headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : {},
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    // Insufficient fighter history (<3 prior fights either side) is a real,
    // expected "no confident pick" state — not a service outage — so it's
    // never reported to Sentry, same as predict_upcoming.py's own silent skip.
    if (res.status === 422) return null;

    if (!res.ok) {
      throw new Error(`ml-service responded ${res.status}`);
    }

    const body = (await res.json()) as {
      probFighterA: number;
      confidenceBand: { low: number; high: number };
      confident: boolean;
      oneLine: string | null;
    };

    return {
      probFighterA: body.probFighterA,
      confidenceLow: body.confidenceBand.low,
      confidenceHigh: body.confidenceBand.high,
      confident: body.confident,
      oneLine: body.oneLine,
    };
  } catch (err) {
    const requestId = crypto.randomUUID();
    try {
      captureMessage("ml_matchup_prediction_unavailable", {
        level: "warning",
        tags: { fighterAId, fighterBId },
        extra: { requestId, error: describeFailure(err) },
      });
    } catch {
      // Telemetry must never break the page render.
    }
    return null;
  }
}
