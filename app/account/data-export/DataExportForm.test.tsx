import { act, fireEvent, render, screen } from "@testing-library/react";
import { axe } from "vitest-axe";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ requestDataExport: vi.fn() }));
vi.mock("@/app/actions/dataExport", () => ({ requestDataExport: m.requestDataExport }));

import { DataExportForm } from "./DataExportForm";

const URL_ = "https://example.supabase.co/storage/v1/object/sign/data-exports/x?token=t";
const EXPIRES = "2026-12-16T10:30:00.000Z";

beforeEach(() => {
  vi.clearAllMocks();
});

async function submit() {
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Request my data" }));
  });
}

describe("DataExportForm — idle", () => {
  it("shows a real submit button of at least 44px and no result text", () => {
    render(<DataExportForm initialState={null} />);
    const button = screen.getByRole("button", { name: "Request my data" });
    expect(button).toHaveAttribute("type", "submit");
    expect(button.className).toContain("min-h-[44px]");
    expect(button).toBeEnabled();
    expect(button.closest("form")).not.toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("has a polite live region for results", () => {
    const { container } = render(<DataExportForm initialState={null} />);
    const region = container.querySelector("[role='status']");
    expect(region).toHaveAttribute("aria-live", "polite");
  });

  it("passes axe", async () => {
    const { container } = render(<DataExportForm initialState={null} />);
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("DataExportForm — submitting", () => {
  it("calls the action and then shows the download link with a UTC expiry", async () => {
    m.requestDataExport.mockResolvedValue({ ok: true, url: URL_, expiresAt: EXPIRES });
    const { container } = render(<DataExportForm initialState={null} />);
    await submit();
    expect(m.requestDataExport).toHaveBeenCalledTimes(1);

    const link = screen.getByRole("link", { name: "Download your data" });
    expect(link).toHaveAttribute("href", URL_);
    expect(link).toHaveAttribute("download");
    expect(link).toHaveAttribute("rel", expect.stringContaining("noopener"));
    expect(screen.getByText("Your export is ready.")).toBeInTheDocument();
    const time = container.querySelector("time");
    expect(time).toHaveAttribute("dateTime", EXPIRES);
    expect(time?.textContent).toMatch(/UTC$/);
    // The request button is gone once an export is ready (one per 24h).
    expect(screen.queryByRole("button", { name: "Request my data" })).toBeNull();
    expect(await axe(container)).toHaveNoViolations();
  });

  it("shows a pending state while the action runs: disabled + busy, no stale result", async () => {
    let resolve!: (v: unknown) => void;
    m.requestDataExport.mockReturnValue(new Promise((r) => (resolve = r)));
    render(<DataExportForm initialState={null} />);
    await submit();
    const button = screen.getByRole("button", { name: /Request my data|Loading/ });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute("aria-busy", "true");
    expect(screen.getByText("Preparing your export…")).toBeInTheDocument();
    await act(async () => resolve({ ok: true, url: URL_, expiresAt: EXPIRES }));
    expect(screen.getByRole("link", { name: "Download your data" })).toBeInTheDocument();
  });

  it("shows a calm retry message after a failure and keeps the button available", async () => {
    m.requestDataExport.mockResolvedValue({ ok: false, error: "failed" });
    const { container } = render(<DataExportForm initialState={null} />);
    await submit();
    expect(
      screen.getByText(/didn.t count toward your one export per 24 hours/)
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Request my data" })).toBeEnabled();
    expect(await axe(container)).toHaveNoViolations();
  });

  it("shows when the next export is allowed after a rate-limited response, with no request button", async () => {
    m.requestDataExport.mockResolvedValue({
      ok: false,
      error: "rate-limited",
      nextAllowedAt: "2026-12-16T06:00:00.000Z",
    });
    const { container } = render(<DataExportForm initialState={null} />);
    await submit();
    expect(screen.getByText(/You can request another export on/)).toBeInTheDocument();
    expect(container.querySelector("time")).toHaveAttribute("dateTime", "2026-12-16T06:00:00.000Z");
    expect(screen.queryByRole("button", { name: "Request my data" })).toBeNull();
    expect(await axe(container)).toHaveNoViolations();
  });

  it("sends an expired session back through sign-in (and returns here)", async () => {
    m.requestDataExport.mockResolvedValue({ ok: false, error: "unauthenticated" });
    const { container } = render(<DataExportForm initialState={null} />);
    await submit();
    expect(screen.getByRole("link", { name: "Sign in again" })).toHaveAttribute(
      "href",
      "/auth/signin?next=%2Faccount%2Fdata-export"
    );
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("DataExportForm — review hardening", () => {
  it("says an export is being prepared (no button, no 24h message) while a fresh request is pending", async () => {
    const { container } = render(<DataExportForm initialState={null} preparing />);
    expect(screen.getByText(/An export is already being prepared/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Request my data" })).toBeNull();
    expect(screen.queryByText(/You can request another export on/)).toBeNull();
    expect(await axe(container)).toHaveNoViolations();
  });

  it("the ready state tells the user when the next export is allowed (the same instant the link expires)", () => {
    render(<DataExportForm initialState={{ ok: true, url: URL_, expiresAt: EXPIRES }} />);
    expect(screen.getByText(/You can request another export from that time/)).toBeInTheDocument();
  });

  it("the Sign in again link is a >=44px target", async () => {
    m.requestDataExport.mockResolvedValue({ ok: false, error: "unauthenticated" });
    render(<DataExportForm initialState={null} />);
    await submit();
    expect(screen.getByRole("link", { name: "Sign in again" }).className).toContain("min-h-[44px]");
  });
});

describe("DataExportForm — server-provided initial states", () => {
  it("an existing ready export shows the link immediately (re-signed by the server)", async () => {
    const { container } = render(
      <DataExportForm initialState={{ ok: true, url: URL_, expiresAt: EXPIRES }} />
    );
    expect(screen.getByRole("link", { name: "Download your data" })).toHaveAttribute("href", URL_);
    expect(screen.queryByRole("button", { name: "Request my data" })).toBeNull();
    expect(await axe(container)).toHaveNoViolations();
  });

  it("a rate-limited initial state explains when the next export is allowed", async () => {
    const { container } = render(
      <DataExportForm
        initialState={{
          ok: false,
          error: "rate-limited",
          nextAllowedAt: "2026-12-16T06:00:00.000Z",
        }}
      />
    );
    expect(screen.getByText(/You can request another export on/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Request my data" })).toBeNull();
    expect(await axe(container)).toHaveNoViolations();
  });
});
