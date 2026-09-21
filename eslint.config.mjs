import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import prettier from "eslint-config-prettier";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Disable ESLint stylistic rules that conflict with Prettier.
  // MUST come after Next.js configs.
  prettier,
  globalIgnores([
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    "coverage/**",
    "_bmad-output/**",
    "_bmad/**",
    ".claude/**",
    "packages/**/.venv/**",
  ]),
]);

export default eslintConfig;
