import { describe, expect, it } from "vitest";
import { isBusinessEmail } from "./email-domains.ts";
import { type FormDefinition, FormDraft, ThankYouBody } from "./form.ts";
import {
  AVAILABILITY_MESSAGES,
  availability,
  formPictures,
  paidFeaturesUsed,
  prefillFromLink,
  savesAnswers,
  settingsOf,
  shareLinks,
  thankYouEmailOf,
  thankYouQuestion,
  withoutEmails,
  withPlan,
} from "./form-access.ts";
import { buildAnswerValidator } from "./form-answers.ts";
import { answerProblem } from "./form-check.ts";
import { deleteItem, deleteQuestion, renameItem, setWelcome, usesOf } from "./form-edit.ts";
import { setPicture } from "./form-picture.ts";
import { publishProblems } from "./form-publish.ts";
import { isSafeId, WELCOME_ID } from "./form-rules.ts";

const IMG = "0193a7b2-0000-7000-8000-000000000001";
const ICON = "0193a7b2-0000-7000-8000-000000000002";

const base: FormDefinition = {
  layout: "steps",
  questions: [{ id: "q1", type: "short_text", label: "Name", required: false }],
};
const now = new Date("2026-12-12T12:00:00Z");
const open = { now, responses: 0, answeredBefore: false, locked: false };

describe("availability", () => {
  it("is open by default", () => {
    expect(availability(base, open)).toBe("open");
    expect(settingsOf(base)).toMatchObject({ progressBar: true, autoAdvance: false, arrows: true });
  });

  it("closes when switched off, at the closing time, or when full", () => {
    expect(availability({ ...base, settings: { closed: true } }, open)).toBe("closed");
    const closeAt = { ...base, settings: { closeAt: "2026-12-12T12:00:00Z" } };
    expect(availability(closeAt, open)).toBe("closed");
    expect(availability(closeAt, { ...open, now: new Date("2026-12-12T11:59:59Z") })).toBe("open");
    const capped = { ...base, settings: { maxResponses: 3 } };
    expect(availability(capped, { ...open, responses: 2 })).toBe("open");
    expect(availability(capped, { ...open, responses: 3 })).toBe("full");
  });

  it("is locked, before anything else, when its project is beyond the plan", () => {
    expect(availability(base, { ...open, locked: true })).toBe("locked");
    expect(availability({ ...base, settings: { closed: true } }, { ...open, locked: true })).toBe(
      "locked",
    );
  });

  it("has stopped, before its own settings, at the account's most locked responses", () => {
    expect(availability(base, { ...open, stopped: true })).toBe("stopped");
    expect(availability({ ...base, settings: { closed: true } }, { ...open, stopped: true })).toBe(
      "stopped",
    );
    expect(AVAILABILITY_MESSAGES.stopped).toBe("This form stopped accepting responses.");
  });

  it("refuses a second answer only when one response per person is on", () => {
    expect(availability(base, { ...open, answeredBefore: true })).toBe("open");
    const once = { ...base, settings: { onePerPerson: true } };
    expect(availability(once, { ...open, answeredBefore: true })).toBe("answered");
  });
});

describe("prefillFromLink", () => {
  it("fills only questions that ask for it, from their own parameter", () => {
    const def: FormDefinition = {
      layout: "single",
      questions: [
        { id: "q1", type: "email", label: "Email", required: true, prefill: "email" },
        {
          id: "q2",
          type: "number",
          label: "Seats",
          required: false,
          integer: true,
          prefill: "seats",
        },
        { id: "q3", type: "phone", label: "Phone", required: false, prefill: "tel" },
        { id: "q4", type: "short_text", label: "Name", required: false },
      ],
    };
    const link = new URLSearchParams("email=a%40b.co&seats=x&tel=%2B44%2020%207946%200000&q4=no");
    expect(prefillFromLink(def, link)).toEqual({ q1: "a@b.co", q3: "+442079460000" });
    expect(prefillFromLink(def, new URLSearchParams("seats=3"))).toEqual({ q2: 3 });
  });
});

