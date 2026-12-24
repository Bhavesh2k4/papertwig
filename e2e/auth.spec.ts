import { expect, type Page, test } from "@playwright/test";
import { openWith } from "./form-helpers";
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
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  // The same card turns into "Check your inbox" (Phase 5b); the address shows there but
  // never goes into the URL.
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Check your inbox");
  await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
  await expect(page.locator("strong", { hasText: email })).toBeVisible();
  await expect(page).toHaveURL(`${app}/sign-in?sent=1`);
  await expect(page.getByRole("button", { name: /^Resend in 0:\d\d$/ })).toBeDisabled();

  const link = await magicLinkFor(email);
  await page.goto(link);
  await expect(page).toHaveURL(`${app}/dashboard/projects`);
  await expect(page).toHaveTitle("Projects · Papertwig");

  const cookie = (await page.context().cookies()).find(
    (c) => c.name === "__Secure-better-auth.session_token",
  );
  expect(cookie).toMatchObject({
    httpOnly: true,
    secure: true,
    sameSite: "Lax",
    domain: "localhost",
  });

  // Signed in, /sign-in goes straight to the dashboard (Projects, in a new workspace).
  await page.goto(`${app}/sign-in`);
  await expect(page).toHaveURL(`${app}/dashboard/projects`);

  const logOut = page.getByRole("menuitem", { name: "Log out" });
  await openWith(page.getByTestId("sidebar-account"), logOut);
  await logOut.click();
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
  await expect(page.locator("#email-hint > [data-on]")).toHaveText("Enter a valid email address.");
  await expect(page.getByLabel("Email", { exact: true })).toHaveAttribute("aria-invalid", "true");
  await expect(page.locator("[data-slot=alert]")).toHaveCount(0);
});

test("the sixth link request in a minute is turned away", async ({ page }) => {
  const ip = uniqueIp();
  const locations: string[] = [];
  for (let i = 0; i < 6; i++) {
    const res = await requestLink(page.request, uniqueEmail("e2e-rate"), ip);
    locations.push(res.headers().location ?? "");
  }
  expect(locations.slice(0, 5)).toEqual(Array(5).fill("/sign-in?sent=1"));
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
  for (const path of ["/sign-in", "/sign-in/email", "/api/auth/get-session", "/sign-out"]) {
    const res = await request.get(`${pages}${path}`);
    expect(res.status(), path).toBe(404);
    expect(res.headers()["set-cookie"], path).toBeUndefined();
  }
});

