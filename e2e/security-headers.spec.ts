import { type APIResponse, expect, test } from "@playwright/test";
import { app, STATE_FILE } from "./sign-in-helpers";

// Security review, 2026-12-07: every app response forbids framing and carries the same
// small set of headers, pages, route handlers, Better Auth and redirects alike.

const EXPECTED = {
  "content-security-policy": "frame-ancestors 'none'; base-uri 'self'; object-src 'none'",
  "x-frame-options": "DENY",
  "referrer-policy": "strict-origin-when-cross-origin",
  "x-content-type-options": "nosniff",
};

function expectSecurityHeaders(res: APIResponse, what: string): void {
  const headers = res.headers();
  for (const [name, value] of Object.entries(EXPECTED)) {
    expect(headers[name], `${name} on ${what}`).toBe(value);
  }
}

test("signed-out pages, routes and redirects carry the security headers", async ({ request }) => {
  for (const path of [
    "/",
    "/sign-in",
    "/sign-in?sent=1",
    "/does-not-exist",
    "/api/health",
    "/api/auth/ok",
  ]) {
    expectSecurityHeaders(await request.get(`${app}${path}`), path);
  }
  const foreign = await request.post(`${app}/sign-in/email`, {
    form: { email: "x@example.test" },
    headers: { origin: "https://evil.example" },
  });
  expect(foreign.status()).toBe(403);
  expectSecurityHeaders(foreign, "a refused form post");
  const redirect = await request.post(`${app}/sign-in/email`, {
    form: { email: "not-an-email" },
    headers: { origin: app },
    maxRedirects: 0,
  });
  expect(redirect.status()).toBe(303);
  expectSecurityHeaders(redirect, "a form post's redirect");
});

test("the browser refuses to show an app page in a frame", async ({ page }) => {
  // setContent waits for the load event, which waits for the frame to finish or fail.
  await page.setContent(`<iframe src="${app}/sign-in" title="framed"></iframe>`);
  const heading = page
    .frameLocator("iframe")
    .getByRole("heading", { name: "Sign in", exact: true });
  expect(await heading.count()).toBe(0);
  // Proof the page itself works outside a frame.
  await page.goto(`${app}/sign-in`);
  await expect(page.getByRole("heading", { name: "Sign in", exact: true })).toBeVisible();
});

test.describe("signed in", () => {
  test.use({ storageState: STATE_FILE });

  test("the dashboard and the export carry the security headers", async ({ request }) => {
    const dashboard = await request.get(`${app}/dashboard/projects`, { maxRedirects: 0 });
    expect(dashboard.status()).toBe(200);
    expectSecurityHeaders(dashboard, "/dashboard/projects");
    // /dashboard itself is a route handler that redirects to a project; it carries them too.
    const home = await request.get(`${app}/dashboard`, { maxRedirects: 0 });
    expect(home.status()).toBe(307);
    expectSecurityHeaders(home, "/dashboard");
    const exported = await request.get(`${app}/dashboard/settings/export`, { maxRedirects: 0 });
    expect(exported.status()).toBe(200);
    expectSecurityHeaders(exported, "the export");
  });
});
