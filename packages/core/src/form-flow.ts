// How the renderer splits a walk into pages for each layout. No Zod import (browser code).
// The walk decides which questions are shown; this only groups them: single is one page,
// steps is one question a page, sections is one section a page (a jump into the middle of
// a section starts that page at the question it lands on).

import type { FormDefinition } from "./form.ts";
import { answerProblem } from "./form-check.ts";
import type { Walk } from "./form-logic.ts";
import type { Question } from "./form-questions.ts";

export type FormPage = { section: string | null; questions: Question[] };

export function pagesOf(def: FormDefinition, route: Walk): FormPage[] {
  const byId = new Map(def.questions.map((q) => [q.id, q]));
  const shown = route.path.flatMap((id) => byId.get(id) ?? []);
  if (def.layout === "single") return [{ section: null, questions: shown }];
  if (def.layout === "steps") return shown.map((q) => ({ section: null, questions: [q] }));
  const pages: FormPage[] = [];
  for (const q of shown) {
    const section = q.section ?? null;
    const last = pages.at(-1);
    if (last && last.section === section) last.questions.push(q);
    else pages.push({ section, questions: [q] });
  }
  return pages;
}

/** The problems on one page, by question id, using the visitor's raw answers. */
export function pageProblems(
  page: FormPage | undefined,
  raw: Readonly<Record<string, unknown>>,
): Record<string, string> {
  const out: [string, string][] = [];
  for (const q of page?.questions ?? []) {
    const problem = answerProblem(q, Object.hasOwn(raw, q.id) ? raw[q.id] : undefined);
    if (problem !== null) out.push([q.id, problem]);
  }
  return Object.fromEntries(out);
}

/** Keep a page index inside the pages there are now (answers can shorten the path). */
export function clampPage(index: number, pages: readonly FormPage[]): number {
  return Math.max(0, Math.min(index, pages.length - 1));
}

/** Share of the form done, 0 to 1, when the visitor is on page `index`. */
export function progress(index: number, pages: readonly FormPage[]): number {
  return pages.length === 0 ? 1 : clampPage(index, pages) / pages.length;
}
