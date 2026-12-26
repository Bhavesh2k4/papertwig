"use client";

import type { FormDefinition } from "@papertwig/core";
import { TYPE_NAMES } from "@papertwig/core/form-edit";
import { FORM_LIMITS } from "@papertwig/core/form-rules";
import { Button } from "@papertwig/ui/components/button";
import { cn } from "@papertwig/ui/lib/utils";
import { CheckIcon, ChevronUpIcon, HandIcon } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { AddQuestion } from "./add-question";
import { grab, type Item, idOf, items, type NarrowProps, sheet, Tile } from "./narrow-build";
import { Problems } from "./problems";
import { useAddQuestion } from "./question-list";

/** "Required · 4 choices", or what an ending does. */
function detail(item: Item, draft: FormDefinition): string {
  if (item.kind === "ending") {
    const first = draft.endings?.[0]?.id === item.e.id;
    const after =
      item.e.redirect !== undefined ? "Redirect" : item.e.button ? "Button" : "No button";
    return first ? `Default · ${after}` : after;
  }
  if (item.kind === "welcome") return "Before the first question";
  const q = item.q;
  const parts = [q.required ? "Required" : "Optional"];
  if ("options" in q && Array.isArray(q.options))
    parts.push(`${q.options.length} ${q.options.length === 1 ? "choice" : "choices"}`);
  return parts.join(" · ");
}

// Phones, under 768px (owner's mockups): a row of chips (1 … N, endings, +), the preview
// filling the screen, and a short panel naming the selection with Edit. Edit raises the
// panel over the preview; Done lowers it.
export function PhoneBuild(props: NarrowProps) {
  const { draft, edit, selected, onSelect, problems } = props;
  const [editing, setEditing] = useState(false);
  const add = useAddQuestion(draft, edit, selected, onSelect);
  const all = items(draft);
  const item = all.find((i) => idOf(i) === selected?.id);
  const what =
    item?.kind === "question"
      ? `question ${draft.questions.indexOf(item.q) + 1}`
      : item?.kind === "ending"
        ? `ending ${(draft.endings ?? []).indexOf(item.e) + 1}`
        : item
          ? "welcome page"
          : "";
  const editButton = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLElement>(null);
  const opened = useRef(false);
  useEffect(() => {
    if (editing) panel.current?.querySelector<HTMLElement>("[role=tab]")?.focus();
    else if (opened.current) editButton.current?.focus();
    opened.current = editing;
  }, [editing]);
  useEffect(() => {
    if (!item) setEditing(false);
  }, [item]);

  return (
    <div className="flex h-full flex-col">
      <nav aria-label="Questions" className="flex shrink-0 gap-1.5 overflow-x-auto px-3 py-2.5">
        {all.map((i) => {
          const id = idOf(i);
          const here = selected?.id === id;
          const n = i.kind === "question" ? draft.questions.indexOf(i.q) + 1 : 0;
          return (
            <Chip
              key={id}
              here={here}
              label={
                i.kind === "question"
                  ? `Question ${n}, ${TYPE_NAMES[i.q.type]}: ${i.q.label}`
                  : i.kind === "ending"
                    ? `Ending ${(draft.endings ?? []).indexOf(i.e) + 1}: ${i.e.title}`
                    : `Welcome page: ${i.w.title}`
              }
              onClick={() => onSelect({ kind: i.kind, id })}
            >
              {i.kind === "question" ? (
                n
              ) : i.kind === "ending" ? (
                <CheckIcon aria-hidden className="size-3.5" />
              ) : (
                <HandIcon aria-hidden className="size-3.5" />
              )}
            </Chip>
          );
        })}
        <AddQuestion
          variant="chip"
          onAdd={add}
          anonymous={draft.settings?.anonymous ?? false}
          disabled={draft.questions.length >= FORM_LIMITS.questions}
        />
      </nav>
      {problems.length > 0 && !editing ? (
        <div className="shrink-0 px-3 pb-2.5">
          <Problems draft={draft} problems={problems} onSelect={props.onPlace} />
        </div>
      ) : null}
      <section
        aria-label="Preview"
        inert={editing}
        className={cn(
          "relative px-3",
          editing ? "h-[120px] shrink-0 overflow-hidden" : "min-h-0 flex-1 pb-3",
        )}
      >
        <div className={editing ? "h-[360px]" : "h-full"}>{props.preview}</div>
        {editing ? <div aria-hidden className="absolute inset-0 bg-foreground/25" /> : null}
      </section>
      {editing ? (
        <section
          ref={panel}
          aria-label="Settings"
          className={cn("relative -mt-2 flex min-h-0 flex-1 flex-col border-t-0", sheet)}
        >
          {grab}
          {props.panel("phone", () => setEditing(false))}
        </section>
      ) : (
        <section aria-label="Settings" className={cn("shrink-0 px-4 pb-[22px]", sheet)}>
          {grab}
          <div className="mt-2.5 flex items-center gap-2.5">
            {item ? (
              <>
                <Tile item={item} size="md" />
                <p className="grid min-w-0 leading-tight">
                  <span className="truncate text-sm font-semibold">
                    {item.kind === "question"
                      ? TYPE_NAMES[item.q.type]
                      : item.kind === "ending"
                        ? item.e.title
                        : item.w.title}
                  </span>
                  <span className="truncate text-xs text-subtle-foreground">
                    {detail(item, draft)}
                  </span>
                </p>
              </>
            ) : (
              <p className="text-sm text-muted-foreground">Pick a question to edit it.</p>
            )}
            <Button
              ref={editButton}
              variant="outline"
              className="ml-auto h-10 bg-card px-3.5 font-semibold"
              aria-label={what ? `Edit ${what}` : "Edit"}
              disabled={!item}
              onClick={() => setEditing(true)}
            >
              Edit
              <ChevronUpIcon aria-hidden data-icon="inline-end" />
            </Button>
          </div>
        </section>
      )}
    </div>
  );
}

function Chip({
  here,
  label,
  onClick,
  children,
}: {
  here: boolean;
  label: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-current={here ? "true" : undefined}
      onClick={onClick}
      className={cn(
        "inline-flex h-8 min-w-8 shrink-0 items-center justify-center rounded-lg border px-2.5 text-[0.8125rem] font-semibold tabular-nums outline-none focus-visible:ring-3 focus-visible:ring-ring pointer-coarse:h-11 pointer-coarse:min-w-11",
        here
          ? "border-foreground bg-foreground text-card"
          : "border-border bg-card text-muted-foreground",
      )}
    >
      {children}
    </button>
  );
}
