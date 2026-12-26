// Answer recall ({{q:id}}, {{h:id}}, {{v:id}} in labels, help and endings) and hidden-field
// values from the form's link. No Zod import, so the renderer can use it in the browser.

import type { FormDefinition } from "./form.ts";
import { choiceText, numberText } from "./form-format.ts";
import type { Walk } from "./form-logic.ts";
import type { Question } from "./form-questions.ts";
import { FORM_LIMITS } from "./form-rules.ts";

/**
 * Matrix, file, signature and testimonial permission answers have no sensible text form, so
 * they cannot be recalled.
 */
export function isRecallable(q: Question): boolean {
  return (
    q.type !== "matrix" &&
    q.type !== "file_upload" &&
    q.type !== "signature" &&
    q.type !== "testimonial_consent"
  );
}

// {{q:id}} an earlier answer, {{h:id}} a hidden field, {{v:id}} a variable (endings only).
const RECALL = /\{\{([qhv]):([a-z0-9][a-z0-9_-]{0,31})\}\}/g;
export type RecallRef = { kind: "q" | "h" | "v"; id: string };

export function recallRefs(text: string): RecallRef[] {
  return [...text.matchAll(RECALL)].map((m) => ({
    kind: m[1] as RecallRef["kind"],
    id: m[2] ?? "",
  }));
}

/**
 * Hidden-field values from the form's link (?id=value): only the form's own fields, with
 * control characters removed, trimmed and cut to FORM_LIMITS.hiddenChars.
 */
export function hiddenFromLink(
  def: FormDefinition,
  params: URLSearchParams,
): Record<string, string> {
  const out: [string, string][] = [];
  for (const { id } of def.hiddenFields ?? []) {
    const value = (params.get(id) ?? "")
      .replace(/\p{Cc}/gu, "")
      .trim()
      .slice(0, FORM_LIMITS.hiddenChars)
      .trim();
    if (value !== "") out.push([id, value]);
  }
  return Object.fromEntries(out);
}

/**
 * Fill {{q:id}}, {{h:id}} and {{v:id}} in a label, help text or ending from a walk.
 * Returns plain text: the renderer must escape it like any other text.
 */
export function recall(text: string, def: FormDefinition, result: Walk): string {
  return text.replace(RECALL, (_, kind: string, id: string) => {
    if (kind === "h") return Object.hasOwn(result.hidden, id) ? (result.hidden[id] ?? "") : "";
    if (kind === "v") {
      if (!Object.hasOwn(result.variables, id)) return "";
      return String(Math.round((result.variables[id] ?? 0) * 100) / 100);
    }
    const q = def.questions.find((x) => x.id === id);
    if (!q || !Object.hasOwn(result.answers, id)) return "";
    return answerText(q, result.answers[id]);
  });
}

function answerText(q: Question, v: unknown): string {
  const label = (x: unknown) => (typeof x === "string" ? choiceText(q, x) : String(x));
  if (typeof v === "string") return "options" in q ? label(v) : v;
  if (typeof v === "number") return numberText(v, "unit" in q ? q.unit : undefined);
  if (Array.isArray(v)) return v.map(label).join(", ");
  if (typeof v === "object" && v !== null && isRecallable(q)) {
    return Object.values(v)
      .filter((x) => typeof x === "string")
      .join(", ");
  }
  return "";
}
