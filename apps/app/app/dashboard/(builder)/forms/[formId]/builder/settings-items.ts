import type { FormDefinition } from "@papertwig/core";
import { settingsOf } from "@papertwig/core/form-access";
import { setSettings } from "@papertwig/core/form-edit";
import { identifies } from "@papertwig/core/form-rules";
import { PLANS, type PlanKey } from "@papertwig/core/plans";
import type { Edit } from "./builder";

/** A part of the form that a setting on Settings › General changes. */
export type Part =
  | "layout"
  | "bar"
  | "advance"
  | "arrows"
  | "loading"
  | "anonymous"
  | "badge"
  | "privacy";

export type Item = {
  label: string;
  note?: string;
  on: boolean;
  disabled: boolean;
  tag?: string;
  /** What a paid plan would let them do, when this one does not. */
  upgrade?: string;
  set: (on: boolean) => void;
};
export type Items = Record<Exclude<Part, "layout" | "privacy">, Item>;

/** Settings › General's switches, each with the words under it. Defaults are stored as nothing. */
export function settingItems(draft: FormDefinition, edit: Edit, plan: PlanKey): Items {
  const s = settingsOf(draft);
  const paged = draft.layout !== "single";
  const steps = draft.layout === "steps";
  const canHide = PLANS[plan].badgeRemovable;
  const asksWho = draft.questions.filter((q) => identifies(q.type));
  const set = (patch: Parameters<typeof setSettings>[1]) => edit((d) => setSettings(d, patch));
  return {
    bar: {
      label: "Progress bar",
      note: paged ? undefined : "Not used when all is on one page.",
      on: paged && s.progressBar,
      disabled: !paged,
      set: (on) => set({ progressBar: on ? undefined : false }),
    },
    advance: {
      label: "Auto-advance",
      note: steps
        ? "Picking an answer moves on by itself. For choices, ratings and scales."
        : "Only with one question at a time.",
      on: steps && s.autoAdvance,
      disabled: !steps,
      set: (on) => set({ autoAdvance: on || undefined }),
    },
    arrows: {
      label: "Navigation arrows",
      note: paged
        ? "Up and down in the corner. Off shows a Back button."
        : "Not used when all is on one page.",
      on: paged && s.arrows,
      disabled: !paged,
      set: (on) => set({ arrows: on ? undefined : false }),
    },
    loading: {
      label: "Loading screen",
      note: "Your logo while the form loads. Switch it on now; it starts once it is ready.",
      on: s.loadingScreen,
      disabled: false,
      tag: "Coming soon",
      set: (on) => set({ loadingScreen: on || undefined }),
    },
    anonymous: {
      label: "Anonymous",
      note: anonymousNote(asksWho, s.anonymous),
      on: s.anonymous,
      // Switching it off always works; it goes on only while no question asks who they are.
      disabled: !s.anonymous && asksWho.length > 0,
      set: (on) => set({ anonymous: on || undefined }),
    },
    badge: {
      label: "“Made with papertwig”",
      note: canHide ? "A small link in the corner." : "Always shown on the Free plan.",
      on: canHide ? s.badge : true,
      disabled: !canHide,
      upgrade: canHide ? undefined : "hiding “Made with papertwig”",
      set: (on) => set({ badge: on ? undefined : false }),
    },
  };
}

function anonymousNote(asksWho: { label: string }[], on: boolean): string {
  const [first, ...more] = asksWho;
  if (!first) {
    return on
      ? "Contact, email, phone, address and signature questions cannot be added."
      : "Keeps out contact, email, phone, address and signature questions.";
  }
  const label = first.label || "Untitled question";
  const short = label.length > 36 ? `${label.slice(0, 35)}…` : label;
  const which = `“${short}”${more.length > 0 ? ` and ${more.length} more` : ""}`;
  return `An anonymous form cannot ask who people are. Remove ${which} first.`;
}
