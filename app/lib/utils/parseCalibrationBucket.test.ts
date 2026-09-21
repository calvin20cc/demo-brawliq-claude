import { describe, expect, it } from "vitest";
import { parseCalibrationBucket } from "./parseCalibrationBucket";

describe("parseCalibrationBucket", () => {
  it("parses a valid mid-range bucket", () => {
    expect(parseCalibrationBucket("0.60-0.70")).toEqual({
      confidenceLow: 0.6,
      confidenceHigh: 0.7,
    });
  });

  it("parses a zero-anchored bucket", () => {
    expect(parseCalibrationBucket("0.00-0.10")).toEqual({ confidenceLow: 0, confidenceHigh: 0.1 });
  });

  it("parses a bucket whose upper bound is exactly 1", () => {
    expect(parseCalibrationBucket("0.90-1.00")).toEqual({ confidenceLow: 0.9, confidenceHigh: 1 });
  });

  it("returns null when there is no separator", () => {
    expect(parseCalibrationBucket("0.60")).toBeNull();
  });

  it("returns null for an empty string", () => {
    expect(parseCalibrationBucket("")).toBeNull();
  });

  it("returns null when low is non-numeric", () => {
    expect(parseCalibrationBucket("abc-0.70")).toBeNull();
  });

  it("returns null when high is non-numeric", () => {
    expect(parseCalibrationBucket("0.60-xyz")).toBeNull();
  });

  it("returns null when low is negative", () => {
    expect(parseCalibrationBucket("-0.10-0.10")).toBeNull();
  });

  it("returns null when high exceeds 1", () => {
    expect(parseCalibrationBucket("0.90-1.10")).toBeNull();
  });

  it("returns null when lo equals hi", () => {
    expect(parseCalibrationBucket("0.60-0.60")).toBeNull();
  });

  it("returns null when lo is greater than hi", () => {
    expect(parseCalibrationBucket("0.70-0.60")).toBeNull();
  });
});
