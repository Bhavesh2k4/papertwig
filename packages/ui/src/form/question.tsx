"use client";

import type { Question } from "@papertwig/core";
import { Skeleton } from "@papertwig/ui/components/skeleton";
import { cn } from "@papertwig/ui/lib/utils";
import { lazy, Suspense } from "react";
import { Dropdown, MultipleChoice, PictureChoice, SingleChoice } from "./choice-questions";
import { Matrix, Ranking } from "./grid-questions";
import { InlineText } from "./inline-text";
import { Address, Contact } from "./parts-questions";
import { Nps, OpinionScale, Rating, SliderQuestion } from "./scale-questions";
import { LongText, NumberQuestion, ShortText } from "./text-questions";
import type { QuestionProps } from "./types";

// Heavy types load only when a form uses them (ARCHITECTURE.md, performance budgets).
const DateQuestion = lazy(() => import("./date-question"));
const PhoneQuestion = lazy(() => import("./phone-question"));
const SignatureQuestion = lazy(() => import("./signature-question"));
const FileQuestion = lazy(() => import("./file-question"));

/** Types whose control is one element a <label> can point at; the rest are named groups. */
const SINGLE_CONTROL = new Set<Question["type"]>([
  "short_text",
  "long_text",
  "email",
  "number",
  "phone",
  "date",
  "dropdown",
  "file_upload",
]);

function Control({ question: q, ...p }: QuestionProps) {
  // Each case narrows q; the other props are the same for every type.
  switch (q.type) {
    case "short_text":
    case "email":
      return <ShortText {...p} question={q} />;
    case "long_text":
      return <LongText {...p} question={q} />;
    case "number":
      return <NumberQuestion {...p} question={q} />;
    case "single_choice":
      return <SingleChoice {...p} question={q} />;
    case "multiple_choice":
      return <MultipleChoice {...p} question={q} />;
    case "dropdown":
      return <Dropdown {...p} question={q} />;
    case "picture_choice":
      return <PictureChoice {...p} question={q} />;
    case "rating":
      return <Rating {...p} question={q} />;
    case "opinion_scale":
      return <OpinionScale {...p} question={q} />;
    case "nps":
      return <Nps {...p} question={q} />;
    case "slider":
      return <SliderQuestion {...p} question={q} />;
    case "address":
      return <Address {...p} question={q} />;
    case "contact":
      return <Contact {...p} question={q} />;
    case "matrix":
      return <Matrix {...p} question={q} />;
    case "ranking":
      return <Ranking {...p} question={q} />;
    case "date":
      return <DateQuestion {...p} question={q} />;
    case "phone":
      return <PhoneQuestion {...p} question={q} />;
    case "signature":
      return <SignatureQuestion {...p} question={q} />;
    case "file_upload":
      return <FileQuestion {...p} question={q} />;
  }
}

/** The builder's preview: the title and description are edited in place. */
export type QuestionEditing = {
  selected: boolean;
  onSelect: () => void;
  onEdit: (patch: { label?: string; help?: string }) => void;
};

export function QuestionField({
  label,
  help,
  error,
  editing,
  ...props
}: Omit<QuestionProps, "inputId" | "labelId" | "describedBy" | "invalid"> & {
  /** Label and help with answers recalled (as typed while editing): plain text. */
  label: string;
  help: string | undefined;
  error: string | undefined;
  editing?: QuestionEditing;
}) {
  const q = props.question;
  const base = `q-${q.id}`;
  const ids = {
    input: `${base}-input`,
    label: `${base}-label`,
    help: `${base}-help`,
    error: `${base}-error`,
  };
  const describedBy =
    [help ? ids.help : null, error ? ids.error : null].filter(Boolean).join(" ") || undefined;
  // While editing, the title is an input, so nothing else may be its <label>.
  const single = SINGLE_CONTROL.has(q.type) && !editing;
  const required = q.required ? (
    <span className="ml-1 text-destructive" aria-hidden>
      *
    </span>
  ) : null;
  const heading = (
    <>
      {label}
      {required}
      {q.required ? <span className="sr-only"> (required)</span> : null}
    </>
  );
  const inner = editing ? (
    <>
      <div id={ids.label} className="flex items-baseline">
        <InlineText
          label="Question title"
          value={label}
          placeholder="Type a question"
          onChange={(v) => editing.onEdit({ label: v })}
          className="text-lg font-semibold"
        />
        {required}
      </div>
      <InlineText
        label="Question description"
        multiline
        value={help ?? ""}
        placeholder="Description (optional)"
        onChange={(v) => editing.onEdit({ help: v })}
        className="-mt-2 text-muted-foreground"
      />
      <Suspense fallback={<Skeleton className="h-11 w-full max-w-md rounded-full" />}>
        <Control
          {...props}
          inputId={ids.input}
          labelId={ids.label}
          describedBy={describedBy}
          invalid={error !== undefined}
        />
      </Suspense>
      {error ? (
        <p id={ids.error} className="text-sm font-medium text-destructive">
          {error}
        </p>
      ) : null}
    </>
  ) : (
    <>
      {single ? (
        <label id={ids.label} htmlFor={ids.input} className="text-lg font-semibold">
          {heading}
        </label>
      ) : (
        <p id={ids.label} className="text-lg font-semibold">
          {heading}
        </p>
      )}
      {help ? (
        <p id={ids.help} className="-mt-1 whitespace-pre-line text-muted-foreground">
          {help}
        </p>
      ) : null}
      <Suspense fallback={<Skeleton className="h-11 w-full max-w-md rounded-full" />}>
        <Control
          {...props}
          inputId={ids.input}
          labelId={ids.label}
          describedBy={describedBy}
          invalid={error !== undefined}
        />
      </Suspense>
      {error ? (
        <p id={ids.error} className="text-sm font-medium text-destructive">
          {error}
        </p>
      ) : null}
    </>
  );
  // While editing, focusing anything in a question selects it in the builder.
  const select = editing
    ? {
        onFocusCapture: editing.onSelect,
        onPointerDown: editing.onSelect,
        "data-selected": editing.selected || undefined,
      }
    : {};
  const frame = cn(
    editing &&
      "-mx-3 rounded-xl px-3 py-2 ring-1 ring-transparent transition-shadow hover:ring-border data-selected:ring-2 data-selected:ring-tool",
  );
  return single ? (
    <div id={base} data-question={q.id} className={cn("grid gap-3", frame)} {...select}>
      {inner}
    </div>
  ) : (
    <fieldset
      id={base}
      data-question={q.id}
      aria-labelledby={ids.label}
      aria-describedby={describedBy}
      className={cn("m-0 grid min-w-0 gap-3 border-0 p-0", frame)}
      {...select}
    >
      {inner}
    </fieldset>
  );
}
