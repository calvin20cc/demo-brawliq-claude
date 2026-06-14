import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "node:path";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./vitest.setup.ts"],
    include: ["**/*.{test,spec}.{ts,tsx}"],
    exclude: [
      "**/node_modules/**",
      "**/.next/**",
      "**/out/**",
      "**/build/**",
      "**/coverage/**",
      "**/tests/e2e/**",
      "**/_bmad-output/**",
      "**/_bmad/**",
      "**/.claude/**",
    ],
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./"),
      // server-only throws in jsdom (no react-server export condition). Alias to the
      // empty shim so tests that mock server-only modules don't crash on import.
      // See: deferred-work.md story-1.3 code review — "import 'server-only' throws in Vitest"
      "server-only": path.resolve(__dirname, "node_modules/server-only/empty.js"),
    },
  },
});
