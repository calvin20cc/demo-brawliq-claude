"use client";

import { useTheme } from "next-themes";

/**
 * Dev-only dark/light toggle for the styleguide (Story 1.2, AC#5).
 * `resolvedTheme` is undefined until next-themes mounts (consistent server/first-client
 * render), so no mount-guard state is needed; the label span suppresses hydration noise.
 */
export function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();

  return (
    <button
      type="button"
      onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
      className="border-border text-text text-body-sm rounded border px-3 py-2"
    >
      Theme: <span suppressHydrationWarning>{resolvedTheme ?? "…"}</span> (toggle)
    </button>
  );
}
