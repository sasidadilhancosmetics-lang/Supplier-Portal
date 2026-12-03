import { defineConfig, devices } from "@playwright/test";

/**
 * Browser end-to-end tests (Playwright).
 *
 * Local: uses your existing .env.local (Auth0 + Neon) via `next dev`.
 * CI e2e is not enabled yet — needs approved GitHub secrets for Auth0/DB.
 *
 * Run: npm run test:e2e
 * UI mode (easier while learning): npm run test:e2e:ui
 */
const port = Number(process.env.PLAYWRIGHT_PORT ?? 3000);
// Prefer localhost over 127.0.0.1 so Next.js allowedDevOrigins does not block HMR assets.
const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? `http://localhost:${port}`;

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
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  // Start Next only when we are not pointed at an already-running server.
  webServer: process.env.PLAYWRIGHT_BASE_URL
    ? undefined
    : {
        command: "npm run dev",
        url: baseURL,
        reuseExistingServer: !process.env.CI,
        timeout: 120_000,
      },
});
