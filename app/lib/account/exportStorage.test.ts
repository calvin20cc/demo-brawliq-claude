// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  upload: vi.fn(),
  createSignedUrl: vi.fn(),
  list: vi.fn(),
  remove: vi.fn(),
  from: vi.fn(),
  createClient: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@supabase/supabase-js", () => ({ createClient: m.createClient }));

import { AdminClientConfigError } from "@/app/lib/supabase/admin";

import {
  EXPORT_BUCKET,
  EXPORT_DOWNLOAD_NAME,
  EXPORT_TTL_SECONDS,
  ExportStorageError,
  deleteExportObject,
  deleteUserExports,
  exportPath,
  signExportUrl,
  uploadExport,
} from "./exportStorage";

const USER = "123e4567-e89b-12d3-a456-426614174000";
const REQ = "223e4567-e89b-12d3-a456-426614174000";
const REQ2 = "323e4567-e89b-12d3-a456-426614174000";

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
  vi.stubEnv("SUPABASE_SECRET_KEY", "sb_secret_test");
  m.from.mockReturnValue({
    upload: m.upload,
    createSignedUrl: m.createSignedUrl,
    list: m.list,
    remove: m.remove,
  });
  m.createClient.mockReturnValue({ storage: { from: m.from } });
  m.upload.mockResolvedValue({ data: {}, error: null });
  m.createSignedUrl.mockResolvedValue({
    data: { signedUrl: "https://example.supabase.co/signed?token=SECRET" },
    error: null,
  });
  m.list.mockResolvedValue({ data: [], error: null });
  m.remove.mockResolvedValue({ data: [], error: null });
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("constants", () => {
  it("uses the private data-exports bucket and a 24h TTL", () => {
    expect(EXPORT_BUCKET).toBe("data-exports");
    expect(EXPORT_TTL_SECONDS).toBe(86_400);
  });
});

describe("exportPath", () => {
  it("derives <userId>/<requestId>.json from verified ids only", () => {
    expect(exportPath(USER, REQ)).toBe(`${USER}/${REQ}.json`);
  });

  it.each([
    ["../../etc/passwd", REQ],
    [USER, "../x"],
    ["not-a-uuid", REQ],
    [USER, ""],
    [`${USER}/../other`, REQ],
  ])("rejects non-UUID input (%s, %s) — no path traversal", (u, r) => {
    expect(() => exportPath(u, r)).toThrow(ExportStorageError);
  });
});

describe("uploadExport", () => {
  it("uploads JSON to the private bucket at the derived key, never upserting", async () => {
    const out = await uploadExport(USER, REQ, '{"a":1}');
    expect(m.from).toHaveBeenCalledWith("data-exports");
    expect(m.upload).toHaveBeenCalledTimes(1);
    const [path, body, options] = m.upload.mock.calls[0];
    expect(path).toBe(`${USER}/${REQ}.json`);
    expect(body).toBeInstanceOf(Blob);
    expect(options).toEqual({ contentType: "application/json", upsert: false });
    expect(out).toEqual({ path: `${USER}/${REQ}.json`, bytes: 7 });
  });

  it("throws a typed error (cause attached, not surfaced) when Storage rejects", async () => {
    m.upload.mockResolvedValue({ data: null, error: { message: "bucket missing" } });
    const error = await uploadExport(USER, REQ, "{}").catch((e) => e);
    expect(error).toBeInstanceOf(ExportStorageError);
    expect(error.message).toBe("export storage upload failed");
    expect((error.cause as { message: string }).message).toBe("bucket missing");
  });
});

describe("signExportUrl — the path is DERIVED, never supplied", () => {
  it("signs <userId>/<requestId>.json for 24h by default and asks for a download filename", async () => {
    const url = await signExportUrl(USER, REQ);
    expect(m.createSignedUrl).toHaveBeenCalledWith(`${USER}/${REQ}.json`, 86_400, {
      download: EXPORT_DOWNLOAD_NAME,
    });
    expect(url).toContain("token=");
  });

  it("refuses an arbitrary path: non-UUID ids never reach Storage", async () => {
    await expect(signExportUrl(USER, "../other-user/export")).rejects.toBeInstanceOf(
      ExportStorageError
    );
    await expect(signExportUrl("someone/else", REQ)).rejects.toBeInstanceOf(ExportStorageError);
    expect(m.createSignedUrl).not.toHaveBeenCalled();
  });

  it("clamps the TTL so a link can never outlive the original 24h window", async () => {
    await signExportUrl(USER, REQ, 999_999);
    expect(m.createSignedUrl.mock.calls[0][1]).toBe(86_400);
  });

  it("uses the remaining lifetime when re-signing", async () => {
    await signExportUrl(USER, REQ, 3600.9);
    expect(m.createSignedUrl.mock.calls[0][1]).toBe(3600);
  });

  it.each([0, -5, Number.NaN])("refuses to sign an already-expired link (%s)", async (ttl) => {
    await expect(signExportUrl(USER, REQ, ttl)).rejects.toBeInstanceOf(ExportStorageError);
    expect(m.createSignedUrl).not.toHaveBeenCalled();
  });

  it("throws when Storage returns an error or no URL", async () => {
    m.createSignedUrl.mockResolvedValueOnce({ data: null, error: { message: "nope" } });
    await expect(signExportUrl(USER, REQ)).rejects.toBeInstanceOf(ExportStorageError);
    m.createSignedUrl.mockResolvedValueOnce({ data: {}, error: null });
    await expect(signExportUrl(USER, REQ)).rejects.toBeInstanceOf(ExportStorageError);
  });

  it("never writes the signed URL to the console", async () => {
    const spies = (["log", "error", "warn", "info"] as const).map((k) =>
      vi.spyOn(console, k).mockImplementation(() => {})
    );
    await signExportUrl(USER, REQ);
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
    spies.forEach((spy) => spy.mockRestore());
  });
});

