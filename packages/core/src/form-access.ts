// Who can answer a form and what they see (builder refresh, DECISIONS 2026-12-12). No Zod
// import: the public page, the renderer and the builder use it in the browser too. The
// submit route repeats every check (apps/pages/lib/submit.ts); the page's checks only save
// the visitor from filling in a form that will be refused.

import type { FormDefinition } from "./form.ts";
import { compactPhone, FORM_LIMITS, PREFILL_TYPES, type PrefillType } from "./form-rules.ts";
import { hasFeature, PLANS, type PlanKey } from "./plans.ts";

export type FormSettings = NonNullable<FormDefinition["settings"]>;

/** The settings with their defaults filled in. */
export function settingsOf(def: FormDefinition) {
  const s = def.settings ?? {};
  return {
    progressBar: s.progressBar ?? true,
    autoAdvance: s.autoAdvance ?? false,
    arrows: s.arrows ?? true,
    closed: s.closed ?? false,
    closeAt: s.closeAt,
    maxResponses: s.maxResponses,
    onePerPerson: s.onePerPerson ?? false,
    privacyUrl: s.privacyUrl,
    embedSites: s.embedSites ?? [],
    preview: s.preview ?? {},
    theme: s.theme ?? {},
    badge: s.badge ?? true,
    anonymous: s.anonymous ?? false,
    loadingScreen: s.loadingScreen ?? false,
    notify: s.notify ?? false,
    thankYou: s.thankYou ?? {},
  };
}

/**
 * The Email question the thank-you email goes to (slice 4b), or null: switched off, a
 * chosen question since deleted, or no choice with other than exactly one Email question.
 */
export function thankYouQuestion(def: FormDefinition): string | null {
  const t = def.settings?.thankYou;
  if (!t?.on) return null;
  const emails = def.questions.filter((q) => q.type === "email");
  if (t.questionId) return emails.some((q) => q.id === t.questionId) ? t.questionId : null;
  return emails.length === 1 ? (emails[0]?.id ?? null) : null;
}

/** Text with one look in the thank-you email; a line is a list of them. */
export type EmailRun = { text: string; bold?: true; italic?: true; link?: string };

/**
 * What fills in when it is sent: {{form}} the form's name, {{answers}} all answers, {{q:id}}
 * one. Splitting text by it keeps the tokens.
 */
export const EMAIL_TOKEN = /(\{\{(?:form|answers|q:[a-z0-9][a-z0-9_-]{0,31})\}\})/;

const THANK_YOU_SUBJECT = "Thanks for your response to {{form}}";
const THANK_YOU_BODY: EmailRun[][] = [
  [{ text: "Hi," }],
  [],
  [{ text: "Thanks for your response to " }, { text: "{{form}}", bold: true }, { text: "." }],
];
const THANK_YOU_CLOSE: EmailRun[][] = [
  [],
  [{ text: "If you have a question, just reply to this email." }],
];

/** The thank-you email's subject and body, from the template until the owner changes them. */
export function thankYouEmailOf(def: FormDefinition): { subject: string; body: EmailRun[][] } {
  const t = def.settings?.thankYou;
  // A message written before the editor keeps its place in the template.
  const message = t?.message?.trim();
  const own = message ? [[], ...message.split("\n").map((s) => (s ? [{ text: s }] : []))] : [];
  return {
    subject: t?.subject ?? THANK_YOU_SUBJECT,
    body: t?.body ?? [...THANK_YOU_BODY, ...own, ...THANK_YOU_CLOSE],
  };
}

export type Availability = "open" | "locked" | "stopped" | "closed" | "full" | "answered";

export const AVAILABILITY_MESSAGES: Readonly<Record<Exclude<Availability, "open">, string>> = {
  locked: "This form isn’t taking responses right now.",
  stopped: "This form stopped accepting responses.",
  closed: "This form is no longer taking responses.",
  full: "This form has all the responses it needs.",
  answered: "You have already answered this form. Thank you.",
};

/**
 * Whether a visitor may answer now. `responses` counts the form's stored responses, spam
 * left out; `answeredBefore` is the one-response cookie (null when it was not read).
 * `locked`: its project is beyond the workspace's plan after a downgrade (core isLocked).
 * `stopped`: the account has as many extra responses as its plan takes (db extra-responses.ts).
 */
export function availability(
  def: FormDefinition,
  input: {
    now: Date;
    responses: number;
    answeredBefore: boolean;
    locked: boolean;
    stopped?: boolean;
  },
): Availability {
  if (input.locked) return "locked";
  if (input.stopped) return "stopped";
  const s = settingsOf(def);
  if (s.closed) return "closed";
  if (s.closeAt !== undefined && input.now.getTime() >= Date.parse(s.closeAt)) return "closed";
  if (s.maxResponses !== undefined && input.responses >= s.maxResponses) return "full";
  if (s.onePerPerson && input.answeredBefore) return "answered";
  return "open";
}

/** Name of the cookie that says this browser has answered the form. */
export const answeredCookie = (formId: string) => `pt_answered_${formId.replaceAll("-", "")}`;

/** Name of the cookie that holds a form's password unlock. */
export const unlockCookie = (formId: string) => `pt_unlock_${formId.replaceAll("-", "")}`;

/** One cookie's value from a Cookie header, or undefined. */
export function readCookie(header: string | null | undefined, name: string): string | undefined {
  for (const part of (header ?? "").split(";")) {
    const at = part.indexOf("=");
    if (at > 0 && part.slice(0, at).trim() === name) return part.slice(at + 1).trim();
  }
  return undefined;
}

