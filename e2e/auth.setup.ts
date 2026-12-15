import { expect, test as setup } from "@playwright/test";
import { magicLinkFor, requestLink, STATE_FILE, uniqueEmail, uniqueIp } from "./sign-in-helpers";

// Signs in one user for the dashboard tests and saves the session cookie.
setup("sign in", async ({ page }) => {
  const email = uniqueEmail("e2e-shell");
  const res = await requestLink(page.request, email, uniqueIp());
  expect(res.status()).toBe(303);
  await page.goto(await magicLinkFor(email));
  await expect(page).toHaveURL(/\/dashboard\/projects$/); // a new workspace: create a project
  await page.context().storageState({ path: STATE_FILE });
});
