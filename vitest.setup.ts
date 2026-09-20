// Vitest global setup. Registers jest-dom matchers (toBeInTheDocument, etc.)
// and vitest-axe's `toHaveNoViolations` matcher (Story 1.5 a11y gate) for use
// in component tests. Referenced by `test.setupFiles` in vitest.config.ts.
import "@testing-library/jest-dom/vitest";
import { expect, vi } from "vitest";
import * as axeMatchers from "vitest-axe/matchers";

// vitest-axe 0.1.0 ships an empty `extend-expect`, so register its
// `toHaveNoViolations` matcher manually (Story 1.5 a11y gate).
expect.extend(axeMatchers);

// jsdom does not implement matchMedia; next-themes (and many UI libs) call it.
if (typeof window !== "undefined" && !window.matchMedia) {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
}

// jsdom does not implement ResizeObserver; cmdk uses it internally for list
// height tracking. Provide a no-op stub so cmdk mounts without throwing.
if (typeof window !== "undefined" && !window.ResizeObserver) {
  window.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

// jsdom 29.x does not implement HTMLElement.isContentEditable. Polyfill so
// the SearchCommandMenu keydown guard (`?.isContentEditable`) works in tests.
if (
  typeof window !== "undefined" &&
  !Object.prototype.hasOwnProperty.call(HTMLElement.prototype, "isContentEditable")
) {
  Object.defineProperty(HTMLElement.prototype, "isContentEditable", {
    get(this: HTMLElement) {
      const ce = this.getAttribute("contenteditable");
      return ce !== null && ce !== "false";
    },
    configurable: true,
  });
}
