"use client";

import type { FormDefinition } from "@papertwig/core";
import { addSection, deleteSection, replaceSection } from "@papertwig/core/form-edit";
import { FORM_LIMITS as L } from "@papertwig/core/form-rules";
import { Button } from "@papertwig/ui/components/button";
import { PlusIcon, Trash2Icon } from "lucide-react";
import { useId } from "react";
import type { Edit } from "./builder";

const typed =
  "w-full rounded-[2px] bg-transparent outline-none placeholder:text-subtle-foreground focus-visible:shadow-[0_1px_0_var(--foreground)]";

/**
 * The pages of a form laid out in pages (Phase 10): a row each, with the title and text
 * typed straight in and the questions that are on it. Build puts a question on a page.
 */
export function PagesSettings({ draft, edit }: { draft: FormDefinition; edit: Edit }) {
  const id = useId();
  const pages = draft.sections ?? [];
  if (draft.layout !== "sections") return null;
  return (
    <section aria-labelledby={id} className="grid gap-2.5">
      <div>
        <h3 id={id} className="text-sm font-semibold">
          Pages
        </h3>
        <p className="text-[0.8125rem] text-muted-foreground">
          Visitors see a page's title and text above its questions. Pick a question's page in Build.
        </p>
      </div>
      <ol className="overflow-hidden rounded-sm border border-border bg-card">
        {pages.map((page, k) => {
          const questions = draft.questions.filter((q) => q.section === page.id);
          return (
            <li
              key={page.id}
              className="grid grid-cols-[1.25rem_minmax(0,1fr)_auto] gap-x-3 gap-y-2 border-b border-border px-4 py-3.5 @3xl:grid-cols-[1.25rem_minmax(0,1fr)_minmax(0,1fr)_auto]"
            >
              <span className="text-sm leading-6 text-subtle-foreground tabular-nums">{k + 1}</span>
              <div className="grid content-start gap-0.5">
                <input
                  aria-label={`Page ${k + 1} title`}
                  value={page.title}
                  maxLength={L.labelChars}
                  aria-invalid={page.title.trim() === "" || undefined}
                  placeholder="Title"
                  onChange={(e) =>
                    edit((d) => replaceSection(d, { ...page, title: e.target.value }))
                  }
                  className={`${typed} text-[0.9375rem] leading-6 font-semibold aria-invalid:shadow-[0_1px_0_var(--destructive)]`}
                />
                <textarea
                  aria-label={`Page ${k + 1} text`}
                  value={page.description ?? ""}
                  maxLength={L.helpChars}
                  rows={1}
                  placeholder="Add a line of text (optional)"
                  onChange={(e) =>
                    edit((d) =>
                      replaceSection(d, { ...page, description: e.target.value || undefined }),
                    )
                  }
                  className={`${typed} resize-none text-[0.8125rem] leading-5 field-sizing-content`}
                />
              </div>
              <p className="text-[0.8125rem] leading-6 text-muted-foreground @max-3xl:col-start-2 @max-3xl:row-start-2">
                {questions.length === 0
                  ? "No questions yet"
                  : questions.map((q) => q.label.trim() || "Untitled question").join(" · ")}
              </p>
              <Button
                variant="ghost"
                size="icon-sm"
                className="text-muted-foreground"
                aria-label={`Delete page ${k + 1}`}
                title={
                  pages.length > 1
                    ? "Delete. Its questions move to the page before."
                    : "A form needs at least one page."
                }
                disabled={pages.length <= 1}
                onClick={() => edit((d) => deleteSection(d, page.id))}
              >
                <Trash2Icon aria-hidden className="size-4" />
              </Button>
            </li>
          );
        })}
        <li>
          <button
            type="button"
            disabled={pages.length >= L.sections}
            onClick={() => edit(addSection)}
            className="flex h-11 w-full items-center gap-3 bg-background px-4 text-left text-[0.8125rem] font-medium outline-none hover:bg-card focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset disabled:opacity-50"
          >
            <PlusIcon aria-hidden className="mr-1 size-4 text-muted-foreground" /> Add page
          </button>
        </li>
      </ol>
    </section>
  );
}
