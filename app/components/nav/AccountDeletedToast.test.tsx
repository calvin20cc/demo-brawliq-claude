import { render } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  pathname: "/",
  replace: vi.fn(),
  success: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => m.pathname,
  useRouter: () => ({ replace: m.replace }),
}));
vi.mock("sonner", () => ({ toast: { success: m.success } }));

import { AccountDeletedToast } from "./AccountDeletedToast";

function setUrl(search: string) {
  window.history.replaceState({}, "", `/${search}`);
}

beforeEach(() => {
  vi.clearAllMocks();
  m.pathname = "/";
  setUrl("");
});

describe("AccountDeletedToast", () => {
  it("renders nothing visible", () => {
    const { container } = render(<AccountDeletedToast />);
    expect(container).toBeEmptyDOMElement();
  });

  it("shows the confirmation once for ?account_deleted=1 and strips the param", () => {
    setUrl("?account_deleted=1");
    render(<AccountDeletedToast />);
    expect(m.success).toHaveBeenCalledTimes(1);
    expect(m.success).toHaveBeenCalledWith("Your account has been deleted.", {
      id: "account-deleted",
    });
    expect(m.replace).toHaveBeenCalledWith("/");
  });

  it("keeps any other query params when stripping its own", () => {
    setUrl("?account_deleted=1&ref=nav");
    render(<AccountDeletedToast />);
    expect(m.replace).toHaveBeenCalledWith("/?ref=nav");
  });

  it("keeps the URL #fragment when stripping its own param", () => {
    window.history.replaceState({}, "", "/?account_deleted=1#section");
    render(<AccountDeletedToast />);
    expect(m.replace).toHaveBeenCalledWith("/#section");
  });

  it.each([[""], ["?account_deleted=0"], ["?account_deleted=true"], ["?other=1"]])(
    "does nothing for %s",
    (search) => {
      setUrl(search);
      render(<AccountDeletedToast />);
      expect(m.success).not.toHaveBeenCalled();
      expect(m.replace).not.toHaveBeenCalled();
    }
  );
});
