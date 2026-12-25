"use client";

// The public form renderer (ARCHITECTURE.md: ui holds it; Phase 3 slice 3). It walks the
// logic with core's walk() on every change, the same walk the server repeats on submit,
// and shows the path one page at a time: everything (single), one question (steps) or one
// section (sections). Client code: no module here may build Zod schemas
// (form-imports.test.ts checks).
//
// Builder refresh (DECISIONS 2026-12-12): the form's display settings (progress bar,
// auto-advance, corner arrows, per-question button labels), answers prefilled from the link,
// a richer ending screen, and `editing`: the builder's preview, the same component with
// titles edited in place and the selected question or ending brought into view.
//
// Owner's builder mockups (docs/design/ui-refresh): the form fills a white stage, one
// question column centred, "OK" to move on, joined arrows and "Made with papertwig" at the
// bottom. The step counter is read out but not shown; the builder shows it above the stage.

import { Progress } from "@base-ui/react/progress";
import type { FormDefinition } from "@papertwig/core";
import { settingsOf } from "@papertwig/core/form-access";
import { validAnswers } from "@papertwig/core/form-check";
import { clampPage, pageProblems, pagesOf, progress } from "@papertwig/core/form-flow";
import { walk } from "@papertwig/core/form-logic";
import { recall } from "@papertwig/core/form-recall";
import { FORM_LIMITS, jsonBytes } from "@papertwig/core/form-rules";
import { Button } from "@papertwig/ui/components/button";
import { cn } from "@papertwig/ui/lib/utils";
import { ArrowLeftIcon, CheckIcon } from "lucide-react";
import {
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { arrowStep } from "./arrow-keys";
import { CornerArrows } from "./corner-arrows";
import { EndingScreen } from "./ending-screen";
import { QuestionField } from "./question";
import { column, FormLogo, indent, StageFoot, stage } from "./stage";
import { ThemeProvider } from "./theme";
import { themeStyle } from "./theme-style";
import type { FormProgress, Submit, SubmitResult, Upload } from "./types";

export { MadeWith } from "./stage";
export type { FormProgress, Submit, SubmitResult, Upload, UploadResult } from "./types";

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
  /** Starting answers: the page reads them from the link with core's prefillFromLink. */
  initial?: Record<string, unknown>;
  /** The form's public address, for an ending's share buttons. */
  shareUrl?: string;
  /**
   * The badge's link on a public form (Phase 5 slice 2); unset, it is plain text. The form's
   * own settings say whether it shows (pass the definition through withPlan first).
   */
  badgeHref?: string;
  /** The builder's preview. Answers typed here go to onSubmit, which never stores them. */
  editing?: Editing;
  /**
   * Form analytics (Phase 5 slice 7): only the live page passes it, so the builder's
   * preview never reports anything. Never called while editing.
   */
  onProgress?: (event: FormProgress) => void;
};

export type Editing = {
  /** The question or ending selected in the builder, brought into view. */
  selected: string | null;
  onSelect: (id: string) => void;
  onQuestion: (id: string, patch: { label?: string; help?: string }) => void;
  onEnding: (id: string, patch: { title?: string; body?: string }) => void;
};

