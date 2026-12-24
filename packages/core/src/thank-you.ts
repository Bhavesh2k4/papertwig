// The thank-you email with one response filled in (Phase 10; DECISIONS 2026-12-25). It goes to
// an address any visitor can type, so what they typed is never a link: only the owner's are.

import type { FormDefinition } from "./form.ts";
import { EMAIL_TOKEN, type EmailRun, thankYouEmailOf } from "./form-access.ts";
import { recall } from "./form-recall.ts";
import { answerSummary } from "./inbox.ts";

/** Longest single answer in the email; the rest is cut. The whole one is in the dashboard. */
const ANSWER_CHARS = 1_000;

type Response = { formName: string; answers: Record<string, unknown> };

/** The subject as text and the body as lines of runs, with the form's name and answers in. */
export function fillThankYou(
  def: FormDefinition,
  response: Response,
): { subject: string; body: EmailRun[][] } {
  const { subject, body } = thankYouEmailOf(def);
  return {
    subject: subject
      .split(EMAIL_TOKEN)
      .map((part) => (part === "{{answers}}" ? "" : fill(part, def, response)))
      .join(""),
    body: body.flatMap((line) => fillLine(line, def, response)),
  };
}

// "All answers" takes lines of its own: what is before and after it keep theirs.
function fillLine(line: EmailRun[], def: FormDefinition, response: Response): EmailRun[][] {
  const lines: EmailRun[][] = [[]];
  for (const { text, ...look } of line) {
    for (const part of text.split(EMAIL_TOKEN)) {
      if (part === "{{answers}}") {
        if (lines.at(-1)?.length === 0) lines.pop();
        lines.push(...allAnswers(def, response).slice(0, -1), []);
        continue;
      }
      const isAnswer = part.startsWith("{{q:");
      const value = fill(part, def, response);
      if (value !== "") {
        lines.at(-1)?.push({ ...look, text: isAnswer ? unlinked(value) : value });
      }
    }
  }
  if (lines.length > 1 && lines.at(-1)?.length === 0) lines.pop();
  return lines;
}

function fill(part: string, def: FormDefinition, { formName, answers }: Response): string {
  if (part === "{{form}}") return formName;
  const id = /^\{\{q:(.+)\}\}$/.exec(part)?.[1];
  if (!id) return part;
  const q = def.questions.find((x) => x.id === id);
  return q && Object.hasOwn(answers, id) ? cut(answerSummary(q, answers[id])) : "";
}

/** Each answered question in the form's order: its label in bold, the answer, an empty line. */
function allAnswers(def: FormDefinition, { answers }: Response): EmailRun[][] {
  const walk = { path: [], answers, hidden: {}, variables: {}, ending: null };
  return def.questions.flatMap((q) => {
    const answer = Object.hasOwn(answers, q.id) ? cut(answerSummary(q, answers[q.id])) : "";
    if (answer === "") return [];
    // A label can recall an earlier answer, so it is the visitor's text too.
    const label = unlinked(recall(q.label, def, walk));
    return [[{ text: label, bold: true as const }], [{ text: unlinked(answer) }], []];
  });
}

function cut(answer: string): string {
  const chars = Array.from(answer.trim());
  return chars.length > ANSWER_CHARS
    ? `${chars.slice(0, ANSWER_CHARS - 1).join("")}…`
    : answer.trim();
}

/**
 * Mail apps turn a web address in plain text into a link. A zero-width space after each dot and
 * "://" stops that; numbers such as 3.5 are left alone.
 */
export function unlinked(text: string): string {
  return text.replace(/:\/\/|\.(?=\p{L})/gu, (m) => `${m}\u200b`);
}
