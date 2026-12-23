// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  requireAdminAction: vi.fn(),
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
  insert: vi.fn(),
  values: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/app/lib/auth/admin", () => ({ requireAdminAction: m.requireAdminAction }));
vi.mock("next/cache", () => ({
  revalidatePath: m.revalidatePath,
  revalidateTag: m.revalidateTag,
}));
vi.mock("@/app/lib/db/client", () => ({ db: { insert: m.insert } }));
vi.mock("@/app/lib/db/schema", () => ({ auditLog: {} }));

import { purgeCache } from "./adminCache";
import { KNOWN_TAGS } from "@/app/lib/ingest/cachePurge";

const ADMIN = "123e4567-e89b-12d3-a456-426614174000";

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  m.requireAdminAction.mockResolvedValue({ ok: true, userId: ADMIN });
  m.values.mockResolvedValue(undefined);
  m.insert.mockReturnValue({ values: m.values });
});

describe("purgeCache", () => {
  it("is forbidden for a non-admin; nothing is purged", async () => {
    m.requireAdminAction.mockResolvedValue({ ok: false, error: "forbidden" });
    await expect(purgeCache({ raw: "fighters" })).resolves.toEqual({
      ok: false,
      error: "forbidden",
    });
    expect(m.revalidateTag).not.toHaveBeenCalled();
  });

  it("empty/garbage input purges nothing, reports rejections, and is still audited", async () => {
    const result = await purgeCache({ raw: "not-a-real-tag" });
    expect(result).toEqual({
      ok: false,
      error: "empty",
      rejected: [{ value: "not-a-real-tag", reason: "unknown-shape" }],
    });
    expect(m.revalidatePath).not.toHaveBeenCalled();
    expect(m.revalidateTag).not.toHaveBeenCalled();
    expect(m.values).toHaveBeenCalledWith(expect.objectContaining({ action: "admin.cache.purge" }));
  });

  it("a single preset tag purges without confirmation", async () => {
    const result = await purgeCache({ presetTags: ["fighters"] });
    expect(result).toEqual({ ok: true, paths: [], tags: ["fighters"], rejected: [] });
    expect(m.revalidateTag).toHaveBeenCalledWith("fighters", "max");
  });

  it("a single path purges without confirmation", async () => {
    const result = await purgeCache({ raw: "/ufc/fighter/jon-jones" });
    expect(result).toEqual({ ok: true, paths: ["/ufc/fighter/jon-jones"], tags: [], rejected: [] });
    expect(m.revalidatePath).toHaveBeenCalledWith("/ufc/fighter/jon-jones");
  });

  it("all known tags together require confirmed: true", async () => {
    const result = await purgeCache({ presetTags: [...KNOWN_TAGS] });
    expect(result).toEqual({ ok: false, error: "confirm-required" });
    expect(m.revalidateTag).not.toHaveBeenCalled();

    const confirmed = await purgeCache({
      presetTags: [...KNOWN_TAGS],
      confirmed: true,
    });
    expect(confirmed.ok).toBe(true);
    expect(m.revalidateTag).toHaveBeenCalledTimes(KNOWN_TAGS.length);
  });

  it("deduplicates tags from free text and presets", async () => {
    await purgeCache({ raw: "fighters", presetTags: ["fighters"] });
    expect(m.revalidateTag).toHaveBeenCalledTimes(1);
  });

  it("audits paths, tags and the rejected count on a successful purge", async () => {
    await purgeCache({ raw: "/ufc/fighter/jon-jones\nnope" });
    expect(m.values).toHaveBeenCalledWith(
      expect.objectContaining({
        actorId: ADMIN,
        actorRole: "admin",
        action: "admin.cache.purge",
        payloadJsonb: { paths: ["/ufc/fighter/jon-jones"], tags: [], rejectedCount: 1 },
      })
    );
  });
});
