import { render, screen } from "@testing-library/react";
import { axe } from "vitest-axe";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  getCurrentUserId: vi.fn(),
  getLatestExportRequest: vi.fn(),
  signExportUrl: vi.fn(),
  redirect: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ redirect: m.redirect }));
vi.mock("@/app/lib/auth/user", () => ({ getCurrentUserId: m.getCurrentUserId }));
// signExportUrl takes (userId, requestId, ttl) and derives the object path itself.
vi.mock("@/app/lib/account/exportStorage", () => ({ signExportUrl: m.signExportUrl }));
// Keep the real `nextAllowedAt` (it is the rate-limit rule under test) but stub the DB it imports.
vi.mock("@/app/lib/db/client", () => ({ db: {} }));
vi.mock("@/app/lib/db/with-user-context", () => ({ withUserContext: vi.fn() }));
vi.mock("@/app/lib/account/exportRequests", async (orig) => ({
  ...(await orig<typeof import("@/app/lib/account/exportRequests")>()),
  getLatestExportRequest: m.getLatestExportRequest,
}));
vi.mock("@/app/actions/dataExport", () => ({ requestDataExport: vi.fn() }));

import { DataExportContent } from "./DataExportContent";

const USER = "123e4567-e89b-12d3-a456-426614174000";
const OTHER_USER = "999e4567-e89b-12d3-a456-426614174999";
const REQ = "223e4567-e89b-12d3-a456-426614174000";
const HOUR = 60 * 60 * 1000;

const ready = (over: Record<string, unknown> = {}) => ({
  id: REQ,
  status: "ready",
  storagePath: `${USER}/${REQ}.json`,
  createdAt: new Date(Date.now() - 2 * HOUR),
  expiresAt: new Date(Date.now() + 22 * HOUR),
  ...over,
});

beforeEach(() => {
  vi.clearAllMocks();
  m.redirect.mockImplementation((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  });
  m.getCurrentUserId.mockResolvedValue(USER);
  m.getLatestExportRequest.mockResolvedValue(null);
  m.signExportUrl.mockResolvedValue("https://example.supabase.co/signed?token=t");
});

