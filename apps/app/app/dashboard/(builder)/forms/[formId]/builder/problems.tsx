"use client";

import type { FormDefinition, FormProblem } from "@papertwig/core";
import { WELCOME_ID } from "@papertwig/core/form-rules";
import { TriangleAlertIcon } from "lucide-react";

/** What a problem opens: a question, an ending, or the Settings or Share tab. */
export type Place =
  | { kind: "question" | "ending" | "welcome"; id: string }
  | { kind: "settings" | "share" }
  | null;

/** Where a problem is, in words, and what to open to fix it. */
export function placeOf(
  draft: FormDefinition,
  path: (string | number)[],
): { where: string; place: Place } {
  const [head, index] = path;
  if (head === "questions" && typeof index === "number") {
    const q = draft.questions[index];
    return {
      where: q ? `Question ${index + 1}: ${q.label}` : `Question ${index + 1}`,
      place: q ? { kind: "question", id: q.id } : null,
    };
  }
  if (head === "endings" && typeof index === "number") {
    const e = draft.endings?.[index];
    return { where: `Ending ${index + 1}`, place: e ? { kind: "ending", id: e.id } : null };
  }
  if (head === "welcome")
    return { where: "Welcome page", place: { kind: "welcome", id: WELCOME_ID } };
  if (head === "name") return { where: "Form name", place: { kind: "settings" } };
  if (head === "sections") return { where: "Pages", place: { kind: "settings" } };
  if (head === "variables" || head === "hiddenFields")
    return { where: "Hidden fields & variables", place: { kind: "settings" } };
  if (head === "settings") {
    // The logo is on every page: open the first.
    if (path[1] === "theme") {
      const first = draft.questions[0];
      return { where: "Design", place: first ? { kind: "question", id: first.id } : null };
    }
    if (path[1] === "preview") return { where: "Link preview", place: { kind: "share" } };
    return { where: "Settings", place: { kind: "settings" } };
  }
  return { where: "Form", place: null };
}

export function problemsFor(problems: FormProblem[], index: number): FormProblem[] {
  return problems.filter((p) => p.path[0] === "questions" && p.path[1] === index);
}

// What stops the form from being published. Each line opens the question it is about.
export function Problems({
  draft,
  problems,
  onSelect,
}: {
  draft: FormDefinition;
  problems: FormProblem[];
  onSelect: (place: Place) => void;
}) {
  if (problems.length === 0) return null;
  return (
    <div className="grid gap-1.5 rounded-lg border border-destructive bg-card p-2.5">
      <h2 className="flex items-center gap-1.5 text-xs font-semibold text-destructive">
        <TriangleAlertIcon aria-hidden className="size-3.5" />
        {problems.length === 1
          ? "1 problem to fix before publishing"
          : `${problems.length} problems to fix before publishing`}
      </h2>
      <ul className="grid gap-1 text-xs" aria-label="Problems">
        {problems.map((p) => {
          const place = placeOf(draft, p.path);
          return (
            <li key={`${p.path.join(".")}:${p.message}`}>
              <button
                type="button"
                className="text-left underline-offset-4 hover:underline focus-visible:rounded focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                onClick={() => onSelect(place.place)}
              >
                <span className="font-semibold">{place.where}</span> — {p.message}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
