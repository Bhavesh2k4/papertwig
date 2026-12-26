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
import type { FormDefinition, Question } from "@papertwig/core";
import { settingsOf } from "@papertwig/core/form-access";
import { validAnswers } from "@papertwig/core/form-check";
import { clampPage, pageProblems, pagesOf, progress } from "@papertwig/core/form-flow";
import { walk } from "@papertwig/core/form-logic";
import { pictureOf } from "@papertwig/core/form-picture";
import { recall } from "@papertwig/core/form-recall";
import {
  FORM_LIMITS,
  jsonBytes,
  otherText,
  UNCONFIRMED_MESSAGE,
  WELCOME_ID,
} from "@papertwig/core/form-rules";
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
import { click } from "./click";
import { CornerArrows } from "./corner-arrows";
import { EmailCode, EmailGoogle, EmailHint, EmailTypo } from "./email-step";
import { EndingScreen } from "./ending-screen";
import { PageFrame, type PageTools, QuestionPicture } from "./page-picture";
import { QuestionField } from "./question";
import {
  buttonLook,
  column,
  heading,
  indent,
  pageMotion,
  StageFoot,
  stage,
  stageLook,
} from "./stage";
import { ThemeProvider } from "./theme";
import { themeStyle } from "./theme-style";
import type { EmailCodes, FormProgress, SavedAnswers, Submit, SubmitResult, Upload } from "./types";
import { useEmailStep } from "./use-email-step";
import { useLetterKeys } from "./use-letter-keys";
import { useSavedAnswers } from "./use-saved-answers";
import { WelcomeScreen } from "./welcome-screen";

export { click } from "./click";
export type { PageTools } from "./page-picture";
export { Backdrop } from "./page-picture";
export { LogoPicture, MadeWith } from "./stage";
export type {
  EmailCodes,
  FormProgress,
  SavedAnswers,
  Submit,
  SubmitResult,
  Upload,
  UploadResult,
} from "./types";

