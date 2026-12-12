"use client";

// The form builder (Phase 3 slice 4; DESIGN.md: three panes, tabs on mobile). Client code:
// it uses core's Zod-free modules (form-edit, form-graph, form-rules); the server checks
// every save with FormDraft and returns the problems that would stop a publish.

import type { FormDefinition, FormProblem } from "@papertwig/core";
import { Button } from "@papertwig/ui/components/button";
import { cn } from "@papertwig/ui/lib/utils";
import { ArrowLeftIcon } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useCallback, useMemo, useRef, useState } from "react";
import { publishFormAction, saveDraftAction } from "../../actions";
import { FilesProvider } from "./files";
import { FormSettings } from "./form-settings";
import { LogicMapButton } from "./logic-map-button";
import { Preview } from "./preview";
import { Problems } from "./problems";
import { type Live, LiveStatus, PublishButton } from "./publish";
import { QuestionList } from "./question-list";
import { QuestionSettings } from "./question-settings";
import { SaveIndicator } from "./save-indicator";
import { useAutosave } from "./use-autosave";

export type Doc = { name: string; draft: FormDefinition };
export type Edit = (fn: (draft: FormDefinition) => FormDefinition) => void;

type Pane = "questions" | "preview" | "settings";
const PANES: { pane: Pane; label: string }[] = [
  { pane: "questions", label: "Questions" },
  { pane: "preview", label: "Preview" },
  { pane: "settings", label: "Settings" },
];

// On wide screens the questions and the preview stay in view (below the dashboard's 4rem
// bar) while long settings scroll, and scroll on their own when they are long.
const STICKY = "lg:sticky lg:top-20 lg:max-h-[calc(100dvh-6rem)] lg:overflow-y-auto lg:p-1";

const narrow = () => window.matchMedia("(max-width: 1023px)").matches;

export function Builder({
  id,
  initial,
  url,
  filesOrigin,
  published,
  problems: initialProblems,
  nav,
}: {
  id: string;
  initial: Doc & { revision: number };
  /** The form's public address (it 404s until published). */
  url: string;
  /** Where the form's pictures are served: its project's pages host. */
  filesOrigin: string;
  published: Live;
  problems: FormProblem[];
  /** Links to the form's other pages (its responses). */
  nav?: ReactNode;
}) {
  const [doc, setDoc] = useState<Doc>({ name: initial.name, draft: initial.draft });
  const current = useRef(doc);
  const [selected, setSelected] = useState<string | null>(initial.draft.questions[0]?.id ?? null);
  const [view, setView] = useState<"question" | "form">("question");
  const [pane, setPane] = useState<Pane>("questions");
  const { status, problems, change, savedRevision } = useAutosave(
    id,
    initial.revision,
    saveDraftAction,
  );
  const [live, setLive] = useState<Live>(published);
  // Problems only the publish check finds (an empty form, a file over the plan); cleared
  // by the next edit, which the next save checks again.
  const [refused, setRefused] = useState<FormProblem[] | null>(null);
  const shown = refused ?? problems ?? initialProblems;

  const commit = useCallback(
    (next: Doc) => {
      if (next === current.current) return;
      current.current = next;
      setDoc(next);
      change(next);
      setRefused(null);
      setLive((l) => (l ? { ...l, upToDate: false } : l));
    },
    [change],
  );
  const edit: Edit = useCallback(
    (fn) => {
      const draft = fn(current.current.draft);
      if (draft !== current.current.draft) commit({ ...current.current, draft });
    },
    [commit],
  );
  const rename = useCallback((name: string) => commit({ ...current.current, name }), [commit]);

  const select = (questionId: string | null) => {
    setSelected(questionId);
    setView(questionId ? "question" : "form");
    if (narrow()) setPane("settings");
  };

  const question = doc.draft.questions.find((q) => q.id === selected);
  const files = useMemo(() => ({ formId: id, filesOrigin }), [id, filesOrigin]);

  return (
    <FilesProvider value={files}>
      <header className="grid gap-3">
        <Link
          href="/dashboard/forms"
          className="inline-flex w-fit items-center gap-1 text-sm text-muted-foreground underline-offset-4 hover:underline"
        >
          <ArrowLeftIcon aria-hidden className="size-4" /> All forms
        </Link>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="grid min-w-0 gap-0.5">
            <h1 className="truncate font-display text-title font-extrabold">{doc.name}</h1>
            <LiveStatus url={url} live={live} />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <SaveIndicator status={status} />
            <LogicMapButton draft={doc.draft} />
            <PublishButton
              id={id}
              ready={status.state === "saved" && shown.length === 0}
              revision={savedRevision}
              live={live}
              publish={publishFormAction}
              onPublished={(number) => setLive({ number, upToDate: true })}
              onProblems={setRefused}
            />
          </div>
        </div>
        {nav}
      </header>

      <nav
        aria-label="Builder panes"
        className="flex gap-0.5 rounded-[9px] border border-border bg-card p-[3px] lg:hidden"
      >
        {PANES.map((p) => (
          <Button
            key={p.pane}
            variant={pane === p.pane ? "secondary" : "ghost"}
            size="sm"
            className="flex-1"
            aria-pressed={pane === p.pane}
            onClick={() => setPane(p.pane)}
          >
            {p.label}
          </Button>
        ))}
      </nav>

      <div className="grid gap-6 lg:grid-cols-[17rem_minmax(0,1fr)_20rem] lg:items-start">
        <section
          aria-label="Questions"
          className={cn("grid min-w-0 gap-4", STICKY, pane !== "questions" && "max-lg:hidden")}
        >
          <QuestionList
            draft={doc.draft}
            edit={edit}
            selected={selected}
            onSelect={select}
            problems={shown}
          />
          <Problems draft={doc.draft} problems={shown} onSelect={select} />
        </section>

        <section
          aria-label="Preview"
          className={cn("min-w-0", STICKY, pane !== "preview" && "max-lg:hidden")}
        >
          <Preview draft={doc.draft} />
        </section>

        <section
          aria-label="Settings"
          className={cn("grid min-w-0 gap-4", pane !== "settings" && "max-lg:hidden")}
        >
          <div className="flex gap-0.5 rounded-[9px] border border-border bg-card p-[3px]">
            <Button
              variant={view === "question" ? "secondary" : "ghost"}
              size="sm"
              className="flex-1"
              aria-pressed={view === "question"}
              onClick={() => setView("question")}
            >
              Question
            </Button>
            <Button
              variant={view === "form" ? "secondary" : "ghost"}
              size="sm"
              className="flex-1"
              aria-pressed={view === "form"}
              onClick={() => setView("form")}
            >
              Form
            </Button>
          </div>
          {view === "form" ? (
            <FormSettings name={doc.name} onRename={rename} draft={doc.draft} edit={edit} />
          ) : question ? (
            <QuestionSettings key={question.id} draft={doc.draft} question={question} edit={edit} />
          ) : (
            <p className="text-sm text-muted-foreground">
              Pick a question to edit it, or add one from the list.
            </p>
          )}
        </section>
      </div>
    </FilesProvider>
  );
}
