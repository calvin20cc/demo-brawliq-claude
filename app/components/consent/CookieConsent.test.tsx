import { act, fireEvent, render, screen } from "@testing-library/react";
import { axe } from "vitest-axe";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CONSENT_COOKIE, createConsentRecord, serializeConsent } from "@/app/lib/consent/consent";
import { __resetConsentStoreForTests, getConsentSnapshot } from "@/app/lib/consent/store";
import { ConsentProvider, useConsent } from "@/app/lib/consent/useConsent";

import { CookieConsent } from "./CookieConsent";

function clearCookie() {
  document.cookie = `${CONSENT_COOKIE}=; Path=/; Max-Age=0`;
}

function setStoredConsent(analytics: boolean, marketing: boolean) {
  const record = createConsentRecord({ analytics, marketing });
  document.cookie = `${CONSENT_COOKIE}=${serializeConsent(record)}; Path=/`;
}

// Stands in for the footer's "Manage cookies" button.
function Opener() {
  const { openPreferences } = useConsent();
  return (
    <button
      type="button"
      data-manage-cookies
      onClick={(event) => openPreferences(event.currentTarget)}
    >
      Manage cookies
    </button>
  );
}

function renderConsent() {
  return render(
    <ConsentProvider>
      <p>page content</p>
      <Opener />
      <CookieConsent />
    </ConsentProvider>
  );
}

const dialog = () => screen.queryByRole("dialog");
const toggle = (name: string) => screen.getByRole("switch", { name: new RegExp(name) });

beforeEach(() => {
  clearCookie();
  __resetConsentStoreForTests();
});

afterEach(() => {
  clearCookie();
});

