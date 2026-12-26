// A form's definition: what the builder saves as a draft and what publish freezes into a
// version. Logic lives on the questions (showIf, rules) plus the form's hidden fields,
// variables and endings; form-logic-schema.ts checks it. Publish adds its own checks
// (at least one question, file sizes within the workspace's plan) in slice 5.

import { z } from "zod";
import { EMBED_SITE_PROBLEM, embedSiteSource } from "./embed-sites.ts";
import { checkLogic } from "./form-logic-schema.ts";
import { THEME_NAME_CHARS } from "./form-look.ts";
import { FormItemId, Help, hasControl, line, PagePicture, Question } from "./form-questions.ts";
import {
  identifies,
  jsonBytes,
  FORM_LIMITS as L,
  LAYOUTS,
  type QuestionType,
} from "./form-rules.ts";
import {
  COLOUR_PROBLEM,
  CORNERS,
  FORM_FONT_KEYS,
  HEX_COLOUR,
  LOGO_PLACES,
  MOTIONS,
  TEXT_SIZES,
} from "./form-theme.ts";

const Section = z.strictObject({ id: FormItemId, title: line(L.labelChars), description: Help });
/** Filled from the form's link (?id=value) and stored with the response. */
const HiddenField = z.strictObject({ id: FormItemId });
/** A number the rules calculate, such as a quiz score. */
const Variable = z.strictObject({
  id: FormItemId,
  initial: z
    .number()
    .refine(
      (n) => Number.isFinite(n) && Math.abs(n) <= Number.MAX_SAFE_INTEGER,
      "Number too large.",
    ),
});
/** An http(s) address for an ending's button or redirect: never javascript: or data:. */
const WebAddress = z
  .httpUrl("Enter a full address, starting with https://.")
  .max(L.urlChars, `Use ${L.urlChars} characters or fewer.`);
/** The owner's own privacy notice: https only, since it sits under the form's answers. */
export const PrivacyAddress = WebAddress.refine(
  (u) => u.startsWith("https://"),
  "Enter an address starting with https://.",
);

/** Text in the thank-you email with one look. {{form}}, {{answers}} and {{q:id}} fill in. */
const EmailRun = z.strictObject({
  text: z
    .string()
    .min(1)
    .max(L.thankYouBodyChars)
    .refine((s) => !hasControl(s, false), "Remove line breaks and control characters."),
  bold: z.literal(true).optional(),
  italic: z.literal(true).optional(),
  link: PrivacyAddress.optional(),
});
/** The thank-you email's text as its editor saves it: lines, each a list of runs. */
export const ThankYouBody = z
  .array(z.array(EmailRun).max(L.thankYouLines))
  .max(L.thankYouLines, `Use ${L.thankYouLines} lines or fewer.`)
  .refine(
    (b) => b.flat().reduce((n, r) => n + r.text.length, 0) <= L.thankYouBodyChars,
    `Use ${L.thankYouBodyChars} characters or fewer.`,
  );

/**
 * A closing screen. A jump picks one; otherwise the first one shows. After it: a button to
 * a link, or a redirect (paid plans, plans.ts), not both.
 */
const Ending = z
  .strictObject({
    id: FormItemId,
    title: line(L.labelChars),
    body: Help,
    picture: PagePicture.optional(),
    /** The cover endings had before `picture` (until 2026-12-25); read, never written. */
    imageId: z.uuid().optional(),
    button: z.strictObject({ label: line(L.buttonChars), url: WebAddress }).optional(),
    redirect: WebAddress.optional(),
    confetti: z.boolean().optional(),
    /** Links to share the form (form-access.ts shareLinks). */
    share: z.boolean().optional(),
  })
  .refine((e) => !(e.button && e.redirect), {
    message: "Show a button or redirect, not both.",
    path: ["redirect"],
  });

/** The page before the first question, on every layout: a title, a few words and a start button. */
const Welcome = z.strictObject({
  title: line(L.labelChars),
  body: Help,
  /** "Start" when unset. */
  button: line(L.buttonChars).optional(),
  picture: PagePicture.optional(),
});

/** A colour as the builder saves it: "#rrggbb", lower case, nothing else (it goes into CSS). */
const Colour = z.string().regex(HEX_COLOUR, COLOUR_PROBLEM);

/** Colours, fonts and shapes: what a theme is (form-look.ts LOOK_KEYS). */
const look = {
  background: Colour.optional(),
  gradient: Colour.optional(),
  button: Colour.optional(),
  buttonText: Colour.optional(),
  question: Colour.optional(),
  answer: Colour.optional(),
  font: z.enum(FORM_FONT_KEYS).optional(),
  headingFont: z.enum(FORM_FONT_KEYS).optional(),
  size: z.enum(TEXT_SIZES).optional(),
  corners: z.enum(CORNERS).optional(),
  buttonStyle: z.literal("outline").optional(),
  buttonWide: z.literal(true).optional(),
  answers: z.literal("box").optional(),
  align: z.literal("centre").optional(),
};