/** In steps, choosing one of these moves on by itself when auto-advance is on. */
const ONE_TAP = new Set(["single_choice", "dropdown", "rating", "opinion_scale", "nps"]);
const ADVANCE_MS = 350;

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
  initial,
  shareUrl,
  badgeHref,
  editing,
  onProgress,
}: Props) {
  const settings = settingsOf(def);
  const theme = useMemo(() => themeStyle(def), [def]);
  const logoId = settings.theme.logoId;
  const logo = logoId && imageUrl ? imageUrl(logoId) : null;
  const [raw, setRaw] = useState<Record<string, unknown>>(() => initial ?? {});
  const [page, setPage] = useState(0);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState("");
  const [status, setStatus] = useState<"filling" | "sending" | "sent">("filling");
  const pageRef = useRef<HTMLDivElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const advance = useRef<ReturnType<typeof setTimeout>>(undefined);
  const moved = useRef(false);
  // Until React runs, Enter or Submit would make the browser reload the page and lose
  // what the visitor typed. A disabled submit button blocks that (implicit submission).
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);

  const links = useMemo(() => hidden ?? {}, [hidden]);
  const route = useMemo(() => walk(def, validAnswers(def, raw), links), [def, raw, links]);
  const pages = useMemo(() => pagesOf(def, route), [def, route]);
  const index = clampPage(page, pages);
  const last = index >= pages.length - 1;
  const paged = def.layout !== "single";
  const lastNow = useRef(last);
  useEffect(() => {
    lastNow.current = last;
  }, [last]);

  // Editing: the selected question's page; one the answers so far skip is shown alone.
  const selected = editing?.selected ?? null;
  const selectedPage = selected
    ? pages.findIndex((p) => p.questions.some((q) => q.id === selected))
    : -1;
  const skipped =
    selected && selectedPage < 0 ? def.questions.find((q) => q.id === selected) : undefined;
  const current = skipped ? { section: null, questions: [skipped] } : pages[index];
  const selectedEnding = selected ? def.endings?.find((e) => e.id === selected) : undefined;
  // biome-ignore lint/correctness/useExhaustiveDependencies: follows the builder's selection
  useEffect(() => {
    if (!selected) return;
    if (selectedPage >= 0 && selectedPage !== index) setPage(selectedPage);
    if (status === "sent" && !selectedEnding) setStatus("filling");
    requestAnimationFrame(() =>
      document
        .getElementById(`q-${selected}`)
        ?.scrollIntoView({ block: "nearest", behavior: "smooth" }),
    );
  }, [selected]);
  useEffect(() => () => clearTimeout(advance.current), []);

  // Analytics: each question reported once as seen and once as passed, and one start.
  const report = onProgress && !editing ? onProgress : undefined;
  const reported = useRef({ start: false, seen: new Set<string>(), passed: new Set<string>() });
  const reportQuestions = (kind: "seen" | "passed", ids: readonly string[]) => {
    const done = reported.current[kind];
    const fresh = ids.filter((id) => !done.has(id));
    if (!report || fresh.length === 0) return;
    for (const id of fresh) done.add(id);
    report({ kind, questions: fresh });
  };
  const onScreen =
    status === "filling" ? (current?.questions.map((q) => q.id).join(" ") ?? "") : "";
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the questions shown change
  useEffect(() => {
    if (onScreen) reportQuestions("seen", onScreen.split(" "));
  }, [onScreen]);

  // After Next or Back, put focus on the new page's first control (not on first render).
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the page changes
  useEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    pageRef.current?.querySelector<HTMLElement>(FOCUSABLE)?.focus();
  }, [index]);

  const setAnswer = (id: string, value: unknown) => {
    setRaw((r) => ({ ...r, [id]: value }));
    if (report && !reported.current.start) {
      reported.current.start = true;
      report({ kind: "start" });
    }
    // A fixed answer clears its message; new messages wait for Next or Submit.
    setErrors(({ [id]: _, ...rest }) => rest);
    const q = current?.questions.find((x) => x.id === id);
    const oneTap = q && (ONE_TAP.has(q.type) || (q.type === "picture_choice" && !q.multiple));
    if (settings.autoAdvance && def.layout === "steps" && oneTap && value != null) {
      clearTimeout(advance.current);
      advance.current = setTimeout(() => {
        if (!lastNow.current) formRef.current?.requestSubmit();
      }, ADVANCE_MS);
    }
  };

  const go = (to: number) => {
    clearTimeout(advance.current);
    moved.current = true;
    setErrors({});
    setPage(to);
    // The builder's list and settings follow the preview to its new page.
    const first = pages[to]?.questions[0];
    if (editing && first) editing.onSelect(first.id);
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
    reportQuestions("passed", current?.questions.map((q) => q.id) ?? []);
    if (!last) return go(index + 1);
    if (jsonBytes(route.answers) > FORM_LIMITS.answerBytes)
      return setFailure("Your answers are too long to send. Shorten one and try again.");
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

  // Arrow keys (arrow-keys.ts). The builder moves its selection along the list, answers
  // unchecked; a visitor goes on as OK does, but never submits, or goes back.
  const onArrow = (e: KeyboardEvent<HTMLFormElement>, t: HTMLElement) => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const by = arrowStep(e.key, t);
    if (by === 0) return;
    if (editing) {
      const from = selected ?? current?.questions[0]?.id;
      const to = def.questions[def.questions.findIndex((q) => q.id === from) + by];
      if (!to) return;
      e.preventDefault();
      editing.onSelect(to.id);
      // The focused field may leave with its page: keep the keys coming to the form.
      e.currentTarget.focus({ preventScroll: true });
      return;
    }
    if (!paged || status !== "filling" || (by < 0 ? index === 0 : last)) return;
    e.preventDefault();
    if (by < 0) go(index - 1);
    else e.currentTarget.requestSubmit();
  };

  // Steps and sections: Enter continues (DESIGN.md). Ctrl or Cmd+Enter in long text.
  const onKeyDown = (e: KeyboardEvent<HTMLFormElement>) => {
    if (e.nativeEvent.isComposing) return;
    const t = e.target as HTMLElement;
    // Portaled popups (select lists, the calendar) are not inside the form element. Base UI
    // radios cancel Enter themselves, so a cancelled event still counts here.
    if (!e.currentTarget.contains(t)) return;
    if (e.key !== "Enter") return onArrow(e, t);
    if (!paged || e.shiftKey) return;
    if (t.tagName === "TEXTAREA" && !(e.metaKey || e.ctrlKey)) return;
    const role = t.getAttribute("role");
    if (t.tagName === "BUTTON" && role !== "radio" && role !== "checkbox") return;
    if (role === "combobox" || role === "option") return;
    e.preventDefault();
    e.currentTarget.requestSubmit();
  };

  if (status === "sent" || selectedEnding) {
    const ending = selectedEnding ?? def.endings?.find((x) => x.id === route.ending);
    const text = (t: string) => (editing ? t : recall(t, def, route));
    return (
      <ThemeProvider value={theme}>
        <EndingScreen
          style={theme}
          logo={logo}
          ending={ending}
          title={ending ? text(ending.title) : "Thank you"}
          body={
            ending?.body ? text(ending.body) : editing && ending ? "" : "Your answers were sent."
          }
          imageUrl={imageUrl}
          shareUrl={shareUrl}
          badgeHref={badgeHref}
          badge={settings.badge}
          privacyUrl={settings.privacyUrl}
          onEdit={editing && ending ? (patch) => editing.onEnding(ending.id, patch) : undefined}
        />
      </ThemeProvider>
    );
  }

  const section = current?.section
    ? def.sections?.find((s) => s.id === current.section)
    : undefined;
  const errorCount = Object.keys(errors).length;
  // A one-question page may name its own button (steps); otherwise Next or Submit.
  const label =
    def.layout === "steps" && current?.questions.length === 1 ? current.questions[0]?.button : "";
  const arrows = paged && settings.arrows && pages.length > 1 && !skipped;
  const several = (current?.questions.length ?? 0) > 1;

  return (
    <ThemeProvider value={theme}>
      <form
        ref={formRef}
        style={theme}
        // A click on the stage focuses the form, so the arrow keys reach it. Not a tab stop.
        tabIndex={-1}
        noValidate
        onSubmit={next}
        onKeyDown={onKeyDown}
        data-ready={ready || undefined}
        className={cn(stage, "outline-none")}
      >
        {paged && settings.progressBar && pages.length > 1 && !skipped ? (
          <Progress.Root value={Math.round(progress(index, pages) * 100)} className="shrink-0">
            <Progress.Label className="sr-only">
              {def.layout === "steps" ? "Question" : "Page"} {index + 1} of {pages.length}
            </Progress.Label>
            <Progress.Track className="block h-1 bg-foreground/7">
              <Progress.Indicator className="block h-full bg-foreground transition-all motion-reduce:transition-none" />
            </Progress.Track>
          </Progress.Root>
        ) : null}
        <FormLogo src={logo} />
        <div className="flex flex-1 px-6 py-10 @xl:px-16 @xl:py-14">
          <div ref={pageRef} className={cn(column, "grid gap-10")}>
            {skipped ? (
              <p className="rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground @xl:ml-[2.875rem]">
                The answers so far skip this question. Visitors see it only on a path that reaches
                it.
              </p>
            ) : null}
            {section ? (
              <header className={cn("grid gap-2", indent)}>
                <h2 className="text-[1.375rem] font-semibold tracking-[-0.015em] @xl:text-[1.75rem]">
                  {section.title}
                </h2>
                {section.description ? (
                  <p className="whitespace-pre-line text-muted-foreground">{section.description}</p>
                ) : null}
              </header>
            ) : null}
            {(current?.questions ?? []).map((q) => (
              <QuestionField
                key={q.id}
                question={q}
                number={def.questions.indexOf(q) + 1}
                label={editing ? q.label : recall(q.label, def, route)}
                help={editing ? q.help : q.help ? recall(q.help, def, route) : undefined}
                error={errors[q.id]}
                value={raw[q.id]}
                onChange={(v) => setAnswer(q.id, v)}
                upload={upload}
                imageUrl={imageUrl}
                editing={
                  editing && {
                    selected: several && editing.selected === q.id,
                    onSelect: () => editing.onSelect(q.id),
                    onEdit: (patch) => editing.onQuestion(q.id, patch),
                  }
                }
              />
            ))}
            {last && beforeSubmit ? <div className={indent}>{beforeSubmit}</div> : null}
            <div className={cn("-mt-4 grid gap-3", indent)}>
              <p role="alert" className="text-sm font-medium text-destructive empty:hidden">
                {failure ||
                  (errorCount > 0
                    ? `${errorCount === 1 ? "One answer needs" : `${errorCount} answers need`} attention.`
                    : "")}
              </p>
              <div className="flex items-center gap-3">
                {paged && index > 0 && !arrows ? (
                  <Button
                    type="button"
                    variant="outline"
                    className="h-11 rounded-lg px-4 text-[0.9375rem] @xl:h-10"
                    onClick={() => go(index - 1)}
                  >
                    <ArrowLeftIcon aria-hidden /> Back
                  </Button>
                ) : null}
                <Button
                  type="submit"
                  disabled={!ready || status === "sending"}
                  className="h-11 flex-1 gap-2 rounded-lg px-[18px] text-[0.9375rem] font-semibold @xl:h-10 @xl:flex-none"
                >
                  {status === "sending" ? "Sending…" : label || (last ? "Submit" : "OK")}
                  {status !== "sending" && !last ? (
                    <CheckIcon aria-hidden className="size-4" strokeWidth={2.4} />
                  ) : null}
                </Button>
                {paged && !last ? (
                  <span className="hidden text-xs text-muted-foreground @xl:inline">
                    press <b className="font-semibold">Enter ↵</b>
                  </span>
                ) : null}
              </div>
            </div>
          </div>
        </div>
        <div className="flex shrink-0 items-end justify-between gap-3 px-4 pb-4 @xl:px-6 @xl:pb-5">
          <StageFoot
            badge={settings.badge}
            badgeHref={badgeHref}
            privacyUrl={settings.privacyUrl}
          />
          {arrows ? (
            <CornerArrows
              atStart={index === 0}
              last={last}
              disabled={!ready || status === "sending"}
              onBack={() => go(index - 1)}
            />
          ) : null}
        </div>
      </form>
    </ThemeProvider>
  );
}
