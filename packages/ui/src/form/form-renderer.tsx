"use client";

// The public form renderer (ARCHITECTURE.md: ui holds it; Phase 3 slice 3). It walks the
// logic with core's walk() on every change, the same walk the server repeats on submit,
// and shows the path one page at a time: everything (single), one question (steps) or one
// section (sections). Client code: no module here may build Zod schemas
// (form-imports.test.ts checks).

import type { FormDefinition } from "@papertwig/core";
import { validAnswers } from "@papertwig/core/form-check";
import { clampPage, pageProblems, pagesOf, progress } from "@papertwig/core/form-flow";
import { walk } from "@papertwig/core/form-logic";
import { recall } from "@papertwig/core/form-recall";
import { Button } from "@papertwig/ui/components/button";
import { Progress, ProgressLabel } from "@papertwig/ui/components/progress";
import { ArrowLeftIcon } from "lucide-react";
import {
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { QuestionField } from "./question";
import type { Submit, SubmitResult, Upload } from "./types";

export type { Submit, SubmitResult, Upload, UploadResult } from "./types";

type Props = {
  definition: FormDefinition;
  /** Hidden-field values: the page reads them from the link with core's hiddenFromLink. */
  hidden?: Record<string, string>;
  onSubmit: Submit;
  upload?: Upload;
  /** URL of a picture-choice image by upload id (slice 6 serves them from the pages domain). */
  imageUrl?: (imageId: string) => string;
  /** Shown on the last page above the submit button: the live page's bot check. */
  beforeSubmit?: ReactNode;
};

// The first control of a page or question. Base UI radios and checkboxes are spans with a
// role, next to a hidden native input (aria-hidden) that must never take focus.
const FOCUSABLE = [
  'input:not([type="hidden"]):not([disabled]):not([aria-hidden="true"])',
  "textarea",
  '[role="radio"]',
  '[role="checkbox"]',
  "button:not([disabled])",
  '[tabindex="0"]',
].join(", ");

export function FormRenderer({
  definition: def,
  hidden,
  onSubmit,
  upload,
  imageUrl,
  beforeSubmit,
}: Props) {
  const [raw, setRaw] = useState<Record<string, unknown>>({});
  const [page, setPage] = useState(0);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState("");
  const [status, setStatus] = useState<"filling" | "sending" | "sent">("filling");
  const pageRef = useRef<HTMLDivElement>(null);
  const moved = useRef(false);
  // Until React runs, Enter or Submit would make the browser reload the page and lose
  // what the visitor typed. A disabled submit button blocks that (implicit submission).
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);

  const links = useMemo(() => hidden ?? {}, [hidden]);
  const route = useMemo(() => walk(def, validAnswers(def, raw), links), [def, raw, links]);
  const pages = useMemo(() => pagesOf(def, route), [def, route]);
  const index = clampPage(page, pages);
  const current = pages[index];
  const last = index >= pages.length - 1;
  const paged = def.layout !== "single";

  // After Next or Back, put focus on the new page's first control (not on first render).
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the page changes
  useEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    pageRef.current?.querySelector<HTMLElement>(FOCUSABLE)?.focus();
  }, [index]);

  const setAnswer = (id: string, value: unknown) => {
    setRaw((r) => ({ ...r, [id]: value }));
    // A fixed answer clears its message; new messages wait for Next or Submit.
    setErrors(({ [id]: _, ...rest }) => rest);
  };

  const go = (to: number) => {
    moved.current = true;
    setErrors({});
    setPage(to);
  };

  const showProblems = (problems: Record<string, string>) => {
    setErrors(problems);
    const first = Object.keys(problems)[0];
    if (first)
      document.getElementById(`q-${first}`)?.querySelector<HTMLElement>(FOCUSABLE)?.focus();
  };

  const next = async (e: FormEvent) => {
    e.preventDefault();
    if (status !== "filling") return;
    const problems = pageProblems(current, raw);
    if (Object.keys(problems).length > 0) return showProblems(problems);
    if (!last) return go(index + 1);
    setStatus("sending");
    setFailure("");
    const result: SubmitResult = await onSubmit({
      answers: route.answers,
      hidden: route.hidden,
    }).catch(() => ({
      ok: false as const,
      message: "Your answers could not be sent. Check your connection and try again.",
    }));
    if (result.ok) {
      setStatus("sent");
      return;
    }
    setStatus("filling");
    setFailure(result.message);
    if (result.problems) {
      const at = pages.findIndex((p) => p.questions.some((q) => result.problems?.[q.id]));
      if (at >= 0 && at !== index) go(at);
      setErrors(result.problems);
    }
  };

  // Steps and sections: Enter continues (DESIGN.md). Ctrl or Cmd+Enter in long text.
  const onKeyDown = (e: KeyboardEvent<HTMLFormElement>) => {
    if (!paged || e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
    const t = e.target as HTMLElement;
    // Portaled popups (select lists, the calendar) are not inside the form element. Base UI
    // radios cancel Enter themselves, so a cancelled event still counts here.
    if (!e.currentTarget.contains(t)) return;
    if (t.tagName === "TEXTAREA" && !(e.metaKey || e.ctrlKey)) return;
    const role = t.getAttribute("role");
    if (t.tagName === "BUTTON" && role !== "radio" && role !== "checkbox") return;
    if (role === "combobox" || role === "option") return;
    e.preventDefault();
    e.currentTarget.requestSubmit();
  };

  if (status === "sent") {
    const ending = def.endings?.find((x) => x.id === route.ending);
    return (
      <section aria-live="polite" className="grid gap-3 py-8 text-center">
        <h2 className="font-display text-h3 font-extrabold">
          {ending ? recall(ending.title, def, route) : "Thank you"}
        </h2>
        <p className="whitespace-pre-line text-muted-foreground">
          {ending?.body ? recall(ending.body, def, route) : "Your answers were sent."}
        </p>
      </section>
    );
  }

  const section = current?.section
    ? def.sections?.find((s) => s.id === current.section)
    : undefined;
  const errorCount = Object.keys(errors).length;

  return (
    <form
      noValidate
      onSubmit={next}
      onKeyDown={onKeyDown}
      data-ready={ready || undefined}
      className="grid gap-8"
    >
      {paged && pages.length > 1 ? (
        <Progress value={Math.round(progress(index, pages) * 100)} className="gap-2">
          <ProgressLabel className="text-muted-foreground">
            {def.layout === "steps" ? "Question" : "Page"} {index + 1} of {pages.length}
          </ProgressLabel>
        </Progress>
      ) : null}
      <div ref={pageRef} className="grid gap-8">
        {section ? (
          <header className="grid gap-1">
            <h2 className="font-display text-h3 font-extrabold">{section.title}</h2>
            {section.description ? (
              <p className="whitespace-pre-line text-muted-foreground">{section.description}</p>
            ) : null}
          </header>
        ) : null}
        {(current?.questions ?? []).map((q) => (
          <QuestionField
            key={q.id}
            question={q}
            label={recall(q.label, def, route)}
            help={q.help ? recall(q.help, def, route) : undefined}
            error={errors[q.id]}
            value={raw[q.id]}
            onChange={(v) => setAnswer(q.id, v)}
            upload={upload}
            imageUrl={imageUrl}
          />
        ))}
      </div>
      {last ? beforeSubmit : null}
      <p role="alert" className="text-sm font-medium text-destructive empty:hidden">
        {failure ||
          (errorCount > 0
            ? `${errorCount === 1 ? "One answer needs" : `${errorCount} answers need`} attention.`
            : "")}
      </p>
      <div className="flex flex-wrap items-center gap-3">
        {paged && index > 0 ? (
          <Button type="button" variant="outline" size="lg" onClick={() => go(index - 1)}>
            <ArrowLeftIcon aria-hidden /> Back
          </Button>
        ) : null}
        <Button type="submit" size="lg" disabled={!ready || status === "sending"}>
          {status === "sending" ? "Sending…" : last ? "Submit" : "Next"}
        </Button>
        {paged && !last ? (
          <span className="text-sm text-muted-foreground">or press Enter</span>
        ) : null}
      </div>
    </form>
  );
}
