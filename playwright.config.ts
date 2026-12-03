import path from "node:path";

import { defineConfig, devices } from "@playwright/test";
import dotenv from "dotenv";

// Local secrets for Auth0 + Neon + optional E2E_SUPPLIER_* (never commit .env.local).
dotenv.config({ path: path.resolve(__dirname, ".env.local") });

/**
 * Browser end-to-end tests (Playwright).
 *
 * Projects:
 * - chromium: anonymous smoke (always)
 * - setup + supplier: Auth0 login when E2E_SUPPLIER_EMAIL/PASSWORD are set
 *
 * Run: npm run test:e2e
 * UI mode: npm run test:e2e:ui
 */
const port = Number(process.env.PLAYWRIGHT_PORT ?? 3000);
const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? `http://localhost:${port}`;
const supplierAuthFile = path.join(__dirname, "e2e", ".auth", "supplier.json");
const hasSupplierCreds = Boolean(
  process.env.E2E_SUPPLIER_EMAIL?.trim() && process.env.E2E_SUPPLIER_PASSWORD,
);

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  timeout: 60_000,
  use: {
    baseURL,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "chromium",
      testIgnore: [/auth\.setup\.ts/, /\.authenticated\.spec\.ts/],
      use: { ...devices["Desktop Chrome"] },
    },
    ...(hasSupplierCreds
      ? [
          {
            name: "setup",
            testMatch: /auth\.setup\.ts/,
            use: { ...devices["Desktop Chrome"] },
          },
          {
            name: "supplier",
            dependencies: ["setup"],
            testMatch: /\.authenticated\.spec\.ts/,
            use: {
              ...devices["Desktop Chrome"],
              storageState: supplierAuthFile,
            },
          },
        ]
      : []),
  ],
  webServer: process.env.PLAYWRIGHT_BASE_URL
    ? undefined
    : {
        command: process.env.CI ? "npm run start" : "npm run dev",
        url: baseURL,
        reuseExistingServer: !process.env.CI,
        timeout: 180_000,
        env: {
          ...process.env,
          APP_BASE_URL: process.env.APP_BASE_URL ?? baseURL,
        },
      },
});
