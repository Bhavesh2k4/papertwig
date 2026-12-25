// What a new form starts from (Phase 4 slice 1). A template fixes the form's kind and its
// first draft; the owner edits everything after that in the builder. Adding a template
// is one entry here and one test.

import type { FormDefinition } from "./form.ts";

export const FORM_TEMPLATES = ["blank", "waitlist"] as const;
export type FormTemplate = (typeof FORM_TEMPLATES)[number];
export type FormKind = "form" | "waitlist";

/** The name the create dialog suggests for a template; "" for none. */
export const TEMPLATE_NAMES: Readonly<Record<FormTemplate, string>> = {
  blank: "",
  waitlist: "Waitlist",
};

function waitlistForm(): FormDefinition {
  return {
    layout: "steps",
    questions: [
      { id: "q1", type: "email", label: "What's your email?", required: true },
      { id: "q2", type: "short_text", label: "What's your name?", required: false },
    ],
    endings: [
      {
        id: "e1",
        title: "You're on the waitlist!",
        body: "Check your inbox to confirm your spot.",
        confetti: true,
        share: true,
      },
    ],
  };
}

/** One question and one thank-you page to edit, so the builder never opens empty (owner). */
function starterForm(): FormDefinition {
  return {
    layout: "steps",
    questions: [{ id: "q1", type: "email", label: "What's your email?", required: true }],
    endings: [{ id: "e1", title: "Thank you!", body: "Your answers were sent." }],
  };
}

/** A fresh kind and draft for `template`; each call returns new objects. */
export function templateForm(template: FormTemplate): { kind: FormKind; draft: FormDefinition } {
  return template === "waitlist"
    ? { kind: "waitlist", draft: waitlistForm() }
    : { kind: "form", draft: starterForm() };
}
