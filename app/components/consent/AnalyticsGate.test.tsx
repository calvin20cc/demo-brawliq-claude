import { StrictMode } from "react";
import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  track: vi.fn(),
  init: vi.fn(),
  close: vi.fn(() => Promise.resolve(true)),
  analyticsRenders: vi.fn(),
  beforeSend: undefined as undefined | ((e: { type: string; url: string }) => unknown),
}));

vi.mock("@sentry/nextjs", () => ({ init: m.init, close: m.close }));
vi.mock("@vercel/analytics", () => ({ track: m.track }));
vi.mock("@vercel/analytics/next", () => ({
  Analytics: (props: { beforeSend?: (e: { type: string; url: string }) => unknown }) => {
    m.analyticsRenders();
    m.beforeSend = props.beforeSend;
    return <div data-testid="vercel-analytics" />;
  },
}));

import { CONSENT_COOKIE } from "@/app/lib/consent/consent";
import { __resetConsentStoreForTests, setConsent } from "@/app/lib/consent/store";
import { ConsentProvider } from "@/app/lib/consent/useConsent";
import { closeSentryClient } from "@/app/lib/analytics/sentryClient";
import {
  __queuedFunnelEventsForTests,
  clearFunnelEvents,
  flushFunnelEvents,
  trackFunnelEvent,
} from "@/app/lib/analytics/events";

import { AnalyticsGate } from "./AnalyticsGate";

// Lets the dynamic imports (next/dynamic + the Sentry chain) settle.
const flush = () => act(async () => {});
const settle = async () => {
  await flush();
  await flush();
  await flush();
};

function gate() {
  return (
    <ConsentProvider>
      <AnalyticsGate />
    </ConsentProvider>
  );
}
const renderGate = () => render(gate());

beforeEach(async () => {
  vi.clearAllMocks();
  document.cookie = `${CONSENT_COOKIE}=; Path=/; Max-Age=0`;
  __resetConsentStoreForTests();
  await closeSentryClient(); // reset the module's "initialised" state between tests
  m.close.mockClear();
  m.beforeSend = undefined;
  document.head.replaceChildren();
});

describe("AnalyticsGate — nothing loads before consent", () => {
  it("does nothing while the decision is unknown/none", async () => {
    const { queryByTestId } = renderGate();
    await settle();
    expect(queryByTestId("vercel-analytics")).toBeNull();
    expect(m.analyticsRenders).not.toHaveBeenCalled();
    expect(m.init).not.toHaveBeenCalled();
    expect(document.querySelector("script[src*='vercel']")).toBeNull();
  });

  it("does nothing when the visitor rejected non-essential cookies", async () => {
    setConsent({ analytics: false, marketing: false });
    const { queryByTestId } = renderGate();
    await settle();
    expect(queryByTestId("vercel-analytics")).toBeNull();
    expect(m.init).not.toHaveBeenCalled();
  });

  it("marketing-only consent still loads nothing", async () => {
    setConsent({ analytics: false, marketing: true });
    const { queryByTestId } = renderGate();
    await settle();
    expect(queryByTestId("vercel-analytics")).toBeNull();
    expect(m.init).not.toHaveBeenCalled();
  });
});

describe("AnalyticsGate — after analytics consent", () => {
  it("starts Vercel Analytics and Sentry (once) for a returning, consenting visitor", async () => {
    setConsent({ analytics: true, marketing: false });
    const { findByTestId, rerender } = renderGate();
    await settle();
    expect(await findByTestId("vercel-analytics")).toBeInTheDocument();
    expect(m.init).toHaveBeenCalledTimes(1);
    expect(m.init).toHaveBeenCalledWith(
      expect.objectContaining({
        tracesSampleRate: 0.1,
        environment: "local",
        enabled: false,
        initialScope: { tags: { service: "web" } },
      })
    );

    // Re-renders and unrelated consent updates must not double-init.
    rerender(gate());
    await act(async () => setConsent({ analytics: true, marketing: true }));
    await settle();
    expect(m.init).toHaveBeenCalledTimes(1);
  });

  it("starts both without a reload when consent is granted mid-session", async () => {
    const { queryByTestId, findByTestId } = renderGate();
    await settle();
    expect(queryByTestId("vercel-analytics")).toBeNull();
    await act(async () => setConsent({ analytics: true, marketing: false }));
    await settle();
    expect(await findByTestId("vercel-analytics")).toBeInTheDocument();
    expect(m.init).toHaveBeenCalledTimes(1);
  });
});

