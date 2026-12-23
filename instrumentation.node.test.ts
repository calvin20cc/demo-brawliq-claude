import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ init: vi.fn() }));
vi.mock("@sentry/nextjs", () => ({ init: m.init }));

describe("instrumentation.node", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
  });

  it("tags every server event with service: web (Story 6.4)", async () => {
    await import("./instrumentation.node");
    expect(m.init).toHaveBeenCalledTimes(1);
    expect(m.init).toHaveBeenCalledWith(
      expect.objectContaining({ initialScope: { tags: { service: "web" } } })
    );
  });
});
