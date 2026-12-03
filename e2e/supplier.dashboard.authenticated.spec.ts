import { expect, test } from "@playwright/test";

/**
 * Logged-in supplier smoke (uses storage state from e2e/auth.setup.ts).
 * Proves the supplier shell loads after Auth0 — not a full business-flow suite yet.
 */
test.describe("supplier dashboard", () => {
  test("shows dashboard and supplier navigation", async ({ page }) => {
    await page.goto("/supplier");

    const main = page.locator("#main-content");

    await expect(main.getByRole("heading", { name: "Dashboard" })).toBeVisible();
    await expect(
      main.getByText(/needs a reply|caught up|plan deliveries/i),
    ).toBeVisible();

    // Supplier nav: one obvious area for the next action after the dashboard.
    await expect(page.getByRole("link", { name: "Requests" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Orders" })).toBeVisible();
  });
});
