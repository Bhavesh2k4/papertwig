"use client";

import type { FormDefinition, FormProblem } from "@papertwig/core";
import { TriangleAlertIcon } from "lucide-react";

/** Where a problem is, in words, and the question it belongs to (if any). */
export function placeOf(
  draft: FormDefinition,
  path: (string | number)[],
): { where: string; questionId: string | null } {
  const [head, index] = path;
  if (head === "questions" && typeof index === "number") {
    const q = draft.questions[index];
    return {
      where: q ? `Question ${index + 1}: ${q.label}` : `Question ${index + 1}`,
      questionId: q?.id ?? null,
    };
  }
  if (head === "name") return { where: "Form name", questionId: null };
  if (head === "endings" && typeof index === "number")
    return { where: `Ending ${index + 1}`, questionId: null };
  if (head === "sections") return { where: "Sections", questionId: null };
  if (head === "variables" || head === "hiddenFields")
    return { where: "Form settings", questionId: null };
  return { where: "Form", questionId: null };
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
  onSelect: (questionId: string | null) => void;
}) {
  if (problems.length === 0) return null;
  return (
    <div className="grid gap-2 rounded-2xl border-2 border-destructive bg-card p-4">
      <h2 className="flex items-center gap-2 text-sm font-bold text-destructive">
        <TriangleAlertIcon aria-hidden className="size-4" />
        {problems.length === 1
          ? "1 problem to fix before publishing"
          : `${problems.length} problems to fix before publishing`}
      </h2>
      <ul className="grid gap-1 text-sm" aria-label="Problems">
        {problems.map((p) => {
          const place = placeOf(draft, p.path);
          return (
            <li key={`${p.path.join(".")}:${p.message}`}>
              <button
                type="button"
                className="text-left underline-offset-4 hover:underline focus-visible:rounded focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                onClick={() => onSelect(place.questionId)}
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