/** A theme saved to use on the workspace's other forms (db form-theme.ts). */
export const SaveThemeInput = z.strictObject({
  name: line(THEME_NAME_CHARS),
  look: z.strictObject(look),
});

/**
 * How the form behaves for visitors (builder refresh, DECISIONS 2026-12-12). Every field is
 * optional; form-settings.ts gives the defaults. Saved with the draft and live from the
 * next publish, like the questions.
 */
const Settings = z.strictObject({
  progressBar: z.boolean().optional(),
  /** One question at a time: move on when a one-pick answer is given. */
  autoAdvance: z.boolean().optional(),
  /** One question at a time: up and down arrows in the corner. */
  arrows: z.boolean().optional(),
  /** Accept responses switched off. */
  closed: z.boolean().optional(),
  /** Stop taking responses at this moment (UTC). */
  closeAt: z.iso.datetime({ offset: true }).optional(),
  maxResponses: z.int().min(1).max(L.maxResponses).optional(),
  /** Refuse a second response from the same browser (a cookie, so it can be bypassed). */
  onePerPerson: z.boolean().optional(),
  /** A "Privacy notice" link at the foot of the public form (Phase 4 slice 7). */
  privacyUrl: PrivacyAddress.optional(),
  /** Sites that may embed the form; none means any site (Phase 5 slice 1, embed-sites.ts). */
  embedSites: z
    .array(
      z
        .string()
        .max(L.urlChars)
        .refine((s) => embedSiteSource(s) !== null, EMBED_SITE_PROBLEM),
    )
    .max(L.embedSites, `List ${L.embedSites} sites or fewer.`)
    .optional(),
  /** What a shared link shows. The picture and the icon are paid (plans.ts). */
  preview: z
    .strictObject({
      title: line(L.previewTitleChars).optional(),
      description: z
        .string()
        .trim()
        .max(L.previewDescriptionChars, `Use ${L.previewDescriptionChars} characters or fewer.`)
        .refine((s) => !hasControl(s, false), "Remove line breaks and control characters.")
        .optional(),
      imageId: z.uuid().optional(),
      faviconId: z.uuid().optional(),
    })
    .optional(),
  /**
   * "Made with papertwig" switched off (Phase 6 slice 4b). Only plans whose badge is
   * removable hide it; on others the page shows it anyway (form-access.ts withPlan).
   */
  badge: z.literal(false).optional(),
  /** No question may ask who someone is (form-rules.ts identifies); checked at publish. */
  anonymous: z.literal(true).optional(),
  /** A torn sheet over the form while it loads (apps/pages form-loading.tsx). */
  loadingScreen: z.literal(true).optional(),
  /** The owner's own logo on it, instead of papertwig's; a paid feature (owner, 2026-12-26). */
  loadingImageId: z.uuid().optional(),
  /** Keeping unfinished answers in the visitor's browser, switched off (form-access.ts savesAnswers). */
  saveAnswers: z.literal(false).optional(),
  /** "Email me on every response" (slice 4b), a paid feature (plans.ts). */
  notify: z.literal(true).optional(),
  /**
   * The thank-you email to the person who answered (slice 4b), a paid feature. `questionId`
   * picks the Email question it goes to; unset, the form's only one (form-access.ts).
   * `replyTo` is a person in the workspace (user id); unset or gone, its owner. The sender,
   * subject and body start from a template (form-access.ts thankYouEmailOf). Switching it off
   * keeps the rest.
   */
  thankYou: z
    .strictObject({
      on: z.literal(true).optional(),
      questionId: FormItemId.optional(),
      sender: line(L.thankYouSenderChars).optional(),
      replyTo: z.string().min(1).max(64).optional(),
      subject: line(L.thankYouSubjectChars).optional(),
      body: ThankYouBody.optional(),
      /** The plain message forms had before the editor (until 2026-12-25); read, never written. */
      message: z.string().max(500).optional(),
    })
    .optional(),
  /** The form's look (form-theme.ts FormTheme); free on every plan, the logo aside. */
  theme: z
    .strictObject({
      ...look,
      picture: PagePicture.omit({ layout: true, side: true }).optional(),
      logoId: z.uuid().optional(),
      logoPlace: z.enum(LOGO_PLACES).optional(),
      logoSize: z.enum(TEXT_SIZES).optional(),
      motion: z.enum(MOTIONS).optional(),
      sound: z.literal(true).optional(),
    })
    .optional(),
});

