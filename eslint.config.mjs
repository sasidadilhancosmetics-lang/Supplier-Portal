import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Scratch / rehearsal artifacts (gitignored, not app source). Flat config
    // does not read .gitignore, so list them or lint scans thousands of files.
    "tmp-*/**",
    "tmp-*.ts",
    ".local/**",
    "test-results/**",
    "playwright-report/**",
    ".claude/**",
  ]),
]);

export default eslintConfig;