describe("CookieConsent — first visit", () => {
  it("shows a non-blocking dialog with Essential locked on and Analytics/Marketing off", () => {
    renderConsent();
    const d = screen.getByRole("dialog", { name: "Cookie preferences" });
    expect(d).toHaveAttribute("aria-modal", "false");
    expect(d).toHaveAccessibleDescription(/off until you choose/);
    expect(toggle("Essential")).toBeChecked();
    expect(toggle("Essential")).toBeDisabled();
    expect(toggle("Analytics")).not.toBeChecked();
    expect(toggle("Marketing")).not.toBeChecked();
  });

  it("is non-blocking: nothing else is inert/aria-hidden and focus is not stolen", () => {
    const { container } = renderConsent();
    expect(document.body).not.toHaveAttribute("aria-hidden");
    expect(container.querySelector("[inert]")).toBeNull();
    expect(container.querySelector("[aria-hidden='true']")).toBeNull();
    expect(screen.getByText("page content")).toBeVisible();
    expect(document.activeElement).toBe(document.body);
  });

  it("sits above the mobile tab bar via the shared CSS variable", () => {
    renderConsent();
    const cls = dialog()!.className;
    expect(cls).toContain("bottom-[calc(var(--bottom-tab-bar-h)+env(safe-area-inset-bottom))]");
    expect(cls).toContain("lg:bottom-0");
    expect(cls).toContain("z-50");
  });

  it("Reject non-essential stores both off, closes, and never shows again", () => {
    renderConsent();
    fireEvent.click(screen.getByRole("button", { name: "Reject non-essential" }));
    expect(dialog()).toBeNull();
    expect(getConsentSnapshot()).toEqual({ status: "decided", analytics: false, marketing: false });
  });

  it("Accept all stores both on and closes", () => {
    renderConsent();
    fireEvent.click(screen.getByRole("button", { name: "Accept all" }));
    expect(dialog()).toBeNull();
    expect(getConsentSnapshot()).toEqual({ status: "decided", analytics: true, marketing: true });
  });

  it("Save choices stores exactly the toggled state", () => {
    renderConsent();
    fireEvent.click(toggle("Analytics"));
    expect(toggle("Analytics")).toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: "Save choices" }));
    expect(dialog()).toBeNull();
    expect(getConsentSnapshot()).toEqual({ status: "decided", analytics: true, marketing: false });
  });

  it("Escape does nothing on the first-visit sheet (stays undecided, everything off)", () => {
    renderConsent();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(dialog()).not.toBeNull();
    expect(getConsentSnapshot()).toEqual({ status: "none" });
  });

  it("all three actions are ≥44px targets", () => {
    renderConsent();
    for (const name of ["Reject non-essential", "Save choices", "Accept all"]) {
      expect(screen.getByRole("button", { name }).className).toContain("min-h-[44px]");
    }
  });

  it("passes axe (first visit, and with toggles on)", async () => {
    const { container } = renderConsent();
    expect(await axe(container)).toHaveNoViolations();
    fireEvent.click(toggle("Analytics"));
    fireEvent.click(toggle("Marketing"));
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("CookieConsent — policy link (Story 5.10)", () => {
  it("links to the cookie section of the Privacy Policy (a page that now exists)", () => {
    renderConsent();
    const link = screen.getByRole("link", { name: "Read our cookie policy" });
    expect(link).toHaveAttribute("href", "/privacy#cookies");
    expect(dialog()).toContainElement(link);
  });
});

describe("CookieConsent — returning visitor", () => {
  it("shows nothing when a valid decision exists", () => {
    setStoredConsent(true, false);
    renderConsent();
    expect(dialog()).toBeNull();
  });

  it("asks again when the stored cookie is malformed", () => {
    document.cookie = `${CONSENT_COOKIE}=garbage; Path=/`;
    renderConsent();
    expect(dialog()).not.toBeNull();
  });
});

describe("CookieConsent — reopened via Manage cookies", () => {
  it("pre-fills from the stored choices", () => {
    setStoredConsent(true, false);
    renderConsent();
    fireEvent.click(screen.getByRole("button", { name: "Manage cookies" }));
    expect(toggle("Analytics")).toBeChecked();
    expect(toggle("Marketing")).not.toBeChecked();
  });

  it("moves focus to the heading and returns it to the opener on close", () => {
    setStoredConsent(false, false);
    renderConsent();
    const opener = screen.getByRole("button", { name: "Manage cookies" });
    opener.focus();
    fireEvent.click(opener);
    expect(document.activeElement).toBe(
      screen.getByRole("heading", { name: "Cookie preferences" })
    );
    fireEvent.click(screen.getByRole("button", { name: "Save choices" }));
    expect(dialog()).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it("Escape closes the sheet WITHOUT saving and restores focus", () => {
    setStoredConsent(true, true);
    renderConsent();
    const opener = screen.getByRole("button", { name: "Manage cookies" });
    opener.focus();
    fireEvent.click(opener);
    fireEvent.click(toggle("Analytics")); // change, but don't save
    fireEvent.keyDown(document, { key: "Escape" });
    expect(dialog()).toBeNull();
    expect(getConsentSnapshot()).toEqual({ status: "decided", analytics: true, marketing: true });
    expect(document.activeElement).toBe(opener);
  });

  it("withdrawing analytics persists the new choice", () => {
    setStoredConsent(true, true);
    renderConsent();
    fireEvent.click(screen.getByRole("button", { name: "Manage cookies" }));
    fireEvent.click(toggle("Analytics"));
    fireEvent.click(screen.getByRole("button", { name: "Save choices" }));
    expect(getConsentSnapshot()).toEqual({ status: "decided", analytics: false, marketing: true });
  });

  it("re-initialises the toggles each time it opens (discarded edits don't linger)", () => {
    setStoredConsent(false, false);
    renderConsent();
    fireEvent.click(screen.getByRole("button", { name: "Manage cookies" }));
    fireEvent.click(toggle("Analytics"));
    fireEvent.keyDown(document, { key: "Escape" });
    fireEvent.click(screen.getByRole("button", { name: "Manage cookies" }));
    expect(toggle("Analytics")).not.toBeChecked();
  });

  it("passes axe when reopened", async () => {
    setStoredConsent(true, false);
    const { container } = renderConsent();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Manage cookies" }));
    });
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("CookieConsent — review hardening", () => {
  it("gives Reject non-essential and Accept all the same (primary) weight; Save is secondary", () => {
    renderConsent();
    const cls = (name: string) => screen.getByRole("button", { name }).className;
    expect(cls("Reject non-essential")).toBe(cls("Accept all"));
    expect(cls("Save choices")).not.toBe(cls("Accept all"));
  });

  it("does not put the invalid readOnly attribute on the Essential checkbox", () => {
    renderConsent();
    expect(toggle("Essential")).not.toHaveAttribute("readonly");
  });

  it("Escape is ignored when it was already handled, during IME composition, or while focus is in another control", () => {
    setStoredConsent(true, true);
    renderConsent();
    fireEvent.click(screen.getByRole("button", { name: "Manage cookies" }));

    const handled = new KeyboardEvent("keydown", { key: "Escape", cancelable: true });
    handled.preventDefault();
    document.dispatchEvent(handled);
    expect(dialog()).not.toBeNull();

    fireEvent.keyDown(document, { key: "Escape", isComposing: true });
    expect(dialog()).not.toBeNull();

    const other = document.createElement("input");
    document.body.appendChild(other);
    other.focus();
    fireEvent.keyDown(other, { key: "Escape" });
    expect(dialog()).not.toBeNull();
    other.remove();

    // Focus inside the sheet (the heading was focused on open) still closes it.
    screen.getByRole("heading", { name: "Cookie preferences" }).focus();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    expect(dialog()).toBeNull();
  });

  it("re-syncs the toggles when the stored decision changes underneath the open sheet", () => {
    setStoredConsent(false, false);
    renderConsent();
    fireEvent.click(screen.getByRole("button", { name: "Manage cookies" }));
    expect(toggle("Analytics")).not.toBeChecked();
    // Another tab saves a new decision; this tab notices on focus.
    act(() => {
      setStoredConsent(true, false);
      window.dispatchEvent(new Event("focus"));
    });
    expect(toggle("Analytics")).toBeChecked();
  });

  it("keeps focus on the first opener when Manage cookies is activated while the sheet is open", () => {
    setStoredConsent(false, false);
    renderConsent();
    const opener = screen.getByRole("button", { name: "Manage cookies" });
    opener.focus();
    fireEvent.click(opener);
    fireEvent.click(opener); // second activation must not record an element inside the sheet
    fireEvent.click(screen.getByRole("button", { name: "Save choices" }));
    expect(document.activeElement).toBe(opener);
  });

  it("falls back to the footer Manage cookies button when the opener has unmounted", () => {
    setStoredConsent(false, false);
    const { rerender } = render(
      <ConsentProvider>
        <Opener />
        <CookieConsent />
      </ConsentProvider>
    );
    const first = screen.getByRole("button", { name: "Manage cookies" });
    fireEvent.click(first);
    // Replace the opener with a different element that carries the same marker.
    rerender(
      <ConsentProvider>
        <div>
          <Opener />
        </div>
        <CookieConsent />
      </ConsentProvider>
    );
    expect(first.isConnected).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Save choices" }));
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Manage cookies" }));
  });

  it("does not move focus when the first-visit sheet is decided", () => {
    renderConsent();
    fireEvent.click(screen.getByRole("button", { name: "Reject non-essential" }));
    expect(document.activeElement).toBe(document.body);
  });

  it("publishes its height as --consent-sheet-h while visible and resets it when it closes", () => {
    const height = vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(180);
    renderConsent();
    expect(document.documentElement.style.getPropertyValue("--consent-sheet-h")).toBe("180px");
    fireEvent.click(screen.getByRole("button", { name: "Accept all" }));
    expect(document.documentElement.style.getPropertyValue("--consent-sheet-h")).toBe("0px");
    height.mockRestore();
  });
});

describe("CookieConsent — before the client has read the cookie", () => {
  it("renders nothing on the server (unknown snapshot) — no flash, no hydration mismatch", async () => {
    const { renderToString } = await import("react-dom/server");
    const html = renderToString(
      <ConsentProvider>
        <CookieConsent />
      </ConsentProvider>
    );
    expect(html).toBe("");
  });
});
