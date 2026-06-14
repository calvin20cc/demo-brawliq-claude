import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// vi.mock calls are hoisted to the top by Vitest. Shared mock references must
// be created with vi.hoisted() so they exist before the factory functions run.
const { mockDelete, mockWhere, mockInsert, mockValues, mockOnConflictDoNothing, mockReturning } =
  vi.hoisted(() => ({
    mockDelete: vi.fn(),
    mockWhere: vi.fn().mockResolvedValue(undefined),
    mockInsert: vi.fn(),
    mockValues: vi.fn(),
    mockOnConflictDoNothing: vi.fn(),
    mockReturning: vi.fn().mockResolvedValue([{ id: "new-id" }]),
  }));

vi.mock("server-only", () => ({}));

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
}));

// Mock the entire db client to avoid the server-only throw and a real Postgres
// connection in unit tests.
vi.mock("@/app/lib/db/client", () => ({
  db: {
    delete: mockDelete,
    insert: mockInsert,
  },
}));

import { revalidatePath, revalidateTag } from "next/cache";
import { POST } from "./route";

const SECRET = "test-secret-for-vitest";

function wireChains() {
  mockDelete.mockReturnValue({ where: mockWhere });
  mockInsert.mockReturnValue({
    values: mockValues.mockReturnValue({
      onConflictDoNothing: mockOnConflictDoNothing.mockReturnValue({
        returning: mockReturning,
      }),
    }),
  });
}

function makeToken(body: string, secret = SECRET, tsOffset = 0): string {
  const ts = Math.floor(Date.now() / 1000) + tsOffset;
  const sig = createHmac("sha256", secret).update(`${ts}.${body}`).digest("hex");
  return `Bearer ${ts}.${sig}`;
}

function makeRequest(
  body: object,
  opts: { token?: string | null; idempotencyKey?: string } = {}
): Request {
  const rawBody = JSON.stringify(body);
  const headers = new Headers({ "content-type": "application/json" });
  const token = opts.token === undefined ? makeToken(rawBody) : opts.token;
  if (token !== null) headers.set("authorization", token);
  if (opts.idempotencyKey) headers.set("idempotency-key", opts.idempotencyKey);
  return new Request("http://localhost/api/revalidate", {
    method: "POST",
    headers,
    body: rawBody,
  });
}

beforeEach(() => {
  vi.stubEnv("REVALIDATE_SECRET", SECRET);
  vi.clearAllMocks();
  mockReturning.mockResolvedValue([{ id: "new-id" }]);
  mockWhere.mockResolvedValue(undefined);
  wireChains();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("POST /api/revalidate", () => {
  it("valid HMAC + valid body → 200, calls revalidatePath and revalidateTag", async () => {
    const req = makeRequest({ paths: ["/ufc/fighter/test"], tags: ["fighters"] });
    const res = await POST(req);

    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.revalidated).toBe(true);
    expect(data.pathCount).toBe(1);
    expect(data.tagCount).toBe(1);
    expect(revalidatePath).toHaveBeenCalledWith("/ufc/fighter/test");
    expect(revalidateTag).toHaveBeenCalledWith("fighters", "max");
  });

  it("expired timestamp (> 60s ago) → 401 RFC 7807", async () => {
    const body = JSON.stringify({ tags: ["fighters"] });
    const token = makeToken(body, SECRET, -61);
    const req = makeRequest({ tags: ["fighters"] }, { token });
    const res = await POST(req);

    expect(res.status).toBe(401);
    const data = await res.json();
    expect(data.type).toBe("about:blank");
    expect(data.status).toBe(401);
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it("wrong HMAC signature → 401 RFC 7807", async () => {
    const body = JSON.stringify({ tags: ["fighters"] });
    const token = makeToken(body, "wrong-secret");
    const req = makeRequest({ tags: ["fighters"] }, { token });
    const res = await POST(req);

    expect(res.status).toBe(401);
    const data = await res.json();
    expect(data.type).toBe("about:blank");
    expect(data.status).toBe(401);
  });

  it("missing Authorization header → 401 RFC 7807", async () => {
    const req = makeRequest({ tags: ["fighters"] }, { token: null });
    const res = await POST(req);

    expect(res.status).toBe(401);
    const data = await res.json();
    expect(data.type).toBe("about:blank");
    expect(data.status).toBe(401);
  });

  it("duplicate idempotency-key → 200 { revalidated: false } without calling revalidate fns", async () => {
    mockReturning.mockResolvedValue([]); // simulate unique violation: no row inserted
    wireChains();

    const req = makeRequest({ tags: ["fighters"] }, { idempotencyKey: "idem-key-1" });
    const res = await POST(req);

    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.revalidated).toBe(false);
    expect(data.reason).toBe("duplicate");
    expect(revalidatePath).not.toHaveBeenCalled();
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it("invalid body (no paths or tags) → 400 RFC 7807", async () => {
    const req = makeRequest({ paths: [], tags: [] });
    const res = await POST(req);

    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.type).toBe("about:blank");
    expect(data.status).toBe(400);
  });

  it("no stack traces in any error response", async () => {
    const req = makeRequest({ tags: ["fighters"] }, { token: null });
    const res = await POST(req);
    const text = await res.text();

    expect(text).not.toMatch(/at\s+\w+\s*\(/);
    expect(text).not.toContain("Error:");
  });
});
