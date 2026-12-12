"use client";

import type { FormDefinition, FormProblem } from "@papertwig/core";
import { TYPE_NAMES } from "@papertwig/core/form-edit";
import { FORM_LIMITS } from "@papertwig/core/form-rules";
import type { PlanKey } from "@papertwig/core/plans";
import { Button } from "@papertwig/ui/components/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@papertwig/ui/components/sheet";
import { cn } from "@papertwig/ui/lib/utils";
import { FlagIcon, PencilIcon } from "lucide-react";
import { useState, useSyncExternalStore } from "react";
import { AddQuestion } from "./add-question";
import type { Edit, Selection } from "./builder";
import { EndingList } from "./ending-list";
import { Preview } from "./preview";
import { type Place, Problems } from "./problems";
import { QuestionList, useAddQuestion } from "./question-list";
import { SidePanel } from "./side-panel";

type Props = {
  draft: FormDefinition;
  edit: Edit;
  selected: Selection;
  onSelect: (s: Selection) => void;
  onPlace: (p: Place) => void;
  onLogic: () => void;
  problems: FormProblem[];
  plan: PlanKey;
  url: string;
};

const WIDE = "(min-width: 1280px)";
const subscribe = (fn: () => void) => {
  const m = window.matchMedia(WIDE);
  m.addEventListener("change", fn);
  return () => m.removeEventListener("change", fn);
};
/** True from 1280px: three columns. The server renders the wide layout. */
function useWide(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(WIDE).matches,
    () => true,
  );
}

// The Build tab (builder refresh). From 1280px: questions and endings (264px), the live
// preview, and the Question | Design panel (340px), each scrolling on its own. Narrower:
// a bar of question chips over the preview, and an Edit button that opens the panel in a
// bottom sheet (two columns on tablets, with the lists; one on phones).
export function BuildTab(props: Props) {
  const wide = useWide();
  const { draft, edit, selected, onSelect, problems } = props;
  const lists = (
    <>
      <QuestionList
        draft={draft}
        edit={edit}
        selected={selected}
        onSelect={onSelect}
        problems={problems}
      />
      <EndingList draft={draft} edit={edit} selected={selected} onSelect={onSelect} />
    </>
  );
  const panel = (
    <SidePanel
      draft={draft}
      edit={edit}
      selected={selected}
      plan={props.plan}
      onLogic={props.onLogic}
    />
  );
  const preview = (
    <Preview draft={draft} edit={edit} selected={selected} onSelect={onSelect} url={props.url} />
  );

  if (wide) {
    return (
      <div className="grid h-full grid-cols-[264px_minmax(0,1fr)_340px]">
        <section
          aria-label="Questions"
          className="grid grid-cols-[minmax(0,1fr)] content-start gap-6 overflow-y-auto border-r border-border bg-card p-3"
        >
          {lists}
          <Problems draft={draft} problems={problems} onSelect={props.onPlace} />
        </section>
        <section aria-label="Preview" className="min-h-0 bg-tool-muted">
          {preview}
        </section>
        <section
          aria-label="Settings"
          className="overflow-y-auto border-l border-border bg-card p-4"
        >
          {panel}
        </section>
      </div>
    );
  }
  return <NarrowBuild {...props} lists={lists} panel={panel} preview={preview} />;
}

function NarrowBuild({
  draft,
  edit,
  selected,
  onSelect,
  onPlace,
  problems,
  lists,
  panel,
  preview,
}: Props & { lists: React.ReactNode; panel: React.ReactNode; preview: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const add = useAddQuestion(draft, edit, selected, onSelect);
  const index = draft.questions.findIndex((q) => q.id === selected?.id);
  const ending = (draft.endings ?? []).findIndex((e) => e.id === selected?.id);
  const what = index >= 0 ? `question ${index + 1}` : ending >= 0 ? `ending ${ending + 1}` : "";
  return (
    <div className="grid h-full grid-rows-[auto_minmax(0,1fr)]">
      <nav
        aria-label="Questions"
        className="flex items-center gap-1 overflow-x-auto border-b border-border bg-card px-3 py-2"
      >
        {draft.questions.map((q, i) => {
          const here = selected?.id === q.id;
          return (
            <button
              key={q.id}
              type="button"
              onClick={() => onSelect({ kind: "question", id: q.id })}
              aria-current={here ? "true" : undefined}
              aria-label={`Question ${i + 1}, ${TYPE_NAMES[q.type]}: ${q.label}`}
              className={cn(
                "flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-border px-3 text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring pointer-coarse:h-11",
                here ? "border-tool bg-tool-soft" : "bg-card",
              )}
            >
              <span className="tabular-nums">{i + 1}</span>
              <span className="hidden max-w-32 truncate md:inline">{q.label}</span>
            </button>
          );
        })}
        {(draft.endings ?? []).map((e, i) => (
          <button
            key={e.id}
            type="button"
            onClick={() => onSelect({ kind: "ending", id: e.id })}
            aria-current={selected?.id === e.id ? "true" : undefined}
            aria-label={`Ending ${i + 1}: ${e.title}`}
            className={cn(
              "flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-border px-3 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring pointer-coarse:h-11",
              selected?.id === e.id ? "border-tool bg-tool-soft" : "bg-card",
            )}
          >
            <FlagIcon aria-hidden className="size-3.5" />
            <span className="hidden max-w-24 truncate md:inline">{e.title}</span>
          </button>
        ))}
        <AddQuestion
          compact
          onAdd={add}
          disabled={draft.questions.length >= FORM_LIMITS.questions}
        />
      </nav>
      <section aria-label="Preview" className="relative min-h-0 bg-tool-muted">
        {problems.length > 0 ? (
          <div className="px-4 pt-3">
            <Problems draft={draft} problems={problems} onSelect={onPlace} />
          </div>
        ) : null}
        {preview}
        <Button
          size="lg"
          className="fixed inset-x-4 bottom-4 z-20 shadow-lift sm:inset-x-auto sm:right-6"
          onClick={() => setOpen(true)}
        >
          <PencilIcon aria-hidden /> {what ? `Edit ${what}` : "Edit"}
        </Button>
      </section>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="bottom" className="max-h-[85dvh] overflow-y-auto p-4" data-tool="forms">
          <SheetHeader className="p-0">
            <SheetTitle>{what ? `Edit ${what}` : "Edit"}</SheetTitle>
            <SheetDescription className="sr-only">
              Settings for the selected question or ending.
            </SheetDescription>
          </SheetHeader>
          <div className="grid gap-6 md:grid-cols-[264px_minmax(0,1fr)]">
            <div className="hidden grid-cols-[minmax(0,1fr)] content-start gap-6 md:grid">
              {lists}
            </div>
            {panel}
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
