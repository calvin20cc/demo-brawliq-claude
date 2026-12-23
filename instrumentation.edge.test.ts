import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ init: vi.fn() }));
vi.mock("@sentry/nextjs", () => ({ init: m.init }));

describe("instrumentation.edge", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
  });

  it("tags every edge event with service: web (Story 6.4)", async () => {
    await import("./instrumentation.edge");
    expect(m.init).toHaveBeenCalledTimes(1);
    expect(m.init).toHaveBeenCalledWith(
      expect.objectContaining({ initialScope: { tags: { service: "web" } } })
    );
  });
});