test("390px: sign-in fits and every control is labelled", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${app}/sign-in`);
  await expect(page.getByLabel("Email", { exact: true })).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(overflow).toBe(false);
  // Email first, then Google (after the wordmark's link home).
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Papertwig, home" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("Email", { exact: true })).toBeFocused();
  await page.keyboard.press("Tab");
  const send = page.getByRole("button", { name: "Email me a sign-in link" });
  await expect(send).toBeFocused();
  await expect(send).toHaveCSS("outline-style", "solid");
  await page.keyboard.press("Tab");
  const google = page.getByRole("button", { name: "Continue with Google" });
  await expect(google).toBeFocused();
  await expect(google).toHaveCSS("outline-style", "solid");
  // Tall enough to tap.
  for (const control of [
    page.getByLabel("Email", { exact: true }),
    page.getByRole("button", { name: "Continue with Google" }),
  ]) {
    expect((await control.boundingBox())?.height).toBeGreaterThanOrEqual(44);
  }
});

test("the script asks for JSON and gets the outcome, not a redirect", async ({ request }) => {
  const ask = (email: string) =>
    request.post(`${app}/sign-in/email`, {
      form: { email },
      headers: { origin: app, accept: "application/json", "cf-connecting-ip": uniqueIp() },
      maxRedirects: 0,
    });
  const ok = await ask(uniqueEmail("e2e-json"));
  expect(ok.status()).toBe(200);
  expect(await ok.json()).toEqual({ ok: true });
  const bad = await ask("not-an-email");
  expect(bad.status()).toBe(400);
  expect(await bad.json()).toEqual({ ok: false, error: "email" });
});

test("the field explains what is wrong, offers a fix and never moves the page", async ({
  page,
}) => {
  await page.goto(`${app}/sign-in`);
  const field = page.getByLabel("Email", { exact: true });
  const hint = page.locator("#email-hint > [data-on]");
  const send = page.getByRole("button", { name: "Email me a sign-in link" });
  await expect(page.locator("form[data-ready]")).toHaveCount(1);
  await expect(hint).toHaveCount(0);
  // The entrance has finished before measuring.
  await page.waitForFunction(() =>
    document.getAnimations().every((a) => a.playState !== "running"),
  );
  const before = await send.boundingBox();

  await send.click();
  await expect(hint).toHaveText("Enter your email to continue.");
  await expect(field).toBeFocused();
  await expect(field).toHaveAttribute("aria-invalid", "true");
  await field.fill("maya");
  await field.press("Enter");
  await expect(hint).toHaveText("Add an “@”, like papertwig@gmail.com.");
  await field.fill("maya@acme");
  await expect(hint).toHaveText("That address looks incomplete. Check for typos.");
  await field.fill("maya@acme.co");
  await expect(hint).toHaveCount(0);
  await expect(field).not.toHaveAttribute("aria-invalid");
  expect(await send.boundingBox()).toEqual(before);

  // A common domain typo gets a one-tap fix on leaving the field.
  await field.fill("maya@gmial.com");
  await field.press("Tab");
  await expect(hint).toHaveText("Did you mean maya@gmail.com?");
  await page.getByRole("button", { name: "maya@gmail.com" }).click();
  await expect(field).toHaveValue("maya@gmail.com");
  await expect(field).toBeFocused();
  await expect(hint).toHaveCount(0);
});

// The sends below are answered here, so they need no outbox and count no server limit.
async function answerSends(page: Page): Promise<() => number> {
  let sends = 0;
  await page.route("**/sign-in/email", (route) => {
    sends += 1;
    return route.fulfill({ json: { ok: true } });
  });
  return () => sends;
}

test("a likely typo is asked about once before a link is sent", async ({ page }) => {
  const sends = await answerSends(page);
  await page.goto(`${app}/sign-in`);
  await expect(page.locator("form[data-ready]")).toHaveCount(1);
  const field = page.getByLabel("Email", { exact: true });
  await field.fill("maya@gmial.com");
  await field.press("Enter");
  await expect(page.locator("#email-hint > [data-on]")).toHaveText("Did you mean maya@gmail.com?");
  expect(sends()).toBe(0);
  // Sending it again means it: the address goes as typed.
  await field.press("Enter");
  await expect(page.getByRole("heading", { name: "Check your inbox" })).toBeVisible();
  await expect(page.locator("strong", { hasText: "maya@gmial.com" })).toBeVisible();
  expect(sends()).toBe(1);
});

test("the third link brings a longer wait and our address; a failed link fills the field", async ({
  page,
}) => {
  await page.clock.install();
  const sends = await answerSends(page);
  await page.goto(`${app}/sign-in`);
  await expect(page.locator("form[data-ready]")).toHaveCount(1);
  await page.getByLabel("Email", { exact: true }).fill("maya@acme.test");
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect.poll(sends).toBe(1);
  await page.clock.runFor(2_000);
  await expect(page.getByRole("heading", { name: "Check your inbox" })).toBeVisible();
  // Nothing says a second link was sent before one was.
  await expect(page.getByRole("status")).toBeEmpty();
  await expect(page.getByText("Still nothing? Email")).toHaveCount(0);

  for (const count of [2, 3]) {
    await page.clock.runFor(31_000);
    await page.getByRole("button", { name: "Resend link" }).click();
    await expect.poll(sends).toBe(count);
    await expect(page.getByRole("status")).toHaveText("A fresh link is on its way.");
  }
  await expect(page.getByRole("button", { name: /^Try again in 1\d min$/ })).toBeDisabled();
  await expect(page.getByText("Still nothing? Email support@papertwig.com")).toBeVisible();

  // The form keeps to the same wait.
  await page.getByRole("link", { name: "Use a different email" }).click();
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(page.locator("#email-hint > [data-on]")).toHaveText(/^Try again in 1\d min\.$/);
  expect(sends()).toBe(3);

  // An expired link opens in a new tab, with the address already there.
  const tab = await page.context().newPage();
  await tab.goto(`${app}/sign-in?via=link&error=INVALID_TOKEN`);
  await expect(tab.getByLabel("Email", { exact: true })).toHaveValue("maya@acme.test");
});

test("Use a different email goes back to the form with the address", async ({ page }) => {
  const email = uniqueEmail("e2e-again");
  await page.goto(`${app}/sign-in`);
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(page.getByRole("heading", { name: "Check your inbox" })).toBeVisible();
  await page.getByRole("link", { name: "Use a different email" }).click();
  await expect(page).toHaveURL(`${app}/sign-in`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Sign in");
  await expect(page.getByLabel("Email", { exact: true })).toHaveValue(email);
  await expect(page.getByLabel("Email", { exact: true })).toBeFocused();
});

test("390px: the address in Check your inbox moves to a new line whole, never split", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const email = `wrap-${crypto.randomUUID().slice(0, 8)}@example.test`;
  await page.goto(`${app}/sign-in`);
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(page.getByRole("heading", { name: "Check your inbox" })).toBeVisible();
  const address = page.locator("strong", { hasText: email });
  // One line tall: the whole address, hyphen and all, sits on one line.
  const lines = () =>
    address.evaluate(
      (el) =>
        el.getBoundingClientRect().height / Number.parseFloat(getComputedStyle(el).lineHeight),
    );
  await expect.poll(lines).toBeLessThan(1.5);
  await page.waitForFunction(() =>
    document.getAnimations().every((a) => a.playState !== "running"),
  );
  await page.screenshot({ path: "test-results/sign-in-sent-390.png" });
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("the form still sends a link and shows the sent card", async ({ page }) => {
    await page.goto(`${app}/sign-in`);
    await page.getByLabel("Email", { exact: true }).fill(uniqueEmail("e2e-nojs"));
    await page.getByRole("button", { name: "Email me a sign-in link" }).click();
    await expect(page).toHaveURL(`${app}/sign-in?sent=1`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Check your inbox");
    await expect(page.getByText("We sent a sign-in link to your inbox.")).toBeVisible();
    await expect(page.getByRole("link", { name: "Use a different email" })).toHaveAttribute(
      "href",
      "/sign-in",
    );
  });
});

// The whole card fits the window: no scrolling either way, form and error states.
for (const [width, height] of [
  // 1440x900 and 390x844 add nothing: 1280x720 and 390x667 are smaller in the same layout.
  [1280, 720],
  [966, 644],
  [390, 667],
] as const) {
  test(`${width}x${height}: sign-in fits without scrolling`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto(`${app}/sign-in`, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Email me a sign-in link" }).click();
    await expect(page.locator("#email-hint > [data-on]")).toHaveText(
      "Enter your email to continue.",
    );
    const size = await page.evaluate(() => ({
      w: document.documentElement.scrollWidth,
      h: document.documentElement.scrollHeight,
    }));
    expect(size.w).toBeLessThanOrEqual(width);
    expect(size.h).toBeLessThanOrEqual(height);
    await page.screenshot({ path: `test-results/sign-in-${width}x${height}.png` });
  });
}
