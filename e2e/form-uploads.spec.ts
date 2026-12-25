import { expect, test } from "@playwright/test";
import { addQuestion, humanChecked, newForm, PDF, publish, saved, signIn } from "./form-helpers";
import { app } from "./sign-in-helpers";

// Phase 3 slice 6: visitors' files and signatures, owners' picture-choice images. Files are
// stored in local R2 (Miniflare, one state folder for app and pages) and served only from
// the project's pages host: `http://<project>.localhost:4302` in the local build.

// A real 1x1 PNG, so browsers can draw it.
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);
const SVG = Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>");

test("a visitor uploads a file; the owner opens it by a short-lived link", async ({
  page,
  context,
}) => {
  await signIn(page);
  const { host } = await newForm(page, "Apply");
  await addQuestion(page, "File upload", "Your CV");
  await publish(page);

  const visitor = await context.newPage();
  await visitor.goto(`${host}/apply`);
  // Until React runs, the form ignores input (FormRenderer's data-ready).
  await expect(visitor.locator("form[data-ready]")).toBeVisible();
  const input = visitor.getByLabel("Your CV");

  // An SVG named .pdf is refused by its bytes, and nothing is attached.
  await input.setInputFiles({ name: "cv.pdf", mimeType: "application/pdf", buffer: SVG });
  await expect(visitor.getByText("cv.pdf: This type of file is not accepted here.")).toBeVisible();
  await expect(visitor.getByRole("button", { name: "Remove cv.pdf" })).toHaveCount(0);

  const uploaded = visitor.waitForResponse((r) => r.url().startsWith(`${host}/uploads?`));
  await input.setInputFiles({ name: "my cv.pdf", mimeType: "application/pdf", buffer: PDF });
  const res = await uploaded;
  expect(res.status()).toBe(201);
  const { id } = (await res.json()) as { id: string };
  await expect(visitor.getByRole("button", { name: "Remove my cv.pdf" })).toBeVisible();

  // Without a signed link the file does not open, on its own host or any other.
  expect((await visitor.request.get(`${host}/files/${id}`)).status()).toBe(403);
  const otherHost = `http://e2e-${crypto.randomUUID().slice(0, 8)}.localhost:4302`;
  expect((await visitor.request.get(`${otherHost}/files/${id}`)).status()).toBe(404);
  // The app never serves files: its link only sends the owner to the pages host.
  const link = await page.request.get(`${app}/dashboard/files/${id}`, { maxRedirects: 0 });
  expect(link.status()).toBe(303);
  expect(link.headers()["cache-control"]).toBe("no-store");
  const location = link.headers().location ?? "";
  expect(location).toMatch(new RegExp(`^${host}/files/${id}\\?expires=\\d+&sig=[\\w-]{43}$`));

  // The owner's link opens it as a download that a browser will not run.
  const file = await visitor.request.get(location);
  expect(file.status()).toBe(200);
  expect(await file.body()).toEqual(PDF);
  expect(file.headers()).toMatchObject({
    "content-type": "application/pdf",
    "content-disposition": `attachment; filename="my cv.pdf"; filename*=UTF-8''my%20cv.pdf`,
    "x-content-type-options": "nosniff",
    "cache-control": "private, no-store",
  });
  expect(file.headers()["content-security-policy"]).toBe(
    "default-src 'none'; frame-ancestors 'none'; sandbox",
  );
  expect(file.headers()["referrer-policy"]).toBe("no-referrer");
  // A changed signature or another file's id does not open.
  const tampered = location.replace(/sig=(.)/, (_m, c: string) => `sig=${c === "A" ? "B" : "A"}`);
  expect((await visitor.request.get(tampered)).status()).toBe(403);

  // Signed out, the app's link only asks for sign-in.
  const stranger = await context.browser()?.newContext();
  const out = await stranger?.request.get(`${app}/dashboard/files/${id}`, { maxRedirects: 0 });
  expect(out?.headers().location ?? "").toContain("/sign-in");
  await stranger?.close();
});

test("uploads come only from the form's own page, to its file questions", async ({
  page,
  request,
}) => {
  await signIn(page);
  const { host } = await newForm(page, "Docs");
  await addQuestion(page, "File upload", "Document");
  await addQuestion(page, "Email", "Email");
  await publish(page);

  const post = (query: string, origin: string | null, body: Buffer = PDF) =>
    request.post(`${host}/uploads?${query}`, {
      data: body,
      headers: {
        "content-type": "application/octet-stream",
        ...(origin ? { origin } : {}),
      },
    });
  const q = "q1"; // the first question added (core form-edit addQuestion)

  expect((await post(`form=docs&question=${q}`, host)).status()).toBe(201);
  // Another site, or no Origin at all.
  expect((await post(`form=docs&question=${q}`, "http://evil.localhost:4302")).status()).toBe(403);
  expect((await post(`form=docs&question=${q}`, null)).status()).toBe(403);
  // A question that takes no files, a form that does not exist, a file type it does not take.
  expect((await post("form=docs&question=q2", host)).status()).toBe(400);
  expect((await post(`form=nope&question=${q}`, host)).status()).toBe(404);
  expect((await post(`form=docs&question=${q}`, host, SVG)).status()).toBe(415);
});

