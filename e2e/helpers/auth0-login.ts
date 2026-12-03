import type { Page } from "@playwright/test";

/**
 * Drive Auth0 Universal Login in the browser.
 * No app auth bypass — same path a real supplier uses.
 *
 * Auth0 UI varies by tenant (classic vs new UL, identifier-first).
 * Keep selectors tolerant; fail with a clear timeout if the form changes.
 */
export async function loginWithAuth0(
  page: Page,
  {
    email,
    password,
    returnTo = "/supplier",
  }: {
    email: string;
    password: string;
    returnTo?: string;
  },
) {
  await page.goto(`/auth/login?returnTo=${encodeURIComponent(returnTo)}`);

  // Auth0 hosts the form on *.auth0.com (or custom domain).
  await page.waitForURL(/\/u\/login|\/usernamepassword\/login|auth0\.com|okta\.com/i, {
    timeout: 60_000,
  });

  const username = page.locator('input[name="username"], input#username').first();
  await username.waitFor({ state: "visible", timeout: 30_000 });
  await username.fill(email);

  const passwordInput = page.locator('input[name="password"], input#password').first();
  if (!(await passwordInput.isVisible().catch(() => false))) {
    await page.getByRole("button", { name: /continue|next|log\s*in|submit/i }).click();
    await passwordInput.waitFor({ state: "visible", timeout: 30_000 });
  }

  await passwordInput.fill(password);
  await page.getByRole("button", { name: /continue|log\s*in|submit|sign\s*in/i }).click();

  // First-time apps may show an Auth0 consent / authorize screen.
  const accept = page.getByRole("button", { name: /accept|allow|authorize/i });
  if (await accept.isVisible({ timeout: 3_000 }).catch(() => false)) {
    await accept.click();
  }

  await page.waitForURL(
    (url) => {
      const path = url.pathname.replace(/\/+$/, "") || "/";
      return path === returnTo.replace(/\/+$/, "") || path.startsWith(`${returnTo.replace(/\/+$/, "")}/`);
    },
    { timeout: 90_000 },
  );
}
