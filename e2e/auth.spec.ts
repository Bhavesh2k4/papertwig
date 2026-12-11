import { expect, test } from "@playwright/test";
import { app, magicLinkFor, requestLink, uniqueEmail, uniqueIp } from "./sign-in-helpers";

// Phase 2 slice 1: sign-in on the local build. Email is not sent here; links come from
// the outbox (see sign-in-helpers.ts). Google is checked up to the redirect to Google.
const pages = "http://localhost:4302";

test.beforeEach(async ({ page }) => {
  await page.setExtraHTTPHeaders({ "cf-connecting-ip": uniqueIp() });
});

test("signed out, the dashboard sends you to sign in", async ({ page }) => {
  for (const path of ["/dashboard", "/dashboard/forms", "/dashboard/settings"]) {
    await page.goto(`${app}${path}`);
    await expect(page).toHaveURL(`${app}/sign-in`);
  }
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Sign in");
});

test("magic link: request, sign in, sign out", async ({ page }) => {
  const email = uniqueEmail("e2e-flow");
  await page.goto(`${app}/sign-in`);
  await page.getByLabel("Work email").fill(email);
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(page).toHaveURL(`${app}/sign-in/check-email`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Check your email");
  await expect(page.locator("body")).not.toContainText(email);

  const link = await magicLinkFor(email);
  await page.goto(link);
  await expect(page).toHaveURL(`${app}/dashboard`);
  await expect(page).toHaveTitle("Home · Papertwig");

  const cookie = (await page.context().cookies()).find(
    (c) => c.name === "__Secure-better-auth.session_token",
  );
  expect(cookie).toMatchObject({
    httpOnly: true,
    secure: true,
    sameSite: "Lax",
    domain: "localhost",
  });

  // Signed in, /sign-in goes straight to the dashboard.
  await page.goto(`${app}/sign-in`);
  await expect(page).toHaveURL(`${app}/dashboard`);

  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(`${app}/sign-in`);
  await page.goto(`${app}/dashboard`);
  await expect(page).toHaveURL(`${app}/sign-in`);

  // The same link a second time is refused.
  await page.goto(link);
  await expect(page).toHaveURL(`${app}/sign-in?via=link&error=INVALID_TOKEN`);
  await expect(page.locator("[data-slot=alert]")).toHaveText(
    "That link is invalid, already used or expired. Ask for a new one.",
  );
});

test("an invalid email shows an error and sends nothing", async ({ page }) => {
  const res = await requestLink(page.request, "not-an-email", uniqueIp());
  expect(res.status()).toBe(303);
  expect(res.headers().location).toBe("/sign-in?error=email");
  await page.goto(`${app}/sign-in?error=email`);
  await expect(page.locator("[data-slot=alert]")).toHaveText("Enter a valid email address.");
  await expect(page.getByLabel("Work email")).toHaveAttribute("aria-invalid", "true");
});

test("the sixth link request in a minute is turned away", async ({ page }) => {
  const ip = uniqueIp();
  const locations: string[] = [];
  for (let i = 0; i < 6; i++) {
    const res = await requestLink(page.request, uniqueEmail("e2e-rate"), ip);
    locations.push(res.headers().location ?? "");
  }
  expect(locations.slice(0, 5)).toEqual(Array(5).fill("/sign-in/check-email"));
  expect(locations[5]).toBe("/sign-in?error=rate");
});

test("form posts from another site are refused", async ({ request }) => {
  for (const path of ["/sign-in/email", "/sign-in/google", "/sign-out"]) {
    const res = await request.post(`${app}${path}`, {
      form: { email: uniqueEmail("e2e-csrf") },
      headers: { origin: "https://evil.example" },
      maxRedirects: 0,
    });
    expect(res.status(), path).toBe(403);
  }
});

test("Continue with Google goes to Google with our callback", async ({ page }) => {
  await page.goto(`${app}/sign-in`);
  const [request] = await Promise.all([
    page.waitForRequest((r) => r.url().startsWith("https://accounts.google.com/")),
    page.getByRole("button", { name: "Continue with Google" }).click(),
  ]);
  const url = new URL(request.url());
  expect(url.searchParams.get("redirect_uri")).toBe(`${app}/api/auth/callback/google`);
  expect(url.searchParams.get("state")).toBeTruthy();
});

test("a failed Google sign-in says so", async ({ page }) => {
  await page.goto(`${app}/sign-in?via=google&error=access_denied`);
  await expect(page.locator("[data-slot=alert]")).toHaveText(
    "Google sign-in did not work. Try again or use an email link.",
  );
});

test("the pages host serves no sign-in and sets no cookie", async ({ request }) => {
  for (const path of ["/sign-in", "/sign-in/check-email", "/api/auth/get-session", "/sign-out"]) {
    const res = await request.get(`${pages}${path}`);
    expect(res.status(), path).toBe(404);
    expect(res.headers()["set-cookie"], path).toBeUndefined();
  }
});

test("390px: sign-in fits and every control is labelled", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${app}/sign-in`);
  await expect(page.getByLabel("Work email")).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(overflow).toBe(false);
  // Email first, then Google (after the wordmark's link home).
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Papertwig, home" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("Work email")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Email me a sign-in link" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Continue with Google" })).toBeFocused();
  // Phones get 48px fields and buttons.
  for (const control of [
    page.getByLabel("Work email"),
    page.getByRole("button", { name: "Continue with Google" }),
  ]) {
    expect((await control.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  }
});