describe("business emails", () => {
  it("refuses free mail on both the browser and server checks", () => {
    expect(isBusinessEmail("a@Gmail.com")).toBe(false);
    expect(isBusinessEmail("a@acme.com")).toBe(true);
    const q = {
      id: "q1",
      type: "email",
      label: "Work email",
      required: true,
      businessOnly: true,
    } as const;
    expect(answerProblem(q, "me@gmail.com")).toBe("Use your work email address.");
    expect(answerProblem(q, "me@acme.com")).toBeNull();
    const server = buildAnswerValidator({ layout: "single", questions: [q] });
    expect(server.safeParse({ q1: "me@gmail.com" }).success).toBe(false);
    expect(server.safeParse({ q1: "me@acme.com" }).success).toBe(true);
  });
});

describe("ending and settings schema", () => {
  const ending = { id: "e1", title: "Thanks" };

  it("takes http(s) links only, and a button or a redirect but not both", () => {
    const ok = (e: object) =>
      FormDraft.safeParse({ ...base, endings: [{ ...ending, ...e }] }).success;
    expect(ok({ button: { label: "Visit", url: "https://acme.com" } })).toBe(true);
    expect(ok({ redirect: "https://acme.com/thanks" })).toBe(true);
    expect(ok({ redirect: "javascript:alert(1)" })).toBe(false);
    expect(ok({ button: { label: "x", url: "data:text/html,hi" } })).toBe(false);
    expect(
      ok({ button: { label: "Visit", url: "https://a.com" }, redirect: "https://b.com" }),
    ).toBe(false);
  });

  it("checks the settings' ranges", () => {
    const ok = (settings: object) => FormDraft.safeParse({ ...base, settings }).success;
    expect(ok({ maxResponses: 10, closeAt: "2027-01-01T00:00:00Z" })).toBe(true);
    expect(ok({ maxResponses: 0 })).toBe(false);
    expect(ok({ closeAt: "next week" })).toBe(false);
    expect(ok({ preview: { title: "a\nb" } })).toBe(false);
    expect(ok({ language: "fr" })).toBe(false);
  });

  it("takes an https privacy notice link only", () => {
    const ok = (privacyUrl: string) =>
      FormDraft.safeParse({ ...base, settings: { privacyUrl } }).success;
    expect(ok("https://acme.com/privacy")).toBe(true);
    expect(ok("http://acme.com/privacy")).toBe(false);
    expect(ok("javascript:alert(1)")).toBe(false);
    expect(ok("acme.com/privacy")).toBe(false);
    expect(ok(`https://acme.com/${"a".repeat(2_000)}`)).toBe(false);
    expect(settingsOf({ ...base, settings: { privacyUrl: "https://acme.com/p" } })).toMatchObject({
      privacyUrl: "https://acme.com/p",
    });
    expect(settingsOf(base).privacyUrl).toBeUndefined();
  });
});

describe("paid features", () => {
  const paid: FormDefinition = {
    ...base,
    endings: [{ id: "e1", title: "Thanks", redirect: "https://acme.com" }],
    settings: { preview: { title: "Hi", imageId: IMG, faviconId: ICON } },
  };

  it("are refused at publish on Free and allowed on Starter", () => {
    expect(paidFeaturesUsed(paid, "starter")).toEqual([]);
    const problems = publishProblems(paid, "form", "free");
    expect(problems.map((p) => p.message)).toEqual([
      "A button or redirect on an ending needs a paid plan.",
      "Share image needs a paid plan.",
      "Favicon needs a paid plan.",
    ]);
    expect(publishProblems(paid, "form", "starter")).toEqual([]);
  });

  it("a logo is refused on Free, unless the live form already shows it", () => {
    const logo: FormDefinition = { ...base, settings: { theme: { logoId: IMG } } };
    const refused = [{ path: ["settings", "theme", "logoId"], message: "Logo needs a paid plan." }];
    expect(publishProblems(logo, "form", "free")).toEqual(refused);
    expect(publishProblems(logo, "form", "free", "form", base)).toEqual(refused);
    expect(publishProblems(logo, "form", "free", "form", logo)).toEqual([]);
    expect(publishProblems(logo, "form", "starter")).toEqual([]);
    expect(withPlan(logo, "free").settings?.theme).toEqual({ logoId: IMG });
  });

  it("a button is refused on Free, unless that ending already has one live", () => {
    const button = (id: string, label = "Visit"): FormDefinition => ({
      ...base,
      endings: [{ id, title: "Thanks", button: { label, url: "https://acme.com" } }],
    });
    const refused = [
      {
        path: ["endings", 0, "button"],
        message: "A button or redirect on an ending needs a paid plan.",
      },
    ];
    expect(publishProblems(button("e1"), "form", "free")).toEqual(refused);
    expect(publishProblems(button("e1"), "form", "free", "form", base)).toEqual(refused);
    expect(publishProblems(button("e2"), "form", "free", "form", button("e1"))).toEqual(refused);
    expect(publishProblems(button("e1", "Go"), "form", "free", "form", button("e1"))).toEqual([]);
    expect(publishProblems(button("e1"), "form", "starter")).toEqual([]);
    expect(withPlan(button("e1"), "free")).toEqual(button("e1"));
  });

  it("are dropped from a live form when the plan no longer has them", () => {
    const shown = withPlan(paid, "free");
    expect(shown.endings?.[0]).toEqual({ id: "e1", title: "Thanks" });
    expect(shown.settings?.preview).toEqual({
      title: "Hi",
      imageId: undefined,
      faviconId: undefined,
    });
    expect(withPlan(paid, "pro")).toBe(paid);
  });
});