describe("deleteExportObject", () => {
  it("removes exactly the derived object", async () => {
    await deleteExportObject(USER, REQ);
    expect(m.remove).toHaveBeenCalledWith([`${USER}/${REQ}.json`]);
  });

  it("throws a typed error when Storage fails and rejects non-UUID ids", async () => {
    m.remove.mockResolvedValueOnce({ data: null, error: { message: "x" } });
    await expect(deleteExportObject(USER, REQ)).rejects.toBeInstanceOf(ExportStorageError);
    await expect(deleteExportObject(USER, "../x")).rejects.toBeInstanceOf(ExportStorageError);
  });
});

describe("deleteUserExports", () => {
  it("lists the user's folder and removes exactly those objects", async () => {
    m.list.mockResolvedValue({ data: [{ name: "a.json" }, { name: "b.json" }], error: null });
    await expect(deleteUserExports(USER)).resolves.toBe(2);
    expect(m.list).toHaveBeenCalledWith(USER, { limit: 1000, offset: 0 });
    expect(m.remove).toHaveBeenCalledWith([`${USER}/a.json`, `${USER}/b.json`]);
  });

  it("can keep one request's export (replace-on-new-request)", async () => {
    m.list.mockResolvedValue({
      data: [{ name: "old.json" }, { name: `${REQ}.json` }],
      error: null,
    });
    await expect(deleteUserExports(USER, { keepRequestId: REQ })).resolves.toBe(1);
    expect(m.remove).toHaveBeenCalledWith([`${USER}/old.json`]);
  });

  it("does not call remove when the only object is the one to keep", async () => {
    m.list.mockResolvedValue({ data: [{ name: `${REQ}.json` }], error: null });
    await expect(deleteUserExports(USER, { keepRequestId: REQ })).resolves.toBe(0);
    expect(m.remove).not.toHaveBeenCalled();
  });

  it("skips placeholder entries such as .emptyFolderPlaceholder", async () => {
    m.list.mockResolvedValue({
      data: [{ name: ".emptyFolderPlaceholder" }, { name: `${REQ2}.json` }],
      error: null,
    });
    await expect(deleteUserExports(USER)).resolves.toBe(1);
    expect(m.remove).toHaveBeenCalledWith([`${USER}/${REQ2}.json`]);
  });

  it("paginates past 1000 objects and removes them in chunks", async () => {
    const page = (start: number, n: number) =>
      Array.from({ length: n }, (_, i) => ({ name: `f${start + i}.json` }));
    m.list
      .mockResolvedValueOnce({ data: page(0, 1000), error: null })
      .mockResolvedValueOnce({ data: page(1000, 50), error: null });
    await expect(deleteUserExports(USER)).resolves.toBe(1050);
    expect(m.list).toHaveBeenNthCalledWith(1, USER, { limit: 1000, offset: 0 });
    expect(m.list).toHaveBeenNthCalledWith(2, USER, { limit: 1000, offset: 1000 });
    expect(m.remove).toHaveBeenCalledTimes(2);
    expect(m.remove.mock.calls[0][0]).toHaveLength(1000);
    expect(m.remove.mock.calls[1][0]).toHaveLength(50);
  });

  it("does nothing (no remove call) when there are no exports", async () => {
    await expect(deleteUserExports(USER)).resolves.toBe(0);
    expect(m.remove).not.toHaveBeenCalled();
  });

  it("rejects a non-UUID user id or keep id before touching Storage", async () => {
    await expect(deleteUserExports("../..")).rejects.toBeInstanceOf(ExportStorageError);
    await expect(deleteUserExports(USER, { keepRequestId: "../x" })).rejects.toBeInstanceOf(
      ExportStorageError
    );
    expect(m.list).not.toHaveBeenCalled();
  });

  it("throws typed errors when list or remove fail", async () => {
    m.list.mockResolvedValueOnce({ data: null, error: { message: "x" } });
    await expect(deleteUserExports(USER)).rejects.toBeInstanceOf(ExportStorageError);
    m.list.mockResolvedValueOnce({ data: [{ name: "a.json" }], error: null });
    m.remove.mockResolvedValueOnce({ data: null, error: { message: "y" } });
    await expect(deleteUserExports(USER)).rejects.toBeInstanceOf(ExportStorageError);
  });
});

describe("admin client configuration", () => {
  it.each([["NEXT_PUBLIC_SUPABASE_URL"], ["SUPABASE_SECRET_KEY"]])(
    "fails with a clear error when %s is missing",
    async (name) => {
      vi.stubEnv(name, "");
      await expect(signExportUrl(USER, REQ)).rejects.toBeInstanceOf(AdminClientConfigError);
    }
  );

  it("builds the client with the secret key and no session persistence", async () => {
    await signExportUrl(USER, REQ);
    expect(m.createClient).toHaveBeenCalledWith(
      "https://example.supabase.co",
      "sb_secret_test",
      expect.objectContaining({ auth: expect.objectContaining({ persistSession: false }) })
    );
  });
});