describe("AnalyticsGate — withdrawal", () => {
  it("unmounts Analytics, closes Sentry, and beforeSend drops events", async () => {
    setConsent({ analytics: true, marketing: false });
    const { queryByTestId, findByTestId } = renderGate();
    await settle();
    await findByTestId("vercel-analytics");
    expect(m.beforeSend?.({ type: "pageview", url: "/" })).toEqual({ type: "pageview", url: "/" });

    await act(async () => setConsent({ analytics: false, marketing: false }));
    await settle();
    expect(queryByTestId("vercel-analytics")).toBeNull();
    expect(m.close).toHaveBeenCalledTimes(1);
    // An in-flight event after withdrawal is dropped.
    expect(m.beforeSend?.({ type: "event", url: "/" })).toBeNull();
  });

  it("Sentry drops events (errors and transactions) once consent is withdrawn", async () => {
    setConsent({ analytics: true, marketing: false });
    renderGate();
    await settle();
    const opts = m.init.mock.calls[0][0] as {
      beforeSend: (e: object) => object | null;
      beforeSendTransaction: (e: object) => object | null;
    };
    const event = { message: "boom" };
    expect(opts.beforeSend(event)).toBe(event);
    expect(opts.beforeSendTransaction(event)).toBe(event);

    await act(async () => setConsent({ analytics: false, marketing: false }));
    await settle();
    expect(opts.beforeSend(event)).toBeNull();
    expect(opts.beforeSendTransaction(event)).toBeNull();
  });

  it("re-consent starts a fresh Sentry init", async () => {
    setConsent({ analytics: true, marketing: false });
    renderGate();
    await settle();
    await act(async () => setConsent({ analytics: false, marketing: false }));
    await settle();
    await act(async () => setConsent({ analytics: true, marketing: false }));
    await settle();
    expect(m.init).toHaveBeenCalledTimes(2);
    expect(m.close).toHaveBeenCalledTimes(1);
  });

  it("a quick withdraw → re-consent ends with Sentry RUNNING (a late close can't kill the new client)", async () => {
    setConsent({ analytics: true, marketing: false });
    renderGate();
    await act(async () => {
      setConsent({ analytics: false, marketing: false });
      setConsent({ analytics: true, marketing: false });
    });
    await settle();
    // Operations ran in order: init, close, init → the last init is the live one.
    const order = [...m.init.mock.invocationCallOrder, ...m.close.mock.invocationCallOrder];
    expect(Math.max(...m.init.mock.invocationCallOrder)).toBeGreaterThan(
      Math.max(...m.close.mock.invocationCallOrder)
    );
    expect(order.length).toBe(m.init.mock.calls.length + m.close.mock.calls.length);
  });

  it("React StrictMode's mount → cleanup → mount leaves Sentry initialised exactly as consented", async () => {
    setConsent({ analytics: true, marketing: false });
    render(<StrictMode>{gate()}</StrictMode>);
    await settle();
    expect(Math.max(...m.init.mock.invocationCallOrder)).toBeGreaterThan(
      m.close.mock.invocationCallOrder.length ? Math.max(...m.close.mock.invocationCallOrder) : 0
    );
  });
});

describe("AnalyticsGate — funnel event queue (Story 5.10)", () => {
  afterEach(() => {
    vi.useRealTimers();
    delete (window as unknown as { va?: unknown }).va;
    clearFunnelEvents();
  });

  it("flushes queued events once the Analytics script is installed, then stops polling", async () => {
    setConsent({ analytics: true, marketing: false });
    vi.useFakeTimers();
    trackFunnelEvent("first_follow");
    renderGate();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    expect(m.track).not.toHaveBeenCalled(); // script not installed yet → still queued

    (window as unknown as { va?: unknown }).va = vi.fn();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });
    expect(m.track).toHaveBeenCalledTimes(1);
    expect(m.track).toHaveBeenCalledWith("first_follow", undefined);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("withdrawal empties the queue so nothing is sent later", async () => {
    setConsent({ analytics: true, marketing: false });
    renderGate();
    trackFunnelEvent("first_follow");
    expect(__queuedFunnelEventsForTests()).toBe(1);
    await act(async () => setConsent({ analytics: false, marketing: false }));
    // The gate itself emptied the queue (not a later flush call).
    expect(__queuedFunnelEventsForTests()).toBe(0);
    (window as unknown as { va?: unknown }).va = vi.fn();
    expect(flushFunnelEvents()).toBe(true);
    expect(m.track).not.toHaveBeenCalled();
  });
});

describe("AnalyticsGate — resilience", () => {
  it("an init that throws does not throw out of the component", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    m.init.mockImplementationOnce(() => {
      throw new Error("boom");
    });
    setConsent({ analytics: true, marketing: false });
    expect(() => renderGate()).not.toThrow();
    await settle();
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });
});
