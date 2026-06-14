// Type augmentation for the vitest-axe `toHaveNoViolations` matcher (Story 1.5).
// vitest-axe 0.1.0 ships its matcher types only under an internal dist subpath
// with no package `exports` map, so we declare the signature here rather than
// import it. The matcher itself is registered in vitest.setup.ts.
import "vitest";

interface AxeMatchers<R = unknown> {
  toHaveNoViolations(): R;
}

declare module "vitest" {
  /* eslint-disable @typescript-eslint/no-empty-object-type, @typescript-eslint/no-explicit-any */
  interface Assertion<T = any> extends AxeMatchers<T> {}
  interface AsymmetricMatchersContaining extends AxeMatchers {}
  /* eslint-enable @typescript-eslint/no-empty-object-type, @typescript-eslint/no-explicit-any */
}