const capped = <T extends z.ZodType>(item: T, max: number, what: string) =>
  z.array(item).max(max, `Use ${max} ${what} or fewer.`).optional();

const FormShape = z.strictObject({
  layout: z.enum(LAYOUTS),
  welcome: Welcome.optional(),
  questions: z.array(Question).max(L.questions, `Use ${L.questions} questions or fewer.`),
  sections: capped(Section, L.sections, "pages"),
  hiddenFields: capped(HiddenField, L.hiddenFields, "hidden fields"),
  variables: capped(Variable, L.variables, "variables"),
  endings: capped(Ending, L.endings, "endings"),
  settings: Settings.optional(),
});

/**
 * What the builder may save: the right shape, unique ids, within the size cap. Its logic
 * may be broken while the owner edits (owner, slice 4: allow and flag); formProblems lists
 * what is wrong, and publish needs a FormDefinition.
 */
export const FormDraft = FormShape.superRefine((def, ctx) => {
  shapeChecks(def, ctx);
});

export const FormDefinition = FormShape.superRefine((def, ctx) => {
  if (!shapeChecks(def, ctx)) return;
  checkLogic(def, ctx);
  pictureChecks(def, ctx);
  anonymousChecks(def, ctx);
});

export const pictureMissing = (option: number) => `Add a picture to option ${option}.`;

/** Every picture-choice option has its picture before the form can be published. */
function pictureChecks(def: z.infer<typeof FormShape>, ctx: z.RefinementCtx) {
  def.questions.forEach((q, i) => {
    if (q.type !== "picture_choice") return;
    q.options.forEach((o, j) => {
      if (!o.imageId) {
        ctx.addIssue({
          code: "custom",
          message: pictureMissing(j + 1),
          path: ["questions", i, "options", j, "imageId"],
        });
      }
    });
  });
}

export const ANONYMOUS_PROBLEM =
  "This form is anonymous, so it cannot ask this. Remove the question, or turn off Anonymous in Settings.";

/** An anonymous form asks nobody who they are. */
function anonymousChecks(def: z.infer<typeof FormShape>, ctx: z.RefinementCtx) {
  if (!def.settings?.anonymous) return;
  def.questions.forEach((q, i) => {
    if (identifies(q.type)) {
      ctx.addIssue({ code: "custom", message: ANONYMOUS_PROBLEM, path: ["questions", i, "type"] });
    }
  });
}
export type FormDefinition = z.infer<typeof FormDefinition>;

/** Returns false when the form is too large, so the logic is not walked. */
function shapeChecks(def: z.infer<typeof FormShape>, ctx: z.RefinementCtx): boolean {
  // Questions, hidden fields and variables share one set of names, so a reference or
  // {{recall}} can never mean two things. Sections and endings have their own.
  unique(
    [
      ...def.questions.map((q, i) => ({ id: q.id, path: ["questions", i, "id"] })),
      ...(def.hiddenFields ?? []).map((h, i) => ({ id: h.id, path: ["hiddenFields", i, "id"] })),
      ...(def.variables ?? []).map((v, i) => ({ id: v.id, path: ["variables", i, "id"] })),
    ],
    ctx,
  );
  unique(
    (def.sections ?? []).map((s, i) => ({ id: s.id, path: ["sections", i, "id"] })),
    ctx,
  );
  unique(
    (def.endings ?? []).map((e, i) => ({ id: e.id, path: ["endings", i, "id"] })),
    ctx,
  );
  if (jsonBytes(def) > L.definitionBytes) {
    ctx.addIssue({ code: "custom", message: "This form is too large to save." });
    return false;
  }
  return true;
}

export type FormProblem = { path: (string | number)[]; message: string };

/** What stops a saved draft from being published: today, its logic. Empty when none. */
export function formProblems(draft: FormDefinition): FormProblem[] {
  const result = FormDefinition.safeParse(draft);
  if (result.success) return [];
  return result.error.issues.map((i) => ({
    path: i.path.filter((p): p is string | number => typeof p !== "symbol"),
    message: i.message,
  }));
}

function unique(items: { id: string; path: (string | number)[] }[], ctx: z.RefinementCtx) {
  const seen = new Set<string>();
  for (const { id, path } of items) {
    if (seen.has(id)) ctx.addIssue({ code: "custom", message: "Ids must be unique.", path });
    seen.add(id);
  }
}

// Compile-time check that the schemas and QUESTION_TYPES list the same types.
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
const typesMatch: Same<Question["type"], QuestionType> = true;
void typesMatch;
