"use client";

import type { FormDefinition } from "@papertwig/core";
import {
  deleteItem,
  deleteQuestion,
  duplicateEnding,
  duplicateQuestion,
} from "@papertwig/core/form-edit";
import { FORM_LIMITS as L } from "@papertwig/core/form-rules";
import { Button } from "@papertwig/ui/components/button";
import { cn } from "@papertwig/ui/lib/utils";
import { CopyIcon, Trash2Icon } from "lucide-react";
import { useState } from "react";
import type { Edit, Selection } from "./builder";
import { endingGoes } from "./delete-words";
import { ConfirmDelete } from "./row-menu";

// Duplicate and Delete for the selected question or ending: in the panel's header from
// 1280px, beside "Question N | Design" on tablets and phones (owner's mockups).
export function ItemActions({
  draft,
  selected,
  edit,
  onSelect,
  className,
}: {
  draft: FormDefinition;
  selected: Selection;
  edit: Edit;
  onSelect: (s: Selection) => void;
  className?: string;
}) {
  const [deleting, setDeleting] = useState(false);
  const question =
    selected?.kind === "question" ? draft.questions.find((q) => q.id === selected.id) : undefined;
  const ending =
    selected?.kind === "ending" ? draft.endings?.find((e) => e.id === selected.id) : undefined;
  if (!question && !ending) return null;
  const what = question ? "question" : "ending";
  const full = question
    ? draft.questions.length >= L.questions
    : (draft.endings?.length ?? 0) >= L.endings;
  const icon = cn("text-muted-foreground", className);

  return (
    <>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={`Duplicate ${what}`}
        title="Duplicate"
        className={cn("ml-auto", icon)}
        disabled={full}
        onClick={() => {
          let copy = "";
          edit((d) => {
            const r = question
              ? duplicateQuestion(d, question.id)
              : duplicateEnding(d, ending?.id ?? "");
            copy = r.id;
            return r.def;
          });
          if (copy) onSelect({ kind: question ? "question" : "ending", id: copy });
        }}
      >
        <CopyIcon aria-hidden className="size-[15px]" />
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={`Delete ${what}`}
        title="Delete"
        className={icon}
        onClick={() => setDeleting(true)}
      >
        <Trash2Icon aria-hidden className="size-[15px]" />
      </Button>
      <ConfirmDelete
        open={deleting}
        title={`Delete this ${what}?`}
        description={
          question
            ? `“${question.label}” goes. Rules that use its answer stay, for you to fix before you publish.`
            : ending
              ? endingGoes(draft, ending)
              : ""
        }
        action={`Delete ${what}`}
        onCancel={() => setDeleting(false)}
        onConfirm={() => {
          setDeleting(false);
          if (question) edit((d) => deleteQuestion(d, question.id));
          else if (ending) edit((d) => deleteItem(d, { kind: "ending", id: ending.id }));
          onSelect(null);
        }}
      />
    </>
  );
}
