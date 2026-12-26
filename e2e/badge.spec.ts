import { randomBytes } from "node:crypto";
import { expect, type Page, test } from "@playwright/test";
import {
  addQuestion,
  formIdOf,
  humanChecked,
  newForm,
  openTab,
  PHONE,
  publish,
  query,
  signIn,
  subscribe,
  visit,
} from "./form-helpers";
import { app, magicLinkFor, uniqueEmail, uniqueIp } from "./sign-in-helpers";

// Phase 5 slice 2: the "Made with papertwig" badge on public forms, its tagged nofollow
// link, and the signup it can lead to. The local build's APP_URL is the app's :4301.

const BADGE_HREF = `${app}/?utm_source=badge&utm_medium=form`;
const badge = (page: Page) => page.getByRole("link", { name: /^Made with papertwig/ });

/** An ending's badge is a slip of paper with more words on it, all one link. */
async function expectBadge(page: Page, on: "form" | "ending" = "form"): Promise<void> {
  const link = badge(page);
  await expect(link).toBeVisible();
  await expect(link).toHaveAttribute("href", BADGE_HREF);
  await expect(link).toHaveAttribute("target", "_blank");
  await expect(link).toHaveAttribute("rel", "nofollow noopener noreferrer");
  await expect(link).toHaveAccessibleName(
    on === "form"
      ? "Made with papertwig (opens in a new tab)"
      : /^Made with papertwig\. .*Start free \(opens in a new tab\)$/,
  );
}

test("a published form shows the badge in every state, and it leads to sign-in", async ({
  page,
  context,
}) => {
  test.slow();
  await signIn(page);
  const { host, formUrl } = await newForm(page, "Contact");
  await addQuestion(page, "Short text", "Your name");
  await publish(page);
  // The builder's preview shows it as text, not a link.
  await expect(page.getByText("Made with papertwig").first()).toBeVisible();
  await expect(badge(page)).toHaveCount(0);

  // The hosted form, at both widths; reached by keyboard, with a visible focus ring.
  const visitor = await visit(context, `${host}/contact`, PHONE);
  await expectBadge(visitor);
  await badge(visitor).focus();
  await expect(badge(visitor)).toBeFocused();
  await visitor.screenshot({ path: "test-results/badge-390.png", fullPage: true });
  await visitor.setViewportSize({ width: 1440, height: 900 });
  await visitor.screenshot({ path: "test-results/badge-1440.png", fullPage: true });

  // It opens our landing page in a new tab, and the tag carries on to sign-in.
  const [landing] = await Promise.all([context.waitForEvent("page"), badge(visitor).click()]);
  await landing.waitForLoadState();
  expect(landing.url()).toBe(BADGE_HREF);
  await expect(landing.getByRole("link", { name: "Sign in" })).toHaveAttribute(
    "href",
    "/sign-in?from=badge",
  );
  await landing.close();

  // The ending keeps it.
  await visitor.getByLabel("Your name").fill("Ada");
  await humanChecked(visitor);
  await visitor.getByRole("button", { name: "Submit" }).click();
  await expect(visitor.getByRole("heading", { name: "Thank you" })).toBeVisible();
  await expectBadge(visitor, "ending");

  // The embedded form, and a form behind a password (the centred column's layout).
  await visitor.goto(`${host}/embed/contact`);
  await expectBadge(visitor);
  const salt = randomBytes(16).toString("base64url");
  await query("update form set password_hash = $1 where id = $2", [
    `pbkdf2$100000$${salt}$${randomBytes(32).toString("base64url")}`,
    formIdOf(formUrl),
  ]);
  await visitor.goto(`${host}/contact`);
  await expect(visitor.getByLabel("Password")).toBeVisible();
  await expectBadge(visitor);
  await visitor.setViewportSize(PHONE);
  await visitor.screenshot({ path: "test-results/badge-password-390.png", fullPage: true });
});

