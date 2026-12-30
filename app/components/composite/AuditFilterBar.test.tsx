import { render, screen } from "@testing-library/react";
import { axe } from "vitest-axe";
import { describe, expect, it } from "vitest";

import { AuditFilterBar } from "./AuditFilterBar";

function setup(overrides: Partial<Parameters<typeof AuditFilterBar>[0]> = {}) {
  return render(
    <AuditFilterBar
      actorId=""
      actorRole=""
      action=""
      targetTable=""
      dateFrom=""
      dateTo=""
      actions={["admin.cache.purge", "admin.ingest.rerun"]}
      actorRoles={["admin", "system", "user"]}
      targetTables={["ingest_runs", "users"]}
      {...overrides}
    />
  );
}

describe("AuditFilterBar", () => {
  it("renders a GET form (no client JS needed to apply filters)", () => {
    setup();
    const form = screen.getByRole("form", { name: "Filter audit log" });
    expect(form).toHaveAttribute("method", "get");
  });

  it("renders every known action/role/target-table as a dropdown option", () => {
    setup();
    expect(screen.getByRole("option", { name: "admin.cache.purge" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "admin.ingest.rerun" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "admin" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "ingest_runs" })).toBeInTheDocument();
  });

  it("pre-fills the current filter values so a reload doesn't lose them", () => {
    setup({ actorId: "u-1", actorRole: "admin", dateFrom: "2026-12-01" });
    expect(screen.getByLabelText("Actor ID")).toHaveValue("u-1");
    expect(screen.getByLabelText("Actor role")).toHaveValue("admin");
    expect(screen.getByLabelText("From")).toHaveValue("2026-12-01");
  });

  it("keeps a current filter value selected even when it is missing from the live distinct list", () => {
    setup({ action: "admin.cache.purge.v1" }); // not in the `actions` list passed to setup()
    const select = screen.getByLabelText("Action") as HTMLSelectElement;
    expect(select).toHaveValue("admin.cache.purge.v1");
    expect(screen.getByRole("option", { name: "admin.cache.purge.v1" })).toBeInTheDocument();
  });

  it("does not duplicate a current filter value that is already in the distinct list", () => {
    setup({ actorRole: "admin" });
    expect(screen.getAllByRole("option", { name: "admin" })).toHaveLength(1);
  });

  it("has a Clear link pointing at the unfiltered page", () => {
    setup();
    expect(screen.getByRole("link", { name: "Clear" })).toHaveAttribute("href", "/admin/audit");
  });

  it("has no detectable accessibility violations", async () => {
    const { container } = setup();
    expect(await axe(container)).toHaveNoViolations();
  });
});
