import { describe, expect, it } from "vitest";

import { formatTimeAgo } from "./formatTimeAgo";

const NOW = new Date("2026-09-30T12:00:00Z");

function secondsAgo(s: number): Date {
  return new Date(NOW.getTime() - s * 1000);
}

describe("formatTimeAgo", () => {
  it("renders 'just now' for under 60 seconds", () => {
    expect(formatTimeAgo(secondsAgo(0), NOW)).toBe("just now");
    expect(formatTimeAgo(secondsAgo(59), NOW)).toBe("just now");
  });

  it("renders minutes for exactly 1 minute", () => {
    expect(formatTimeAgo(secondsAgo(60), NOW)).toBe("1m ago");
  });

  it("renders minutes for 45 minutes", () => {
    expect(formatTimeAgo(secondsAgo(45 * 60), NOW)).toBe("45m ago");
  });

  it("renders hours for exactly 1 hour", () => {
    expect(formatTimeAgo(secondsAgo(60 * 60), NOW)).toBe("1h ago");
  });

  it("renders hours for 23 hours", () => {
    expect(formatTimeAgo(secondsAgo(23 * 60 * 60), NOW)).toBe("23h ago");
  });

  it("renders days for exactly 1 day", () => {
    expect(formatTimeAgo(secondsAgo(24 * 60 * 60), NOW)).toBe("1d ago");
  });

  it("renders days for 6 days", () => {
    expect(formatTimeAgo(secondsAgo(6 * 24 * 60 * 60), NOW)).toBe("6d ago");
  });

  it("renders weeks for exactly 1 week", () => {
    expect(formatTimeAgo(secondsAgo(7 * 24 * 60 * 60), NOW)).toBe("1w ago");
  });

  it("renders weeks for a multi-week value", () => {
    expect(formatTimeAgo(secondsAgo(23 * 24 * 60 * 60), NOW)).toBe("3w ago");
  });

  it("defaults `now` to the current time when omitted", () => {
    const recent = new Date(Date.now() - 5000);
    expect(formatTimeAgo(recent)).toBe("just now");
  });
});