test("a typed signature is saved as a PNG", async ({ page, context }) => {
  await signIn(page);
  const { host } = await newForm(page, "Consent");
  await addQuestion(page, "Signature", "Sign here");
  await publish(page);

  const visitor = await context.newPage();
  await visitor.goto(`${host}/consent`);
  // Typed before React runs, the name is lost and Sign stays disabled.
  await expect(visitor.locator("form[data-ready]")).toBeVisible();
  await visitor.getByLabel("Or type your name to sign").fill("Ada L");
  await visitor.getByRole("button", { name: "Sign", exact: true }).click();
  await expect(visitor.getByText("Signed", { exact: true })).toBeVisible();
  // It is saved by itself on going on.
  await humanChecked(visitor);
  const uploaded = visitor.waitForResponse((r) => r.url().startsWith(`${host}/uploads?`));
  await visitor.getByRole("button", { name: "Submit" }).click();
  expect((await uploaded).status()).toBe(201);
  await expect(visitor.getByRole("heading", { name: "Thank you" })).toBeVisible();
});

test("the owner adds pictures in the builder and the live page shows them", async ({
  page,
  context,
}) => {
  await signIn(page);
  const { host } = await newForm(page, "Pick one");
  await addQuestion(page, "Picture choice", "Which logo?");

  // Without pictures the form cannot be published; the problems say why.
  const problems = page.getByRole("list", { name: "Problems" });
  await expect(problems).toContainText("Add a picture to option 1.");
  await expect(problems).toContainText("Add a picture to option 2.");
  await expect(page.getByRole("button", { name: /^Publish/ })).toBeDisabled();

  // An SVG is refused; PNGs are stored and shown from the pages host.
  for (const [n, buffer, name] of [
    [1, SVG, "logo.png"],
    [1, PNG, "a.png"],
    [2, PNG, "b.png"],
  ] as const) {
    const chooser = page.waitForEvent("filechooser");
    await page.getByRole("button", { name: new RegExp(`picture for option ${n}$`) }).click();
    await (await chooser).setFiles({ name, mimeType: "image/png", buffer });
    if (buffer === SVG) {
      await expect(page.getByText("This type of file is not accepted here.")).toBeVisible();
    } else {
      await expect(
        page.getByRole("button", { name: `Change picture for option ${n}` }),
      ).toBeVisible();
    }
  }
  await saved(page);
  await expect(problems).toHaveCount(0);
  const preview = page.getByRole("region", { name: "Preview" }).locator("img").first();
  await expect(preview).toHaveAttribute("src", new RegExp(`^${host}/files/[0-9a-f-]{36}$`));
  await publish(page);

  const visitor = await context.newPage();
  await visitor.goto(`${host}/pick-one`);
  const images = visitor.locator("main img");
  await expect(images).toHaveCount(2);
  const src = (await images.first().getAttribute("src")) ?? "";
  expect(src).toMatch(/^\/files\/[0-9a-f-]{36}$/);
  // Decoded by the browser: a real picture, served from the form's own host.
  await expect
    .poll(() => images.first().evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBe(1);
  const pic = await visitor.request.get(`${host}${src}`);
  expect(pic.status()).toBe(200);
  expect(pic.headers()).toMatchObject({
    "content-type": "image/png",
    "x-content-type-options": "nosniff",
  });
  expect(pic.headers()["content-disposition"]).toMatch(/^inline;/);
});

test("the builder's picture slots fit a phone screen", async ({ page }) => {
  await signIn(page);
  await newForm(page, "Phone");
  await addQuestion(page, "Picture choice", "Pick");
  // On a phone the question's settings open with Edit.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Edit question 1" }).click();
  await expect(page.getByRole("button", { name: "Upload picture for option 1" })).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

test("picture cards in the builder's preview are sized by the preview, not the screen", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await signIn(page);
  await newForm(page, "Wide");
  await addQuestion(page, "Picture choice", "Pick");
  // Each card keeps at least 10rem, so a label like "Option 1" stays on one line.
  const cards = page.getByRole("region", { name: "Preview" }).locator("label");
  await expect(cards).toHaveCount(2);
  for (const card of await cards.all()) {
    const box = await card.boundingBox();
    expect(box?.width ?? 0).toBeGreaterThanOrEqual(160);
  }
});