describe("DataExportContent", () => {
  it("redirects a signed-out visitor to sign-in with next=/account/data-export and reads nothing", async () => {
    m.getCurrentUserId.mockResolvedValue(null);
    await expect(DataExportContent()).rejects.toThrow(
      "NEXT_REDIRECT:/auth/signin?next=%2Faccount%2Fdata-export"
    );
    expect(m.getLatestExportRequest).not.toHaveBeenCalled();
  });

  it("idle: never requested → the request button", async () => {
    const { container } = render(await DataExportContent());
    expect(screen.getByRole("button", { name: "Request my data" })).toBeEnabled();
    expect(m.signExportUrl).not.toHaveBeenCalled();
    expect(await axe(container)).toHaveNoViolations();
  });

  it("ready and unexpired: re-signs for the REMAINING lifetime and shows the link", async () => {
    m.getLatestExportRequest.mockResolvedValue(ready());
    render(await DataExportContent());
    expect(screen.getByRole("link", { name: "Download your data" })).toHaveAttribute(
      "href",
      "https://example.supabase.co/signed?token=t"
    );
    const [signUser, signReq, seconds] = m.signExportUrl.mock.calls[0];
    expect([signUser, signReq]).toEqual([USER, REQ]);
    expect(seconds).toBeGreaterThan(21 * 3600);
    expect(seconds).toBeLessThanOrEqual(22 * 3600);
    expect(screen.queryByRole("button", { name: "Request my data" })).toBeNull();
  });

  it("the ready state shows the link, the UTC expiry, and passes axe", async () => {
    m.getLatestExportRequest.mockResolvedValue(ready());
    const { container } = render(await DataExportContent());
    expect(container.querySelector("time")).toBeInTheDocument();
    expect(screen.getByText(/You can request another export from that time/)).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });

  it("signs the DERIVED path, never the row's storage_path (a tampered row can't reach another user's file)", async () => {
    m.getLatestExportRequest.mockResolvedValue(
      ready({ storagePath: `${OTHER_USER}/some-other-export.json` })
    );
    render(await DataExportContent());
    expect(m.signExportUrl).toHaveBeenCalledTimes(1);
    // The page passes only the verified user id + request id; the stored path never reaches signing.
    const args = m.signExportUrl.mock.calls[0];
    expect([args[0], args[1]]).toEqual([USER, REQ]);
    expect(JSON.stringify(args)).not.toContain(OTHER_USER);
    expect(JSON.stringify(args)).not.toContain("some-other-export");
  });

  it("ready but the link has expired: nothing is signed; allowed again only after 24h from the request", async () => {
    m.getLatestExportRequest.mockResolvedValue(
      ready({ createdAt: new Date(Date.now() - 25 * HOUR), expiresAt: new Date(Date.now() - HOUR) })
    );
    render(await DataExportContent());
    expect(m.signExportUrl).not.toHaveBeenCalled();
    expect(screen.queryByRole("link", { name: "Download your data" })).toBeNull();
    expect(screen.getByRole("button", { name: "Request my data" })).toBeEnabled();
  });

  it("expired link but still inside the 24h window → rate-limited copy, no button", async () => {
    m.getLatestExportRequest.mockResolvedValue(
      ready({
        createdAt: new Date(Date.now() - 1 * HOUR),
        expiresAt: new Date(Date.now() - 60_000),
      })
    );
    render(await DataExportContent());
    expect(screen.getByText(/You can request another export on/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Request my data" })).toBeNull();
  });

  it("a failed last attempt does not block a new request", async () => {
    m.getLatestExportRequest.mockResolvedValue({
      id: "r1",
      status: "failed",
      storagePath: null,
      expiresAt: null,
      createdAt: new Date(Date.now() - HOUR),
    });
    render(await DataExportContent());
    expect(screen.getByRole("button", { name: "Request my data" })).toBeEnabled();
  });

  it("a FRESH pending request says an export is being prepared — no button, no 24h message", async () => {
    m.getLatestExportRequest.mockResolvedValue({
      id: "r1",
      status: "pending",
      storagePath: null,
      expiresAt: null,
      createdAt: new Date(Date.now() - 5 * 60_000),
    });
    const { container } = render(await DataExportContent());
    expect(screen.getByText(/An export is already being prepared/)).toBeInTheDocument();
    expect(screen.queryByText(/You can request another export on/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Request my data" })).toBeNull();
    expect(await axe(container)).toHaveNoViolations();
  });

  it("a STALE pending request (a crashed attempt) does not lock the user out", async () => {
    m.getLatestExportRequest.mockResolvedValue({
      id: "r1",
      status: "pending",
      storagePath: null,
      expiresAt: null,
      createdAt: new Date(Date.now() - 3 * HOUR),
    });
    render(await DataExportContent());
    expect(screen.getByRole("button", { name: "Request my data" })).toBeEnabled();
    expect(screen.queryByText(/already being prepared/)).toBeNull();
  });

  it("a ready row shows the link even when its stored storage_path is empty (the path is derived)", async () => {
    m.getLatestExportRequest.mockResolvedValue(ready({ storagePath: null }));
    render(await DataExportContent());
    expect(screen.getByRole("link", { name: "Download your data" })).toBeInTheDocument();
  });

  it("if re-signing fails: a calm line, no link, no thrown page", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    m.getLatestExportRequest.mockResolvedValue(ready());
    m.signExportUrl.mockRejectedValue(new Error("storage down"));
    const { container } = render(await DataExportContent());
    expect(screen.getByText(/couldn't reopen your export link/)).toBeInTheDocument();
    expect(screen.getByText(/reload this page/i)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Download your data" })).toBeNull();
    // No contradictory rate-limit text and no dead-end form.
    expect(screen.queryByText(/You can request another export on/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Request my data" })).toBeNull();
    expect(await axe(container)).toHaveNoViolations();
    spy.mockRestore();
  });

  it("a failed status read renders a calm error line instead of throwing", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    m.getLatestExportRequest.mockRejectedValue(new Error("db down"));
    const { container } = render(await DataExportContent());
    expect(screen.getByText(/couldn't load your export status/)).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
    spy.mockRestore();
  });
});