/** A year-long, host-only cookie the page's scripts cannot read. */
export function cookieHeader(name: string, value: string, secure: boolean): string {
  return `${name}=${value}; Path=/; Max-Age=31536000; SameSite=Lax; HttpOnly${secure ? "; Secure" : ""}`;
}

const isPrefillType = (t: string): t is PrefillType =>
  (PREFILL_TYPES as readonly string[]).includes(t);

/**
 * Starting answers from the form's link, for questions with "Prefill from link". The
 * values are only a start: the visitor can change them and every check still runs.
 */
export function prefillFromLink(
  def: FormDefinition,
  params: URLSearchParams,
): Record<string, unknown> {
  const out: [string, unknown][] = [];
  for (const q of def.questions) {
    if (!isPrefillType(q.type) || !("prefill" in q) || !q.prefill) continue;
    const raw = (params.get(q.prefill) ?? "").replace(/\p{Cc}/gu, "").trim();
    if (raw === "") continue;
    if (q.type === "number") {
      const n = Number(raw);
      if (Number.isFinite(n)) out.push([q.id, n]);
    } else if (q.type === "phone") {
      out.push([q.id, compactPhone(raw)]);
    } else {
      out.push([q.id, raw.slice(0, FORM_LIMITS.longAnswerChars)]);
    }
  }
  return Object.fromEntries(out);
}

/**
 * The definition as this plan may show it: a paid feature the workspace no longer has
 * (a downgrade after publishing) is dropped, never shown for free. A hidden badge shows
 * again on a plan whose badge is not removable.
 */
export function withPlan(def: FormDefinition, plan: PlanKey): FormDefinition {
  const redirect = hasFeature(plan, "redirect");
  const image = hasFeature(plan, "previewImage");
  const favicon = hasFeature(plan, "favicon");
  const badge = PLANS[plan].badgeRemovable;
  const notify = hasFeature(plan, "responseAlert");
  const thankYou = hasFeature(plan, "thankYouEmail");
  if (redirect && image && favicon && badge && notify && thankYou) return def;
  const endings = def.endings?.map(({ redirect: r, ...e }) =>
    redirect && r ? { ...e, redirect: r } : e,
  );
  const settings = def.settings && {
    ...def.settings,
    badge: badge ? def.settings.badge : undefined,
    // These emails stop on a plan without them; what was set is kept for an upgrade.
    notify: notify ? def.settings.notify : undefined,
    thankYou: thankYou ? def.settings.thankYou : undefined,
    preview: def.settings.preview && {
      ...def.settings.preview,
      imageId: image ? def.settings.preview.imageId : undefined,
      faviconId: favicon ? def.settings.preview.faviconId : undefined,
    },
  };
  return { ...def, ...(endings ? { endings } : {}), ...(settings ? { settings } : {}) };
}

/** For the public page, whose source anyone can read: who gets which email is not on it. */
export function withoutEmails(def: FormDefinition): FormDefinition {
  if (!def.settings) return def;
  const { notify: _n, thankYou: _t, ...settings } = def.settings;
  return { ...def, settings };
}

/**
 * Paid features a definition uses that the plan does not have, with where they are, for
 * the publish check.
 */
export function paidFeaturesUsed(
  def: FormDefinition,
  plan: PlanKey,
): { feature: "redirect" | "previewImage" | "favicon"; path: (string | number)[] }[] {
  const out: { feature: "redirect" | "previewImage" | "favicon"; path: (string | number)[] }[] = [];
  def.endings?.forEach((e, i) => {
    if (e.redirect && !hasFeature(plan, "redirect"))
      out.push({ feature: "redirect", path: ["endings", i, "redirect"] });
  });
  const p = def.settings?.preview;
  if (p?.imageId && !hasFeature(plan, "previewImage"))
    out.push({ feature: "previewImage", path: ["settings", "preview", "imageId"] });
  if (p?.faviconId && !hasFeature(plan, "favicon"))
    out.push({ feature: "favicon", path: ["settings", "preview", "faviconId"] });
  return out;
}

/**
 * Every picture the form shows, with its path: picture-choice options, ending covers, the
 * share image, the favicon and the logo. Publish checks each is one of the form's own uploads.
 * Options without a picture yet come back with an empty id.
 */
export function formPictures(
  def: FormDefinition,
): { imageId: string; path: (string | number)[] }[] {
  const out = def.questions.flatMap((q, i) =>
    q.type === "picture_choice"
      ? q.options.map((o, j) => ({
          imageId: o.imageId ?? "",
          path: ["questions", i, "options", j, "imageId"],
        }))
      : [],
  );
  def.endings?.forEach((e, i) => {
    if (e.imageId) out.push({ imageId: e.imageId, path: ["endings", i, "imageId"] });
  });
  const p = def.settings?.preview;
  if (p?.imageId) out.push({ imageId: p.imageId, path: ["settings", "preview", "imageId"] });
  if (p?.faviconId) out.push({ imageId: p.faviconId, path: ["settings", "preview", "faviconId"] });
  const logo = def.settings?.theme?.logoId;
  if (logo) out.push({ imageId: logo, path: ["settings", "theme", "logoId"] });
  return out;
}

/** Share links for an ending's share buttons: plain links, no scripts from the networks. */
export function shareLinks(url: string, title: string) {
  const u = encodeURIComponent(url);
  const t = encodeURIComponent(title);
  return [
    { network: "X", href: `https://x.com/intent/post?url=${u}&text=${t}` },
    { network: "LinkedIn", href: `https://www.linkedin.com/sharing/share-offsite/?url=${u}` },
    { network: "Facebook", href: `https://www.facebook.com/sharer/sharer.php?u=${u}` },
  ];
}
