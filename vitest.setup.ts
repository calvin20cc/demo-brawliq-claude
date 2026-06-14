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
