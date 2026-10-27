import { render } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockToastError, mockReplace } = vi.hoisted(() => ({
  mockToastError: vi.fn(),
  mockReplace: vi.fn(),
}));

vi.mock("sonner", () => ({ toast: { error: mockToastError } }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/ufc/fighter/x",
  useRouter: () => ({ replace: mockReplace }),
}));

import { AuthErrorToast } from "./AuthErrorToast";

beforeEach(() => {
  vi.clearAllMocks();
  window.history.replaceState(null, "", "/");
});

describe("AuthErrorToast", () => {
  it("does nothing without ?auth_error=1", () => {
    render(<AuthErrorToast />);
    expect(mockToastError).not.toHaveBeenCalled();
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it("shows a toast and strips the param when ?auth_error=1", () => {
    window.history.replaceState(null, "", "/?auth_error=1");
    render(<AuthErrorToast />);
    expect(mockToastError).toHaveBeenCalledTimes(1);
    expect(mockToastError).toHaveBeenCalledWith(expect.any(String), { id: "auth-error" });
    expect(mockReplace).toHaveBeenCalledWith("/ufc/fighter/x");
  });

  it("preserves other query params when stripping", () => {
    window.history.replaceState(null, "", "/?tab=stats&auth_error=1");
    render(<AuthErrorToast />);
    expect(mockReplace).toHaveBeenCalledWith("/ufc/fighter/x?tab=stats");
  });

  it("ignores other auth_error values", () => {
    window.history.replaceState(null, "", "/?auth_error=0");
    render(<AuthErrorToast />);
    expect(mockToastError).not.toHaveBeenCalled();
  });
});