describe("verify email", () => {
  const def: FormDefinition = {
    layout: "steps",
    questions: [{ id: "mail", type: "email", label: "Email", required: true, verify: true }],
  };
  it("asks for a code on paid plans only, and stops publishing on Free", () => {
    expect(withPlan(def, "starter")).toBe(def);
    const [free] = withPlan(def, "free").questions;
    expect(free).toEqual({ id: "mail", type: "email", label: "Email", required: true });
    expect(paidFeaturesUsed(def, "starter")).toEqual([]);
    expect(paidFeaturesUsed(def, "free")).toMatchObject([{ path: ["questions", 0, "verify"] }]);
  });
});

describe("the loading screen", () => {
  const loadingImageId = "0190f5a0-0000-7000-8000-000000000001";
  const def: FormDefinition = { ...base, settings: { loadingScreen: true, loadingImageId } };

  it("is on every plan; a logo of the owner's own only on paid ones", () => {
    expect(settingsOf(withPlan(def, "starter")).loadingImageId).toBe(loadingImageId);
    const free = settingsOf(withPlan(def, "free"));
    expect(free.loadingScreen).toBe(true);
    expect(free.loadingImageId).toBeUndefined();
    expect(paidFeaturesUsed(def, "starter")).toEqual([]);
    expect(paidFeaturesUsed(def, "free")).toMatchObject([
      { feature: "ownLoader", path: ["settings", "loadingImageId"] },
    ]);
  });

  it("does not stop publishing for a logo it no longer shows", () => {
    expect(paidFeaturesUsed({ ...base, settings: { loadingImageId } }, "free")).toEqual([]);
  });

  it("has its logo checked as one of the form's own uploads", () => {
    expect(formPictures(def)).toContainEqual({
      imageId: loadingImageId,
      path: ["settings", "loadingImageId"],
    });
  });
});

describe("the badge (slice 4b)", () => {
  const hidden: FormDefinition = { ...base, settings: { badge: false } };

  it("shows unless switched off; only switching it off is saved", () => {
    expect(settingsOf(base).badge).toBe(true);
    expect(settingsOf(hidden).badge).toBe(false);
    expect(FormDraft.safeParse(hidden).success).toBe(true);
    expect(FormDraft.safeParse({ ...base, settings: { badge: true } }).success).toBe(false);
  });

  it("stays hidden on Starter and Pro, and shows again on Free without refusing publish", () => {
    expect(withPlan(hidden, "starter")).toBe(hidden);
    expect(settingsOf(withPlan(hidden, "pro")).badge).toBe(false);
    expect(settingsOf(withPlan(hidden, "free")).badge).toBe(true);
    // Cosmetic: a downgraded form still publishes; its page just shows the badge.
    expect(publishProblems(hidden, "form", "free")).toEqual([]);
  });
});

