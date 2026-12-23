import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: m.refresh }) }));

import { IngestAutoRefresh, REFRESH_INTERVAL_MS } from "./IngestAutoRefresh";

function setVisibility(state: "visible" | "hidden") {
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state });
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  setVisibility("visible");
});

afterEach(() => {
  vi.useRealTimers();
  setVisibility("visible");
});

describe("IngestAutoRefresh", () => {
  it("shows when the data was read, in UTC", () => {
    render(<IngestAutoRefresh generatedAt="2026-12-20T15:10:34.963Z" />);
    expect(screen.getByText(/Updated 15:10:34 UTC/)).toBeInTheDocument();
  });

  it("refreshes the route every 30 seconds while visible", () => {
    render(<IngestAutoRefresh generatedAt="2026-12-20T15:10:34.963Z" />);
    expect(m.refresh).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(REFRESH_INTERVAL_MS);
    });
    expect(m.refresh).toHaveBeenCalledTimes(1);
    act(() => {
      vi.advanceTimersByTime(REFRESH_INTERVAL_MS);
    });
    expect(m.refresh).toHaveBeenCalledTimes(2);
  });

  it("does not refresh while the tab is hidden", () => {
    setVisibility("hidden");
    render(<IngestAutoRefresh generatedAt="2026-12-20T15:10:34.963Z" />);
    act(() => {
      vi.advanceTimersByTime(REFRESH_INTERVAL_MS * 3);
    });
    expect(m.refresh).not.toHaveBeenCalled();
  });

  it("refreshes once when the tab becomes visible after being stale, but not if it was just refreshed", () => {
    render(<IngestAutoRefresh generatedAt="2026-12-20T15:10:34.963Z" />);
    setVisibility("hidden");
    act(() => {
      vi.advanceTimersByTime(REFRESH_INTERVAL_MS * 2);
    });
    expect(m.refresh).not.toHaveBeenCalled();
    setVisibility("visible");
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(m.refresh).toHaveBeenCalledTimes(1);
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(m.refresh).toHaveBeenCalledTimes(1);
  });

  it("the Refresh button refreshes on demand", () => {
    render(<IngestAutoRefresh generatedAt="2026-12-20T15:10:34.963Z" />);
    fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
    expect(m.refresh).toHaveBeenCalledTimes(1);
  });

  it("announces only a USER-initiated refresh: the visible stamp is not a live region", () => {
    const { rerender } = render(<IngestAutoRefresh generatedAt="2026-12-20T15:10:34.963Z" />);
    const live = screen.getByRole("status");
    expect(live).toHaveTextContent("");
    // a background tick + new data: nothing is announced
    act(() => {
      vi.advanceTimersByTime(REFRESH_INTERVAL_MS);
    });
    rerender(<IngestAutoRefresh generatedAt="2026-12-20T15:11:04.963Z" />);
    expect(screen.getByRole("status")).toHaveTextContent("");
    expect(screen.getByText(/Updated 15:11:04 UTC/).closest("[aria-live]")).toBeNull();
    // a manual click announces "Refreshing…", then the new stamp when the data arrives
    fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
    expect(screen.getByRole("status")).toHaveTextContent("Refreshing…");
    rerender(<IngestAutoRefresh generatedAt="2026-12-20T15:11:34.963Z" />);
    expect(screen.getByRole("status")).toHaveTextContent("Updated 15:11:34 UTC");
  });

  it("stops its timer and listener on unmount", () => {
    const { unmount } = render(<IngestAutoRefresh generatedAt="2026-12-20T15:10:34.963Z" />);
    unmount();
    act(() => {
      vi.advanceTimersByTime(REFRESH_INTERVAL_MS * 3);
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(m.refresh).not.toHaveBeenCalled();
  });

  it("does not stack timers across re-renders", () => {
    const { rerender } = render(<IngestAutoRefresh generatedAt="2026-12-20T15:10:34.963Z" />);
    rerender(<IngestAutoRefresh generatedAt="2026-12-20T15:11:04.963Z" />);
    act(() => {
      vi.advanceTimersByTime(REFRESH_INTERVAL_MS);
    });
    expect(m.refresh).toHaveBeenCalledTimes(1);
  });
});
