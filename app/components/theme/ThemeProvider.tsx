"use client";

import { ThemeProvider as NextThemesProvider } from "next-themes";
import type { ComponentProps } from "react";

/**
 * App-wide theme provider (Story 1.2).
 *
 * Dark is the brand default; light is an opt-in alternate (UX-DR2/UX-DR9).
 * `enableSystem` is intentionally false so we do NOT auto-follow the OS — the
 * fuller "respect system preference" provider is deferred to the UX-DR39 story.
 * Flipping `enableSystem` later is the only change needed to honor that.
 */
export function ThemeProvider({ children, ...props }: ComponentProps<typeof NextThemesProvider>) {
  return (
    <NextThemesProvider
      attribute="class"
      defaultTheme="dark"
      enableSystem={false}
      themes={["light", "dark"]}
      disableTransitionOnChange
      {...props}
    >
      {children}
    </NextThemesProvider>
  );
}