describe("response emails (slice 4b)", () => {
  const mail = (id: string) => ({ id, type: "email" as const, label: "Email", required: false });
  const withMail = (ids: string[], thankYou: object): FormDefinition => ({
    layout: "single",
    questions: [...base.questions, ...ids.map(mail)],
    settings: { notify: true, thankYou },
  });

  it("are off by default; only switching them on is saved", () => {
    expect(settingsOf(base)).toMatchObject({ notify: false, thankYou: {} });
    expect(FormDraft.safeParse(withMail(["m1"], { on: true, message: "Hi" })).success).toBe(true);
    expect(FormDraft.safeParse({ ...base, settings: { notify: false } }).success).toBe(false);
    expect(FormDraft.safeParse({ ...base, settings: { thankYou: { on: false } } }).success).toBe(
      false,
    );
  });

  it("send the thank-you to the only Email question, or the chosen one while it is still there", () => {
    expect(thankYouQuestion(withMail(["m1"], { on: true }))).toBe("m1");
    expect(thankYouQuestion(withMail(["m1"], {}))).toBeNull();
    expect(thankYouQuestion(withMail([], { on: true }))).toBeNull();
    expect(thankYouQuestion(withMail(["m1", "m2"], { on: true }))).toBeNull();
    expect(thankYouQuestion(withMail(["m1", "m2"], { on: true, questionId: "m2" }))).toBe("m2");
    expect(thankYouQuestion(withMail(["m1"], { on: true, questionId: "gone" }))).toBeNull();
    // Not an Email question: no address to send to.
    expect(thankYouQuestion(withMail(["m1"], { on: true, questionId: "q1" }))).toBeNull();
  });

  it("on Free the owner's email and the thank-you stop, and both are back on a paid plan", () => {
    const def = withMail(["m1"], { on: true, message: "Thanks!" });
    expect(withPlan(def, "starter")).toBe(def);
    const free = withPlan(def, "free");
    expect(settingsOf(free)).toMatchObject({ notify: false, thankYou: {} });
    expect(thankYouQuestion(free)).toBeNull();
    expect(publishProblems(def, "form", "free")).toEqual([]);
  });

  it("take lines of text with https links only, within the size cap", () => {
    const ok = [
      [
        { text: "Hi ", bold: true },
        { text: "us", link: "https://acme.test/" },
      ],
      [],
    ];
    expect(ThankYouBody.safeParse(ok).success).toBe(true);
    for (const bad of [
      [[{ text: "x", link: "http://acme.test/" }]],
      [[{ text: "x", link: "javascript:alert(1)" }]],
      [[{ text: "a\nb" }]],
      [[{ text: "" }]],
      [[{ text: "x", colour: "red" }]],
      [[{ text: "x".repeat(3000) }], [{ text: "x".repeat(2001) }]],
    ]) {
      expect(ThankYouBody.safeParse(bad).success, JSON.stringify(bad).slice(0, 40)).toBe(false);
    }
  });

  it("start from a template that uses only the form's name, with an older message kept", () => {
    const { subject, body } = thankYouEmailOf(base);
    expect(subject).toBe("Thanks for your response to {{form}}");
    expect(JSON.stringify(body)).not.toMatch(/\{\{(answers|q:)/);
    const older = thankYouEmailOf(withMail(["m1"], { on: true, message: "One.\n\nTwo." }));
    expect(older.body).toEqual([
      ...body.slice(0, 3),
      [],
      [{ text: "One." }],
      [],
      [{ text: "Two." }],
      ...body.slice(3),
    ]);
    const own = [[{ text: "Mine" }]];
    expect(thankYouEmailOf(withMail(["m1"], { subject: "S", body: own, message: "x" }))).toEqual({
      subject: "S",
      body: own,
    });
  });

  it("lose a deleted question's answer and keep the spaces around it", () => {
    const def = withMail(["m1"], {
      on: true,
      subject: "{{q:q1}}",
      body: [[{ text: "Hi " }, { text: "{{q:q1}}", bold: true }, { text: ", " }, { text: "bye" }]],
    });
    const after = deleteQuestion(def, "q1").settings?.thankYou;
    expect(after?.subject).toBeUndefined();
    expect(after?.body).toEqual([[{ text: "Hi " }, { text: ", " }, { text: "bye" }]]);
  });

  it("never reach the public page", () => {
    const def = withMail(["m1"], { on: true, replyTo: "user_1", subject: "Secret" });
    const { settings } = withoutEmails({ ...def, settings: { ...def.settings, closed: true } });
    expect(settings).toEqual({ closed: true });
  });
});

describe("formPictures", () => {
  it("lists every page's picture", () => {
    const def: FormDefinition = {
      layout: "steps",
      questions: [
        { id: "q1", type: "email", label: "Email", required: true },
        {
          id: "q2",
          type: "rating",
          label: "Stars",
          required: false,
          scale: 5,
          picture: { imageId: IMG, layout: "split", side: "right" },
        },
      ],
      endings: [{ id: "e1", title: "Thanks", picture: { imageId: ICON, layout: "wallpaper" } }],
    };
    expect(formPictures(def)).toEqual([
      { imageId: IMG, path: ["questions", 1, "picture", "imageId"] },
      { imageId: ICON, path: ["endings", 0, "picture", "imageId"] },
    ]);
  });

  it("lists option pictures, old ending covers, the share image and the favicon", () => {
    const def: FormDefinition = {
      layout: "single",
      questions: [
        {
          id: "q1",
          type: "picture_choice",
          label: "Pick",
          required: false,
          multiple: false,
          options: [{ id: "o1", label: "A" }],
        },
      ],
      endings: [{ id: "e1", title: "Thanks", imageId: IMG }],
      settings: { preview: { faviconId: ICON } },
    };
    expect(formPictures(def)).toEqual([
      { imageId: "", path: ["questions", 0, "options", 0, "imageId"] },
      { imageId: IMG, path: ["endings", 0, "imageId"] },
      { imageId: ICON, path: ["settings", "preview", "faviconId"] },
    ]);
  });
});

it("share links carry the encoded address and title", () => {
  const [x] = shareLinks("https://a.papertwig.link/f?x=1", "Join & win");
  expect(x?.href).toBe(
    "https://x.com/intent/post?url=https%3A%2F%2Fa.papertwig.link%2Ff%3Fx%3D1&text=Join%20%26%20win",
  );
});

describe("unfinished answers", () => {
  it("are kept on paid plans, unless switched off", () => {
    const off: FormDefinition = { ...base, settings: { saveAnswers: false } };
    expect(savesAnswers(base, "free")).toBe(false);
    expect(savesAnswers(base, "starter")).toBe(true);
    expect(savesAnswers(off, "pro")).toBe(false);
    expect(FormDraft.safeParse(off).success).toBe(true);
  });
});

describe("the welcome page", () => {
  const welcome = { title: "Hi {{h:name}}", picture: { imageId: IMG, layout: "cover" as const } };
  const def: FormDefinition = { ...base, welcome, hiddenFields: [{ id: "name" }] };

  it("may use what the link carries, never an answer", () => {
    expect(publishProblems(def, "form", "free")).toEqual([]);
    const asks = { ...def, welcome: { title: `Hi {{q:${base.questions[0]?.id}}}` } };
    expect(publishProblems(asks, "form", "free").map((p) => p.path)).toEqual([
      ["welcome", "title"],
    ]);
  });

  it("follows a hidden field that is renamed or deleted", () => {
    expect(usesOf(def, { kind: "hidden", id: "name" })).toEqual(["welcome page"]);
    expect(renameItem(def, { kind: "hidden", id: "name" }, "who").welcome?.title).toBe(
      "Hi {{h:who}}",
    );
    expect(deleteItem(def, { kind: "hidden", id: "name" }).welcome?.title).not.toContain("{{");
  });

  it("has a picture of its own, and goes when it is taken off", () => {
    expect(formPictures(def)).toEqual([{ imageId: IMG, path: ["welcome", "picture", "imageId"] }]);
    expect(setPicture(def, WELCOME_ID, "welcome", undefined).welcome).toEqual({
      title: welcome.title,
    });
    expect(setWelcome(def, undefined)).toEqual({ ...base, hiddenFields: [{ id: "name" }] });
    expect(isSafeId(WELCOME_ID)).toBe(false);
  });
});