type Props = {
  definition: FormDefinition;
  /** Hidden-field values: the page reads them from the link with core's hiddenFromLink. */
  hidden?: Record<string, string>;
  onSubmit: Submit;
  upload?: Upload;
  /** URL of a picture-choice image by upload id (slice 6 serves them from the pages domain). */
  imageUrl?: (imageId: string) => string;
  /** Emails the codes an email question may ask for; without it they are not asked for. */
  codes?: EmailCodes;
  /**
   * Shown above the button on the last page, and on one that sends a code: the live page's bot
   * check.
   */
  beforeSubmit?: ReactNode;
  /** Starting answers: the page reads them from the link with core's prefillFromLink. */
  initial?: Record<string, unknown>;
  /** Keeps unfinished answers for a later visit; only the live page passes it. */
  saved?: SavedAnswers;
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
  /** The question, ending or welcome page (WELCOME_ID) selected in the builder, brought into view. */
  selected: string | null;
  onSelect: (id: string) => void;
  onQuestion: (id: string, patch: { label?: string; help?: string }) => void;
  onEnding: (id: string, patch: { title?: string; body?: string }) => void;
  onWelcome: (patch: { title?: string; body?: string }) => void;
  /** Controls for the selected page's logo and picture. */
  tools?: PageTools;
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
  codes,
  beforeSubmit,
  initial,
  saved,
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
  const [back, setBack] = useState(false);
  const [started, setStarted] = useState(!def.welcome);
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

  const keep = useSavedAnswers(
    saved,
    def,
    { raw, page: index, sent: status === "sent" },
    (kept) => {
      // What they typed counts for more than what the link filled in.
      setRaw((r) => ({ ...r, ...kept.answers }));
      setPage(kept.page);
      setStarted(true);
    },
  );
  const email = useEmailStep(editing ? undefined : codes);
  const welcome = editing ? selected === WELCOME_ID : !started;
  useLetterKeys(formRef, !editing && status === "filling" && !welcome);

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
    status === "filling" && !welcome ? (current?.questions.map((q) => q.id).join(" ") ?? "") : "";
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the questions shown change
  useEffect(() => {
    if (onScreen) reportQuestions("seen", onScreen.split(" "));
  }, [onScreen]);

  // After Start, Next or Back, put focus on the new page's first control (not on first render).
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the page changes
  useEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    pageRef.current?.querySelector<HTMLElement>(FOCUSABLE)?.focus();
  }, [index, started]);

  const setAnswer = (id: string, value: unknown) => {
    keep.touch();
    setRaw((r) => ({ ...r, [id]: value }));
    if (report && !reported.current.start) {
      reported.current.start = true;
      report({ kind: "start" });
    }
    // A fixed answer clears its message; new messages wait for Next or Submit.
    setErrors(({ [id]: _, ...rest }) => rest);
    const q = current?.questions.find((x) => x.id === id);
    // "Other" still waits for its words.
    const other = typeof value === "string" && otherText(value) !== null;
    const oneTap =
      q && !other && (ONE_TAP.has(q.type) || (q.type === "picture_choice" && !q.multiple));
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
    keep.seen();
    setErrors({});
    setBack(to < index);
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

  const unconfirmed = (q: Question) => email.needsCode(q, raw);
  // Answers a question has yet to keep, such as a signature just drawn. Next keeps them, then
  // runs again: this render's answers are without them. Google's answer goes on the same way.
  const unsaved = useRef(new Map<string, () => Promise<boolean>>());
  const goOn = useRef<"go" | "unless-last" | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs once the answers kept are in
  useEffect(() => {
    if (!goOn.current || status !== "filling") return;
    const stay = goOn.current === "unless-last" && last;
    goOn.current = null;
    if (!stay) formRef.current?.requestSubmit();
  }, [status, raw]);
  const next = async (e: FormEvent) => {
    e.preventDefault();
    if (status !== "filling") return;
    const keeps = (current?.questions ?? []).flatMap((q) => unsaved.current.get(q.id) ?? []);
    if (keeps.length > 0) {
      setStatus("sending");
      const kept = await Promise.all(keeps.map((save) => save()));
      goOn.current = kept.every(Boolean) ? "go" : null;
      return setStatus("filling");
    }
    const problems = pageProblems(current, raw);
    if (Object.keys(problems).length > 0) return showProblems(problems);
    const asked = current?.questions ?? [];
    let proofs = email.proofs();
    if (email.holds(asked, raw)) {
      setStatus("sending");
      setFailure("");
      const step = await email.run(asked, raw);
      setStatus("filling");
      if (!("confirmed" in step)) {
        if (Object.keys(step.problems).length > 0) showProblems(step.problems);
        return;
      }
      proofs = email.proofs(step.confirmed);
    }
    if (settings.theme.sound) click();
    reportQuestions("passed", current?.questions.map((q) => q.id) ?? []);
    if (!last) return go(index + 1);
    if (jsonBytes(route.answers) > FORM_LIMITS.answerBytes)
      return setFailure("Your answers are too long to send. Shorten one and try again.");
    // An email on an earlier page still without its code, as after a reload.
    const early = pages.findIndex((p) => p !== current && p.questions.some(unconfirmed));
    const missed = pages[early]?.questions.find(unconfirmed);
    if (missed) {
      go(early);
      return setErrors({ [missed.id]: UNCONFIRMED_MESSAGE });
    }
    setStatus("sending");
    setFailure("");
    const result: SubmitResult = await onSubmit({
      answers: route.answers,
      hidden: route.hidden,
      confirmed: proofs,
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
      email.forget(Object.keys(result.problems));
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

  const several = (current?.questions.length ?? 0) > 1;
  const emailStep = (q: Question) => {
    const fix = email.suggestion(q, raw);
    const to = email.waiting(q, raw);
    return (
      <>
        {email.byGoogle(q) && !to ? <EmailHint proved={email.proved(q, raw)} /> : null}
        {fix && !to ? (
          <EmailTypo
            email={fix}
            onFix={() =>
              setAnswer(q.id, q.type === "contact" ? { ...Object(raw[q.id]), email: fix } : fix)
            }
          />
        ) : null}
        {to ? (
          <EmailCode
            key={to}
            email={to}
            code={email.code}
            problem={email.problem}
            note={codes?.note}
            onCode={email.setCode}
            onAgain={() => email.again(q.id, to)}
          />
        ) : null}
        {several ? googleStep(q) : null}
      </>
    );
  };
  // On a page of its own it stands below OK and goes on by itself, but never submits.
  const googleStep = (q: Question | undefined) =>
    q && !editing && email.byGoogle(q) ? (
      <EmailGoogle
        onPress={async () => {
          const result = await email.google(q.id);
          if (!("email" in result)) {
            if (result.message) setErrors({ [q.id]: result.message });
            return;
          }
          goOn.current = several ? null : "unless-last";
          setAnswer(q.id, result.email);
        }}
      />
    ) : null;
  const coded = current?.questions.some((q) => email.waiting(q, raw) !== null) ?? false;

  const text = (t: string) => (editing ? t : recall(t, def, route));
  if (welcome && def.welcome) {
    return (
      <ThemeProvider value={theme}>
        <WelcomeScreen
          style={theme}
          logo={logo}
          welcome={def.welcome}
          title={text(def.welcome.title)}
          body={text(def.welcome.body ?? "")}
          theme={settings.theme}
          tools={editing?.tools}
          imageUrl={imageUrl}
          badge={settings.badge}
          badgeHref={badgeHref}
          privacyUrl={settings.privacyUrl}
          onStart={() => {
            const first = def.questions[0];
            if (editing) return first && editing.onSelect(first.id);
            if (settings.theme.sound) click();
            moved.current = true;
            setStarted(true);
          }}
          onEdit={editing?.onWelcome}
        />
      </ThemeProvider>
    );
  }
  if (status === "sent" || selectedEnding) {
    const ending = selectedEnding ?? def.endings?.find((x) => x.id === route.ending);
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
          theme={settings.theme}
          tools={editing?.tools}
          imageUrl={imageUrl}
          shareUrl={shareUrl}
          shareText={settings.preview?.title}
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
  // A page of one question already says what is wrong under it; screen readers still hear this.
  const only = current?.questions.length === 1 ? current.questions[0] : undefined;
  const saidAbove = !failure && errorCount === 1 && only !== undefined && only.id in errors;
  // A one-question page may name its own button (steps); otherwise Next or Submit.
  const label =
    def.layout === "steps" && current?.questions.length === 1 ? current.questions[0]?.button : "";
  const arrows = paged && settings.arrows && pages.length > 1 && !skipped;
  // One question a page: its picture is laid out on the page. Otherwise each sits above its own.
  const alone = def.layout === "steps" ? current?.questions[0] : undefined;
  const picture = alone && pictureOf(alone);
  const address = (p: typeof picture) => (p && imageUrl ? imageUrl(p.imageId) : null);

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
        {...stageLook(settings.theme)}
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
        <PageFrame
          picture={picture}
          src={address(picture)}
          logo={logo}
          theme={settings.theme}
          imageUrl={imageUrl}
          tools={editing?.tools}
        >
          <div className="flex flex-1 px-6 py-10 @xl:px-16 @xl:py-14">
            <div
              key={index}
              ref={pageRef}
              className={cn(column, "grid gap-10", pageMotion(settings.theme, back))}
            >
              {skipped ? (
                <p className="rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground @xl:ml-[2.875rem]">
                  The answers so far skip this question. Visitors see it only on a path that reaches
                  it.
                </p>
              ) : null}
              {keep.found ? (
                <p
                  role="status"
                  className={cn("flex flex-wrap gap-x-2 text-sm text-muted-foreground", indent)}
                >
                  Your answers from last time are still here.
                  <button
                    type="button"
                    onClick={() => {
                      keep.forget();
                      setRaw(initial ?? {});
                      go(0);
                    }}
                    className="rounded-sm font-medium text-foreground underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    Start over
                  </button>
                </p>
              ) : null}
              {section ? (
                <header className={cn("grid gap-2 centred:text-center", indent)}>
                  <h2
                    className={cn(
                      heading,
                      "text-[calc(1.375rem*var(--text-scale,1))] font-semibold tracking-[-0.015em] @xl:text-[calc(1.75rem*var(--text-scale,1))]",
                    )}
                  >
                    {section.title}
                  </h2>
                  {section.description ? (
                    <p className="whitespace-pre-line text-muted-foreground">
                      {section.description}
                    </p>
                  ) : null}
                </header>
              ) : null}
              {(current?.questions ?? []).map((q) => {
                const own = alone ? undefined : pictureOf(q);
                const src = address(own);
                return (
                  <div key={q.id} className="min-w-0">
                    {own && src ? (
                      <QuestionPicture
                        picture={own}
                        src={src}
                        tools={editing?.selected === q.id ? editing.tools?.picture : undefined}
                      />
                    ) : null}
                    <QuestionField
                      // The builder shows the choices in the order of its own list.
                      question={editing && "shuffle" in q ? { ...q, shuffle: undefined } : q}
                      number={def.questions.indexOf(q) + 1}
                      label={text(q.label)}
                      help={q.help === undefined ? undefined : text(q.help)}
                      error={errors[q.id]}
                      after={editing ? undefined : emailStep(q)}
                      value={raw[q.id]}
                      onChange={(v) => setAnswer(q.id, v)}
                      upload={upload}
                      imageUrl={imageUrl}
                      onUnsaved={(save) => {
                        if (save) unsaved.current.set(q.id, save);
                        else unsaved.current.delete(q.id);
                      }}
                      editing={
                        editing && {
                          selected: several && editing.selected === q.id,
                          onSelect: () => editing.onSelect(q.id),
                          onEdit: (patch) => editing.onQuestion(q.id, patch),
                        }
                      }
                    />
                  </div>
                );
              })}
              {(last || current?.questions.some(unconfirmed)) && beforeSubmit ? (
                <div className={indent}>{beforeSubmit}</div>
              ) : null}
              <div className={cn("-mt-4 grid gap-3", indent)}>
                <p
                  role="alert"
                  className={cn(
                    "text-sm font-medium text-destructive empty:hidden centred:text-center",
                    saidAbove && "sr-only",
                  )}
                >
                  {failure ||
                    (errorCount > 0
                      ? `${errorCount === 1 ? "One answer needs" : `${errorCount} answers need`} attention.`
                      : "")}
                </p>
                <div className="flex items-center gap-3 centred:justify-center">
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
                    className={cn(
                      "h-11 flex-1 gap-2 rounded-lg px-[18px] text-[0.9375rem] font-semibold @xl:h-10",
                      !settings.theme.buttonWide && "@xl:flex-none",
                      buttonLook(settings.theme),
                    )}
                  >
                    {status === "sending"
                      ? coded
                        ? "Checking…"
                        : "Sending…"
                      : label || (last ? "Submit" : "OK")}
                    {status !== "sending" && !last ? (
                      <CheckIcon aria-hidden className="size-4" strokeWidth={2.4} />
                    ) : null}
                  </Button>
                  {paged && !last && !settings.theme.buttonWide ? (
                    <span className="hidden text-xs text-muted-foreground @xl:inline">
                      press <b className="font-semibold">Enter ↵</b>
                    </span>
                  ) : null}
                </div>
                {several ? null : googleStep(current?.questions[0])}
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
        </PageFrame>
      </form>
    </ThemeProvider>
  );
}
