import { z } from "zod";
import { THEME_PRESETS } from "./form-look.ts";
import type { FormTheme } from "./form-theme.ts";
import {
  AVATAR_TYPES,
  type AvatarType,
  TESTIMONIAL_NAME_MAX,
  TESTIMONIAL_ROLE_MAX,
  TESTIMONIAL_TEXT_MAX,
} from "./testimonial.ts";

// The page where customers leave a testimonial, as its owner sets it (Phase 10): its words,
// which of the optional questions it asks, and its look. Stars, words, a name and the consent
// box are always there. Only what differs from the defaults is stored, so a renamed project's
// intro follows its name. Words are plain text; the logo is a paid feature ("logo") and is
// stored apart (project.collect_logo), by its own route.

export const COLLECT_ASKS = ["role", "photo", "video"] as const;
export type CollectAsk = (typeof COLLECT_ASKS)[number];

/** Characters. */
export const COLLECT_WORDS = { title: 80, intro: 300, thanksTitle: 80, thanks: 300 } as const;
type Word = keyof typeof COLLECT_WORDS;

const THEME_KEYS = THEME_PRESETS.map((p) => p.key);

/** The page with every setting filled in. `theme`: a preset's key, or null for the default. */
export type CollectPage = Record<Word, string> & {
  asks: Record<CollectAsk, boolean>;
  theme: string | null;
};

/** What the database holds: only what the owner changed. */
export type StoredCollectPage = Partial<Record<Word, string>> & {
  /** The optional questions switched off. */
  off?: CollectAsk[];
  theme?: string;
};

/** The logo's file under the project's prefix in R2, and its type as found from its bytes. */
export type CollectLogo = { id: string; type: AvatarType };

const word = (key: Word) =>
  z.string().trim().max(COLLECT_WORDS[key], `Keep it to ${COLLECT_WORDS[key]} characters.`);

/** What the dashboard sends to save. */
export const SaveCollectPage = z.object({
  projectId: z.uuid(),
  page: z.object({
    title: word("title"),
    intro: word("intro"),
    thanksTitle: word("thanksTitle"),
    thanks: word("thanks"),
    asks: z.object({ role: z.boolean(), photo: z.boolean(), video: z.boolean() }),
    theme: z.enum(THEME_KEYS).nullable(),
  }),
});

const defaults = (project: string): Record<Word, string> => ({
  title: "Leave a testimonial",
  intro: `Tell others what you think of ${project}.`,
  thanksTitle: "Thank you!",
  thanks: "We'll read it before it is shown anywhere.",
});

/** The stored settings with the defaults behind them. */
export function collectPageOf(stored: StoredCollectPage | null, project: string): CollectPage {
  const off = stored?.off ?? [];
  const base = defaults(project);
  return {
    title: stored?.title ?? base.title,
    intro: stored?.intro ?? base.intro,
    thanksTitle: stored?.thanksTitle ?? base.thanksTitle,
    thanks: stored?.thanks ?? base.thanks,
    asks: {
      role: !off.includes("role"),
      photo: !off.includes("photo"),
      video: !off.includes("video"),
    },
    theme: stored?.theme ?? null,
  };
}

/** Only what differs from the defaults, or null for none. An empty title is the default's. */
export function storedCollectPage(page: CollectPage, project: string): StoredCollectPage | null {
  const base = defaults(project);
  const stored: StoredCollectPage = {};
  for (const key of ["title", "intro", "thanksTitle", "thanks"] as const) {
    const needed = key === "title" || key === "thanksTitle";
    if (page[key] !== base[key] && !(needed && page[key] === "")) stored[key] = page[key];
  }
  const off = COLLECT_ASKS.filter((ask) => !page.asks[ask]);
  if (off.length > 0) stored.off = off;
  if (page.theme !== null) stored.theme = page.theme;
  return Object.keys(stored).length > 0 ? stored : null;
}

/** The look of the page's theme; the default look for none, or for one no longer offered. */
export function collectLook(theme: string | null): FormTheme {
  return THEME_PRESETS.find((p) => p.key === theme)?.look ?? {};
}

/** What a visitor agrees to: it names only what the page asks for. */
export function collectConsent(project: string, asks: CollectPage["asks"]): string {
  const given = ["name", ...COLLECT_ASKS.filter((ask) => asks[ask])];
  const last = given.pop();
  const list = given.length > 0 ? `${given.join(", ")} and ${last}` : last;
  return `I agree to ${project} publishing my testimonial with my ${list}.`;
}

/** What the page's fields take: characters, and the photo's types. */
export const COLLECT_FIELD_LIMITS = {
  text: TESTIMONIAL_TEXT_MAX,
  name: TESTIMONIAL_NAME_MAX,
  role: TESTIMONIAL_ROLE_MAX,
  photo: AVATAR_TYPES.join(","),
};

export const COLLECT_ERRORS = {
  invalid: "That could not be saved. Reload the page.",
  notFound: "That project no longer exists. Reload the page.",
  logoType: "Your logo must be a PNG, JPEG or WebP image.",
  logoSize: "Your logo can be up to 1 MB.",
  logoPlan: "Your own logo is on the paid plans.",
} as const;

/** The logo route's answer: the new logo's id, or why not. */
export type CollectLogoResponse = { ok: true; id: string } | { ok: false; message: string };
