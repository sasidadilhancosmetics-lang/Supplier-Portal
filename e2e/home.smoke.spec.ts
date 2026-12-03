import { expect, test } from "@playwright/test";

/**
 * First smoke test: anonymous home page loads and shows the main CTAs.
 * Logged-in users are redirected away from `/` — run this while signed out
 * (or in a clean browser context with no Auth0 cookies).
 */
test.describe("home smoke", () => {
  test("anonymous visitor sees brand and sign-in actions", async ({ page }) => {
    await page.goto("/");

    const main = page.locator("#main-content");

    // Brand is visually the logo; accessible name comes from the sr-only text.
    await expect(
      main.getByRole("heading", { name: "Supplier Portal" }),
    ).toBeVisible();

    // Header also has Log in — scope to main so Playwright strict mode is happy.
    await expect(main.getByRole("link", { name: "Log in" })).toBeVisible();
    await expect(
      main.getByRole("link", { name: "Register as supplier" }),
    ).toBeVisible();

    // Copy that explains what the portal is for (stable product language).
    await expect(
      main.getByText(/manage suppliers|availability requests|purchase orders/i),
    ).toBeVisible();
  });
});
