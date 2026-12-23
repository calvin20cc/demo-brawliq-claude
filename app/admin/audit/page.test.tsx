import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/app/lib/auth/admin", () => ({ requireAdminStrict: vi.fn() }));
vi.mock("@/app/lib/db/queries/auditLog", () => ({
  getAuditLogPage: vi.fn(),
  fetchDistinctActions: vi.fn(),
  fetchDistinctActorRoles: vi.fn(),
  fetchDistinctTargetTables: vi.fn(),
}));

import AdminAuditPage, { metadata } from "./page";

describe("AdminAuditPage", () => {
  it("is noindex and titled for the admin area", () => {
    expect(metadata.robots).toEqual({ index: false, follow: false });
    expect(String(metadata.title)).toMatch(/Audit log/);
  });

  it("is a <main> with one h1 wrapping the gated content in Suspense", () => {
    const tree = AdminAuditPage({ searchParams: Promise.resolve({}) }) as {
      type: string;
      props: { children: Array<{ type: unknown; props: { children?: unknown } }> };
    };
    expect(tree.type).toBe("main");
    const [h1, suspense] = tree.props.children;
    expect(h1!.type).toBe("h1");
    expect(suspense!.type).toBe(Symbol.for("react.suspense"));
  });
});
