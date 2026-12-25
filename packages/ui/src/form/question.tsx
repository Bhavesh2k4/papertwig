"use client";

import type { Question } from "@papertwig/core";
import { Skeleton } from "@papertwig/ui/components/skeleton";
import { cn } from "@papertwig/ui/lib/utils";
import { ArrowRightIcon } from "lucide-react";
import { lazy, type ReactNode, Suspense } from "react";
import {
  Dropdown,
  MultipleChoice,
  PictureChoice,
  SingleChoice,
  TestimonialConsent,
} from "./choice-questions";
import { Matrix, Ranking } from "./grid-questions";
import { InlineText } from "./inline-text";
import { Address, Contact } from "./parts-questions";
import { Nps, OpinionScale, Rating, SliderQuestion } from "./scale-questions";
import { heading as headingLook } from "./stage";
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
    case "testimonial_consent":
      return <TestimonialConsent {...p} question={q} />;
  }
}

/** The builder's preview: the title and description are edited in place. */
export type QuestionEditing = {
  selected: boolean;
  onSelect: () => void;
  onEdit: (patch: { label?: string; help?: string }) => void;
};

// Owner's builder mockups: "2 →" beside a 28px title on a wide stage, above a 22px one on a
// phone; the help text under it; the answer 32px below.
const title = `${headingLook} text-[calc(1.375rem*var(--text-scale,1))] leading-tight font-medium tracking-[-0.015em] @xl:text-[calc(1.75rem*var(--text-scale,1))] centred:text-center`;
const helpText =
  "mt-2 text-[calc(0.9375rem*var(--text-scale,1))] text-muted-foreground @xl:text-[calc(1.0625rem*var(--text-scale,1))] centred:text-center";
const answer = "mt-5 text-answer @xl:mt-8 centred:*:mx-auto";

export function QuestionField({
  label,
  help,
  error,
  after,
  editing,
  number,
  ...props
}: Omit<QuestionProps, "inputId" | "labelId" | "describedBy" | "invalid"> & {
  /** The question's place in the form, shown before its title. */
  number: number;
  /** Label and help with answers recalled (as typed while editing): plain text. */
  label: string;
  help: string | undefined;
  error: string | undefined;
  /** Under the answer: an email's suggested fix or code. */
  after?: ReactNode;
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
  const control = (
    <>
      <div className={answer}>
        <Suspense fallback={<Skeleton className="h-11 w-full max-w-md rounded-lg" />}>
          <Control
            {...props}
            inputId={ids.input}
            labelId={ids.label}
            describedBy={describedBy}
            invalid={error !== undefined}
          />
        </Suspense>
      </div>
      {error ? (
        <p id={ids.error} className="mt-3 text-sm font-medium text-destructive centred:text-center">
          {error}
        </p>
      ) : null}
      {after}
    </>
  );
  const body = editing ? (
    <>
      <div
        id={ids.label}
        className={cn("flex min-w-0 items-baseline centred:justify-center", title)}
      >
        <InlineText
          label="Question title"
          value={label}
          placeholder="Type a question"
          onChange={(v) => editing.onEdit({ label: v })}
          className={cn(title, "min-w-0 supports-[field-sizing:content]:w-auto")}
        />
        {required}
      </div>
      {help !== undefined ? (
        <InlineText
          label="Question description"
          multiline
          value={help}
          placeholder="Description (optional)"
          onChange={(v) => editing.onEdit({ help: v })}
          className={helpText}
        />
      ) : null}
      {control}
    </>
  ) : (
    <>
      {single ? (
        <label id={ids.label} htmlFor={ids.input} className={cn("block", title)}>
          {heading}
        </label>
      ) : (
        <p id={ids.label} className={title}>
          {heading}
        </p>
      )}
      {help ? (
        <p id={ids.help} className={cn("whitespace-pre-line", helpText)}>
          {help}
        </p>
      ) : null}
      {control}
    </>
  );
  const inner = (
    <div className="flex flex-col gap-1.5 @xl:flex-row @xl:items-baseline @xl:gap-2.5 centred:flex-col centred:items-stretch">
      <span
        aria-hidden
        className="inline-flex shrink-0 items-center gap-1 text-[0.8125rem] font-semibold text-question @xl:w-9 @xl:justify-end @xl:text-sm centred:w-full centred:justify-center"
      >
        {number}
        <ArrowRightIcon className="size-3" strokeWidth={2.4} />
      </span>
      <div className="min-w-0 flex-1">{body}</div>
    </div>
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
      "-mx-3 rounded-xl px-3 py-2 ring-1 ring-transparent transition-shadow data-selected:ring-2 data-selected:ring-foreground/15",
  );
  return single ? (
    <div id={base} data-question={q.id} className={frame} {...select}>
      {inner}
    </div>
  ) : (
    <fieldset
      id={base}
      data-question={q.id}
      aria-labelledby={ids.label}
      aria-describedby={describedBy}
      className={cn("m-0 min-w-0 border-0 p-0", frame)}
      {...select}
    >
      {inner}
    </fieldset>
  );
}