// Phase 6 slice 4b: Starter and Pro may hide the badge, per form, from the next publish; on
// Free the switch stays on, and a form that hid it shows it again after a downgrade.
test("paid plans hide the badge per form; after a downgrade it shows again", async ({
  page,
  context,
}) => {
  test.slow();
  await signIn(page);
  const { host } = await newForm(page, "Contact");
  await addQuestion(page, "Short text", "Your name");
  await openTab(page, "Settings");
  const toggle = page.getByRole("switch", { name: /Made with papertwig/ });
  await expect(toggle).toBeChecked();
  await expect(toggle).toBeDisabled();
  await expect(page.getByText("Always shown on the Free plan.")).toBeVisible();

  const userId = await subscribe(page, "starter");
  await page.reload();
  await openTab(page, "Settings");
  await expect(toggle).toBeEnabled();
  await toggle.click();
  await expect(toggle).not.toBeChecked();
  await publish(page);

  const visitor = await visit(context, `${host}/contact`, PHONE);
  await expect(visitor.getByLabel("Your name")).toBeVisible();
  await expect(visitor.getByText("Made with papertwig")).toHaveCount(0);
  await visitor.getByLabel("Your name").fill("Ada");
  await humanChecked(visitor);
  await visitor.getByRole("button", { name: "Submit" }).click();
  await expect(visitor.getByRole("heading", { name: "Thank you" })).toBeVisible();
  await expect(visitor.getByText("Made with papertwig")).toHaveCount(0);

  // Back on Free: the same published form shows it again; nothing was republished.
  await query("delete from subscription where user_id = $1", [userId]);
  await visitor.goto(`${host}/contact`);
  await expect(visitor.getByLabel("Your name")).toBeVisible();
  await expectBadge(visitor);
});

/** Asks for a sign-in link through the sign-in page, as a person would. */
async function emailLink(page: Page, signInUrl: string, email: string): Promise<string> {
  await page.goto(signInUrl);
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(page.getByRole("heading", { name: "Check your inbox" })).toBeVisible();
  return magicLinkFor(email);
}

const sourceOf = async (email: string) =>
  (
    await query<{ signup_source: string | null }>(
      'select signup_source from "user" where email = $1',
      [email],
    )
  )[0]?.signup_source;

test("a new account from the badge records it; an existing one does not", async ({ browser }) => {
  const fresh = async () => {
    const context = await browser.newContext({
      extraHTTPHeaders: { "cf-connecting-ip": uniqueIp() },
    });
    return context.newPage();
  };

  // New: landing page from the badge, Sign in, the emailed link, the dashboard.
  const ada = uniqueEmail("e2e-badge");
  const page = await fresh();
  await page.goto(BADGE_HREF);
  await page.getByRole("link", { name: "Sign in" }).click();
  await expect(page).toHaveURL(`${app}/sign-in?from=badge`);
  const link = await emailLink(page, page.url(), ada);
  await expect(page).toHaveURL(`${app}/sign-in?sent=1&from=badge`);
  await expect(page.getByRole("link", { name: "Use a different email" })).toHaveAttribute(
    "href",
    "/sign-in?from=badge",
  );
  await page.goto(link);
  await expect(page).toHaveURL(`${app}/dashboard/projects`);
  expect(await sourceOf(ada)).toBe("badge");
  await page.context().close();

  // Existing: an account made without the badge signs in through it later: no source.
  const bo = uniqueEmail("e2e-badge");
  const first = await fresh();
  await first.goto(await emailLink(first, `${app}/sign-in`, bo));
  await expect(first).toHaveURL(`${app}/dashboard/projects`);
  await first.context().close();
  const later = await fresh();
  await later.goto(await emailLink(later, `${app}/sign-in?from=badge`, bo));
  await expect(later).toHaveURL(`${app}/dashboard/projects`);
  expect(await sourceOf(bo)).toBeNull();

  // Signed in, a made-up source is ignored; signed out, the welcome route asks to sign in.
  await later.goto(`${app}/sign-in/welcome?from=google`);
  await expect(later).toHaveURL(`${app}/dashboard/projects`);
  expect(await sourceOf(bo)).toBeNull();
  await later.context().close();
  const out = await fresh();
  const res = await out.request.get(`${app}/sign-in/welcome?from=badge`, { maxRedirects: 0 });
  expect(res.headers().location).toMatch(/\/sign-in$/);
  await out.context().close();
});
