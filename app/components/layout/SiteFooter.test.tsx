import { fireEvent, render, screen } from "@testing-library/react";
import { axe } from "vitest-axe";
import { beforeEach, describe, expect, it } from "vitest";

import { CookieConsent } from "@/app/components/consent/CookieConsent";
import { CONSENT_COOKIE, createConsentRecord, serializeConsent } from "@/app/lib/consent/consent";
import { __resetConsentStoreForTests } from "@/app/lib/consent/store";
import { ConsentProvider } from "@/app/lib/consent/useConsent";

import { SiteFooter } from "./SiteFooter";

beforeEach(() => {
  document.cookie = `${CONSENT_COOKIE}=${serializeConsent(createConsentRecord({ analytics: false, marketing: false }))}; Path=/`;
  __resetConsentStoreForTests();
});

function renderFooter() {
  return render(
    <ConsentProvider>
      <SiteFooter />
      <CookieConsent />
    </ConsentProvider>
  );
}

describe("SiteFooter", () => {
  it("is a footer landmark with a Manage cookies button of at least 44px", () => {
    renderFooter();
    expect(screen.getByRole("contentinfo")).toBeInTheDocument();
    const button = screen.getByRole("button", { name: "Manage cookies" });
    expect(button).toHaveAttribute("type", "button");
    expect(button.className).toContain("min-h-[44px]");
  });

  it("does not link to routes that don't exist yet (Privacy/Terms arrive in 5.10)", () => {
    renderFooter();
    expect(screen.queryAllByRole("link")).toHaveLength(0);
  });

  it("clicking Manage cookies reopens the sheet, and closing returns focus to the button", () => {
    renderFooter();
    expect(screen.queryByRole("dialog")).toBeNull(); // valid stored decision → no sheet
    const button = screen.getByRole("button", { name: "Manage cookies" });
    button.focus();
    fireEvent.click(button);
    expect(screen.getByRole("dialog", { name: "Cookie preferences" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reject non-essential" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(button);
  });

  it("passes axe", async () => {
    const { container } = renderFooter();
    expect(await axe(container)).toHaveNoViolations();
  });
});
