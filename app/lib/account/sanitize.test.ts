import { describe, expect, it } from "vitest";

import { describeFailure, redact } from "./sanitize";

describe("redact", () => {
  it("strips URLs, UUIDs and emails", () => {
    const text =
      "failed https://x.supabase.co/sign?token=SECRET for 123e4567-e89b-12d3-a456-426614174000 fan@example.com";
    const out = redact(text);
    expect(out).toBe("failed [url] for [id] [email]");
    expect(out).not.toMatch(/SECRET|123e4567|fan@/);
  });

  it("leaves harmless text alone", () => {
    expect(redact("upload failed")).toBe("upload failed");
  });
});

describe("describeFailure", () => {
  it("keeps the error name and a redacted message only (no cause chain)", () => {
    const err = new Error("could not read 123e4567-e89b-12d3-a456-426614174000", {
      cause: new Error("secret cause https://leak.example/x"),
    });
    const out = describeFailure(err);
    expect(out).toBe("Error: could not read [id]");
    expect(out).not.toContain("leak.example");
  });

  it("handles non-Error throwables", () => {
    expect(describeFailure("boom")).toBe("unknown error");
    expect(describeFailure(undefined)).toBe("unknown error");
  });
});
