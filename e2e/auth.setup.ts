import { expect, test as setup } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

import { loginWithAuth0 } from "./helpers/auth0-login";

const authFile = path.join(__dirname, ".auth", "supplier.json");

/**
 * One-time login per run. Saves Auth0 session cookies for authenticated specs.
 * Requires a real provisioned SUPPLIER user (see docs/auth0-setup.md).
 */
setup("authenticate as supplier", async ({ page }) => {
  const email = process.env.E2E_SUPPLIER_EMAIL?.trim();
  const password = process.env.E2E_SUPPLIER_PASSWORD;

  setup.skip(
    !email || !password,
    "Set E2E_SUPPLIER_EMAIL and E2E_SUPPLIER_PASSWORD (e.g. in .env.local)",
  );

  await loginWithAuth0(page, { email: email!, password: password! });

  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible({
    timeout: 30_000,
  });

  fs.mkdirSync(path.dirname(authFile), { recursive: true });
  await page.context().storageState({ path: authFile });
});
