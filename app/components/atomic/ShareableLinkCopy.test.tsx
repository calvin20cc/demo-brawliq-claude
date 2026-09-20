// vi.mock must appear before component imports (hoisting requirement)
import { vi, describe, it, expect, beforeEach } from "vitest";

vi.mock("sonner", () => ({ toast: vi.fn() }));

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { toast } from "sonner";
import { ShareableLinkCopy } from "./ShareableLinkCopy";

const TEST_URL = "https://brawliq.com/compare/ufc/ilia-topuria/max-holloway";

const writeText = vi.fn();

beforeEach(() => {
  Object.defineProperty(navigator, "clipboard", {
    value: { writeText },
    writable: true,
    configurable: true,
  });
  writeText.mockReset();
  vi.mocked(toast).mockReset();
});

function renderShareButton(url = TEST_URL) {
  return render(<ShareableLinkCopy url={url} />);
}

describe("ShareableLinkCopy — idle state", () => {
  it("renders a 'Share' button by default", () => {
    renderShareButton();
    expect(screen.getByRole("button", { name: /share/i })).toBeInTheDocument();
  });

  it("accepts a custom label", () => {
    render(<ShareableLinkCopy url={TEST_URL} label="Copy link" />);
    expect(screen.getByRole("button", { name: /copy link/i })).toBeInTheDocument();
  });
});

describe("ShareableLinkCopy — successful copy", () => {
  it("calls navigator.clipboard.writeText with the URL", async () => {
    writeText.mockResolvedValue(undefined);
    renderShareButton();
    fireEvent.click(screen.getByRole("button", { name: /share/i }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(TEST_URL));
  });

  it("transitions to 'Copied' state and fires toast on success", async () => {
    writeText.mockResolvedValue(undefined);
    renderShareButton();
    fireEvent.click(screen.getByRole("button", { name: /share/i }));
    await waitFor(() => expect(screen.getByText("Copied")).toBeInTheDocument());
    expect(toast).toHaveBeenCalledWith("Comparison copied");
  });

  it("has aria-label 'Link copied' in copied state", async () => {
    writeText.mockResolvedValue(undefined);
    renderShareButton();
    fireEvent.click(screen.getByRole("button", { name: /share/i }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /link copied/i })).toBeInTheDocument()
    );
  });

  it("resets to 'Share' after 2 seconds", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    writeText.mockResolvedValue(undefined);
    renderShareButton();
    fireEvent.click(screen.getByRole("button", { name: /share/i }));
    await waitFor(() => expect(screen.getByText("Copied")).toBeInTheDocument());

    act(() => {
      vi.advanceTimersByTime(2000);
    });

    await waitFor(() => expect(screen.getByRole("button", { name: /share/i })).toBeInTheDocument());
    vi.useRealTimers();
  });
});

describe("ShareableLinkCopy — error fallback", () => {
  it("shows a fallback text input when clipboard throws", async () => {
    writeText.mockRejectedValue(new Error("Permission denied"));
    renderShareButton();
    fireEvent.click(screen.getByRole("button", { name: /share/i }));
    await waitFor(() =>
      expect(screen.getByRole("textbox", { name: /shareable comparison url/i })).toBeInTheDocument()
    );
  });

  it("fallback input is readOnly and contains the URL", async () => {
    writeText.mockRejectedValue(new Error("Permission denied"));
    renderShareButton();
    fireEvent.click(screen.getByRole("button", { name: /share/i }));
    const input = await screen.findByRole("textbox", { name: /shareable comparison url/i });
    expect(input).toHaveAttribute("readonly");
    expect(input).toHaveValue(TEST_URL);
  });

  it("hides the share button in error state", async () => {
    writeText.mockRejectedValue(new Error("Permission denied"));
    renderShareButton();
    fireEvent.click(screen.getByRole("button", { name: /share/i }));
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: /share/i })).not.toBeInTheDocument()
    );
  });

  it("does not fire toast on clipboard failure", async () => {
    writeText.mockRejectedValue(new Error("Permission denied"));
    renderShareButton();
    fireEvent.click(screen.getByRole("button", { name: /share/i }));
    await waitFor(() =>
      expect(screen.getByRole("textbox", { name: /shareable comparison url/i })).toBeInTheDocument()
    );
    expect(toast).not.toHaveBeenCalled();
  });
});

describe("ShareableLinkCopy — double-click guard", () => {
  it("does not call writeText a second time when clicked during 'copied' state", async () => {
    writeText.mockResolvedValue(undefined);
    renderShareButton();

    fireEvent.click(screen.getByRole("button", { name: /share/i }));
    await waitFor(() => expect(screen.getByText("Copied")).toBeInTheDocument());

    // Second click while in 'copied' state — guard must block it
    fireEvent.click(screen.getByRole("button", { name: /link copied/i }));

    expect(writeText).toHaveBeenCalledTimes(1);
  });
});

describe("ShareableLinkCopy — error state recovery", () => {
  it("'Try again' button resets to idle and shows the Share button", async () => {
    writeText.mockRejectedValue(new Error("Permission denied"));
    renderShareButton();
    fireEvent.click(screen.getByRole("button", { name: /share/i }));
    await screen.findByRole("textbox", { name: /shareable comparison url/i });

    fireEvent.click(screen.getByRole("button", { name: /try again/i }));

    await waitFor(() => expect(screen.getByRole("button", { name: /share/i })).toBeInTheDocument());
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("fallback input reflects url prop change while in error state", async () => {
    writeText.mockRejectedValue(new Error("Permission denied"));
    const { rerender } = render(<ShareableLinkCopy url={TEST_URL} />);
    fireEvent.click(screen.getByRole("button", { name: /share/i }));
    await screen.findByRole("textbox", { name: /shareable comparison url/i });

    const NEW_URL = "https://brawliq.com/compare/ufc/ilia-topuria/alex-pereira";
    rerender(<ShareableLinkCopy url={NEW_URL} />);

    expect(screen.getByRole("textbox", { name: /shareable comparison url/i })).toHaveValue(NEW_URL);
  });
});
