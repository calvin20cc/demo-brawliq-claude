import { StrictMode } from "react";
import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  track: vi.fn(),
  pathname: "/ufc/fighter/jon-jones",
  replace: vi.fn(),
}));

vi.mock("@/app/lib/analytics/events", () => ({ trackFunnelEvent: m.track }));
vi.mock("next/navigation", () => ({
  usePathname: () => m.pathname,
  useRouter: () => ({ replace: m.replace }),
}));

import { CONSENT_COOKIE } from "@/app/lib/consent/consent";
import { __resetConsentStoreForTests, setConsent } from "@/app/lib/consent/store";
import { ConsentProvider } from "@/app/lib/consent/useConsent";

import { AccountCreatedTracker } from "./AccountCreatedTracker";
import { LANDING_SESSION_KEY, LandingTracker } from "./LandingTracker";
import { PredictionViewTracker } from "./PredictionViewTracker";

beforeEach(() => {
  vi.clearAllMocks();
  m.pathname = "/ufc/fighter/jon-jones";
  document.cookie = `${CONSENT_COOKIE}=; Path=/; Max-Age=0`;
  __resetConsentStoreForTests();
  window.sessionStorage.clear();
  window.history.replaceState(null, "", "/");
});

describe("LandingTracker", () => {
  const ui = (
    <ConsentProvider>
      <LandingTracker />
    </ConsentProvider>
  );

  it("sends nothing and stores nothing before analytics consent", () => {
    render(ui);
    expect(m.track).not.toHaveBeenCalled();
    expect(window.sessionStorage.getItem(LANDING_SESSION_KEY)).toBeNull();
  });

  it("with consent: one landing event with only a coarse section, never the path", () => {
    setConsent({ analytics: true, marketing: false });
    render(ui);
    expect(m.track).toHaveBeenCalledTimes(1);
    expect(m.track).toHaveBeenCalledWith("landing", { section: "fighter" });
    expect(JSON.stringify(m.track.mock.calls)).not.toContain("jon-jones");
  });

  it("once per session: a re-mount (or StrictMode) does not send again", () => {
    setConsent({ analytics: true, marketing: false });
    render(<StrictMode>{ui}</StrictMode>);
    render(ui);
    expect(m.track).toHaveBeenCalledTimes(1);
  });

  it("consent granted mid-session lands from the page being viewed at that moment", async () => {
    render(ui);
    m.pathname = "/ufc/event/ufc-300";
    await act(async () => setConsent({ analytics: true, marketing: false }));
    expect(m.track).toHaveBeenCalledWith("landing", { section: "event" });
  });

  it("blocked sessionStorage: skips quietly instead of firing", () => {
    setConsent({ analytics: true, marketing: false });
    const spy = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(() => render(ui)).not.toThrow();
    expect(m.track).not.toHaveBeenCalled();
    spy.mockRestore();
  });
});

describe("AccountCreatedTracker", () => {
  it("fires account_created once and strips the flag, keeping other params and the hash", () => {
    window.history.replaceState(null, "", "/home?tab=a&account_created=1#top");
    m.pathname = "/home";
    render(
      <StrictMode>
        <AccountCreatedTracker />
      </StrictMode>
    );
    expect(m.track).toHaveBeenCalledTimes(1);
    expect(m.track).toHaveBeenCalledWith("account_created");
    expect(m.replace).toHaveBeenLastCalledWith("/home?tab=a#top", { scroll: false });
  });

  it("does nothing without the flag, or with any other value", () => {
    render(<AccountCreatedTracker />);
    window.history.replaceState(null, "", "/home?account_created=2");
    render(<AccountCreatedTracker />);
    expect(m.track).not.toHaveBeenCalled();
    expect(m.replace).not.toHaveBeenCalled();
  });
});

describe("PredictionViewTracker", () => {
  type IOCallback = (entries: Array<{ isIntersecting: boolean }>) => void;
  let callback: IOCallback;
  const observe = vi.fn();
  const disconnect = vi.fn();
  let options: IntersectionObserverInit | undefined;

  beforeEach(() => {
    setConsent({ analytics: true, marketing: false }); // the observer only runs with consent
    observe.mockClear();
    disconnect.mockClear();
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(cb: IOCallback, opts?: IntersectionObserverInit) {
          callback = cb;
          options = opts;
        }
        observe = observe;
        disconnect = disconnect;
      }
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  function renderTracker(confident = true) {
    return render(
      <div>
        <section data-testid="prediction" />
        <PredictionViewTracker confident={confident} />
      </div>
    );
  }

  it("observes the element before it at 50% and fires once when it is visible", () => {
    const { getByTestId } = renderTracker(false);
    expect(observe).toHaveBeenCalledWith(getByTestId("prediction"));
    expect(options?.threshold).toBe(0.5);

    callback([{ isIntersecting: false }]);
    expect(m.track).not.toHaveBeenCalled();
    callback([{ isIntersecting: true }]);
    expect(m.track).toHaveBeenCalledWith("prediction_view", { confident: false });
    expect(disconnect).toHaveBeenCalled();
  });

  it("does not observe without analytics consent, and starts once consent is granted mid-view", async () => {
    document.cookie = `${CONSENT_COOKIE}=; Path=/; Max-Age=0`;
    __resetConsentStoreForTests(); // undo the describe's default consent: visitor hasn't decided
    render(
      <ConsentProvider>
        <div>
          <section />
          <PredictionViewTracker confident />
        </div>
      </ConsentProvider>
    );
    expect(observe).not.toHaveBeenCalled();
    await act(async () => setConsent({ analytics: true, marketing: false }));
    expect(observe).toHaveBeenCalledTimes(1);
    callback([{ isIntersecting: true }]);
    expect(m.track).toHaveBeenCalledWith("prediction_view", { confident: true });
  });

  it("renders only a hidden, aria-hidden marker (no layout or SEO output)", () => {
    const { container } = renderTracker();
    const marker = container.querySelector("span[hidden]");
    expect(marker).not.toBeNull();
    expect(marker).toHaveAttribute("aria-hidden", "true");
    expect(marker?.textContent).toBe("");
  });

  it("without IntersectionObserver it does nothing and does not throw", () => {
    vi.unstubAllGlobals();
    vi.stubGlobal("IntersectionObserver", undefined);
    expect(() => renderTracker()).not.toThrow();
    expect(m.track).not.toHaveBeenCalled();
  });

  it("disconnects on unmount", () => {
    renderTracker().unmount();
    expect(disconnect).toHaveBeenCalled();
  });
});
