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

describe("redact — non-http URLs (Story 6.2)", () => {
  it("strips connection strings and other schemes, not just http(s)", () => {
    expect(redact("connect failed postgres://user:secret@db.example.com:5432/app")).toBe(
      "connect failed [url]"
    );
    expect(redact("upload s3://bucket/key and https://x.test/y")).toBe("upload [url] and [url]");
  });

  it("leaves ordinary text and colons alone", () => {
    expect(redact("ConnectError: [Errno 104] reset at 12:30")).toBe(
      "ConnectError: [Errno 104] reset at 12:30"
    );
  });
});

describe("redact — credentials and infrastructure (Story 6.2 review)", () => {
  it("strips JWTs, Supabase keys and bearer tokens", () => {
    expect(redact("token eyJhbGciOi.eyJzdWIiOiIx.sigpart_-x leaked")).toBe("token [token] leaked");
    expect(redact("key sb_secret_AbC123-x and sb_publishable_zzz")).toBe("key [key] and [key]");
    expect(redact("Authorization: Bearer abc.DEF-123/xyz=")).toBe("Authorization: Bearer [token]");
  });

  it("strips Supabase hostnames and IPv4 addresses (with ports)", () => {
    expect(
      redact('connection to server at "db.abcd.supabase.co" (10.0.0.5), port 5432 failed')
    ).toBe('connection to server at "[host]" ([ip]), port 5432 failed');
    expect(redact("refused 192.168.1.20:5432")).toBe("refused [ip]");
  });

  it("is bounded: a huge input is truncated before the regexes run", () => {
    const start = Date.now();
    const out = redact("a.".repeat(200_000));
    expect(out.length).toBeLessThanOrEqual(8_192);
    expect(Date.now() - start).toBeLessThan(500);
  });
});
