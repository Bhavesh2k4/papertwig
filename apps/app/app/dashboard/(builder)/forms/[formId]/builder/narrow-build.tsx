"use client";

import type { FormDefinition, FormProblem, Question } from "@papertwig/core";
import { FORM_LIMITS, WELCOME_ID } from "@papertwig/core/form-rules";
import { Button } from "@papertwig/ui/components/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@papertwig/ui/components/sheet";
import { cn } from "@papertwig/ui/lib/utils";
import {
  CheckIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  HandIcon,
  ListIcon,
  TriangleAlertIcon,
} from "lucide-react";
import { type ReactNode, useState } from "react";
import { AddQuestion } from "./add-question";
import type { Edit, Selection } from "./builder";
import { EndingList } from "./ending-list";
import { type Place, Problems } from "./problems";
import { QuestionList, useAddQuestion } from "./question-list";
import type { PanelLayout } from "./side-panel";
import { TYPE_ICONS, typeTile } from "./type-icons";

export type NarrowProps = {
  draft: FormDefinition;
  edit: Edit;
  selected: Selection;
  onSelect: (s: Selection) => void;
  onPlace: (p: Place) => void;
  problems: FormProblem[];
  preview: ReactNode;
  panel: (layout: PanelLayout, onDone?: () => void) => ReactNode;
};

export type Ending = NonNullable<FormDefinition["endings"]>[number];
export type Welcome = NonNullable<FormDefinition["welcome"]>;
export type Item =
  | { kind: "welcome"; w: Welcome }
  | { kind: "question"; q: Question }
  | { kind: "ending"; e: Ending };

export const items = (draft: FormDefinition): Item[] => [
  ...(draft.welcome ? [{ kind: "welcome" as const, w: draft.welcome }] : []),
  ...draft.questions.map((q) => ({ kind: "question" as const, q })),
  ...(draft.endings ?? []).map((e) => ({ kind: "ending" as const, e })),
];
export const idOf = (i: Item) =>
  i.kind === "question" ? i.q.id : i.kind === "ending" ? i.e.id : WELCOME_ID;

/** The question's type tile, or the ending's check. */
export function Tile({ item, size }: { item: Item; size: "sm" | "md" }) {
  const Icon =
    item.kind === "question"
      ? TYPE_ICONS[item.q.type]
      : item.kind === "ending"
        ? CheckIcon
        : HandIcon;
  return (
    <span
      className={cn(
        "grid shrink-0 place-items-center text-foreground/85",
        size === "sm" ? "size-[22px] rounded-md" : "size-7 rounded-[7px]",
        item.kind === "question" ? typeTile(item.q.type) : "bg-qtype-other",
      )}
    >
      <Icon aria-hidden className={size === "sm" ? "size-[13px]" : "size-4"} strokeWidth={2} />
    </span>
  );
}

/** The panel's white sheet: rounded top, a soft shadow upwards, and a grab bar. */
export const sheet =
  "rounded-t-xl border-t border-border bg-card shadow-[0_-10px_30px_-20px_rgb(40_30_10/0.4)]";
export const grab = (
  <div aria-hidden className="flex shrink-0 justify-center pt-2">
    <span className="h-1 w-9 rounded-full bg-border" />
  </div>
);

// Tablets, 768 to 1279px (owner's mockups): a bar with the Questions drawer, ‹ the
// selected item › and Add; the preview; and the panel below it in two columns.
export function TabletBuild(props: NarrowProps) {
  const { draft, edit, selected, onSelect, problems } = props;
  const [drawer, setDrawer] = useState(false);
  const add = useAddQuestion(draft, edit, selected, onSelect);
  const all = items(draft);
  const at = all.findIndex((i) => idOf(i) === selected?.id);
  const item = all[at];
  const go = (to: number) => {
    const next = all[to];
    if (next) onSelect({ kind: next.kind, id: idOf(next) });
  };
  const pick = (s: Selection) => {
    onSelect(s);
    setDrawer(false);
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-14 shrink-0 items-center gap-2 px-3">
        <Button
          variant="outline"
          className="h-9 bg-card px-3 text-[0.8125rem] font-semibold"
          onClick={() => setDrawer(true)}
          aria-label={
            problems.length > 0
              ? `Questions and endings, ${problems.length} ${problems.length === 1 ? "problem" : "problems"}`
              : "Questions and endings"
          }
        >
          {problems.length > 0 ? (
            <TriangleAlertIcon aria-hidden className="text-destructive" />
          ) : (
            <ListIcon aria-hidden />
          )}
          Questions
        </Button>
        <div className="flex h-9 min-w-0 flex-1 items-center gap-1 rounded-lg border border-border bg-card px-1">
          <Button
            variant="ghost"
            size="icon-sm"
            className="size-7 text-muted-foreground"
            aria-label="Previous question"
            disabled={at <= 0}
            onClick={() => go(at - 1)}
          >
            <ChevronLeftIcon aria-hidden />
          </Button>
          {item ? <Tile item={item} size="sm" /> : null}
          <p className="min-w-0 flex-1 truncate text-[0.8125rem] font-semibold" aria-live="polite">
            {item?.kind === "question" ? (
              <>
                <span className="font-medium text-subtle-foreground">
                  {draft.questions.indexOf(item.q) + 1}
                </span>
                &nbsp; {item.q.label}
              </>
            ) : item?.kind === "ending" ? (
              <>
                <span className="font-medium text-subtle-foreground">Ending</span>
                &nbsp; {item.e.title}
              </>
            ) : item ? (
              <>
                <span className="font-medium text-subtle-foreground">Welcome</span>
                &nbsp; {item.w.title}
              </>
            ) : (
              <span className="font-medium text-muted-foreground">Nothing selected</span>
            )}
          </p>
          <Button
            variant="ghost"
            size="icon-sm"
            className="size-7 text-muted-foreground"
            aria-label="Next question"
            disabled={at >= all.length - 1}
            onClick={() => go(at + 1)}
          >
            <ChevronRightIcon aria-hidden />
          </Button>
        </div>
        <AddQuestion
          variant="bar"
          onAdd={add}
          anonymous={draft.settings?.anonymous ?? false}
          disabled={draft.questions.length >= FORM_LIMITS.questions}
        />
      </div>
      <section aria-label="Preview" className="h-[min(560px,50dvh)] shrink-0 px-3 pb-3">
        {props.preview}
      </section>
      <section aria-label="Settings" className={cn("flex min-h-0 flex-1 flex-col", sheet)}>
        {grab}
        {props.panel("tablet")}
      </section>
      <Sheet open={drawer} onOpenChange={setDrawer}>
        <SheetContent side="left" className="gap-0 overflow-y-auto bg-card p-0">
          <SheetHeader className="sr-only">
            <SheetTitle>Questions and endings</SheetTitle>
            <SheetDescription>Pick one to edit it, or drag to reorder.</SheetDescription>
          </SheetHeader>
          <QuestionList
            draft={draft}
            edit={edit}
            selected={selected}
            onSelect={pick}
            problems={problems}
          />
          <EndingList draft={draft} edit={edit} selected={selected} onSelect={pick} />
          <div className="mt-auto px-2 pb-3">
            <Problems
              draft={draft}
              problems={problems}
              onSelect={(p) => {
                setDrawer(false);
                props.onPlace(p);
              }}
            />
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
