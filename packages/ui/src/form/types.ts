// Shared types for the public form renderer. Type imports only from @papertwig/core's root:
// its runtime builds Zod schemas, which must not reach the browser (form-imports.test.ts).
import type { Question } from "@papertwig/core";

export type UploadResult = { ok: true; id: string } | { ok: false; message: string };
/** Stores one file (or a drawn signature) and returns its upload id. Wired in slice 6. */
export type Upload = (questionId: string, file: File) => Promise<UploadResult>;

export type SubmitResult =
  | { ok: true }
  | { ok: false; message: string; problems?: Record<string, string> };
/** Sends a response. Wired in slice 7; the server checks it again with checkSubmission. */
export type Submit = (response: {
  answers: Record<string, unknown>;
  hidden: Record<string, string>;
  /** Email questions confirmed with a code: question id to the code's id (EmailCodes). */
  confirmed: Record<string, string>;
}) => Promise<SubmitResult>;

/** Proves a visitor's email, by a code or by Google; the live page's routes do both. */
export type EmailCodes = {
  send: (
    questionId: string,
    email: string,
  ) => Promise<{ ok: true; id: string } | { ok: false; message: string }>;
  check: (id: string, code: string) => Promise<{ ok: true } | { ok: false; message: string }>;
  /** Has Google say which address is theirs; the message is empty when they just closed it. */
  google: (
    questionId: string,
  ) => Promise<{ ok: true; id: string; email: string } | { ok: false; message: string }>;
  /** Shown instead of "send a new code": the preview, which sends nothing. */
  note?: string;
};

/** Unfinished answers kept in the visitor's browser: where they were, and what they typed. */
export type SavedAnswers = {
  load: () => { answers: Record<string, unknown>; page: number } | null;
  save: (kept: { answers: Record<string, unknown>; page: number }) => void;
  clear: () => void;
};

/**
 * What the live page reports for form analytics (Phase 5 slice 7): the first answer, and
 * questions on screen or got past with Next or Submit. Each is reported once per page load.
 */
export type FormProgress = { kind: "start" } | { kind: "seen" | "passed"; questions: string[] };

export type QuestionProps<T extends Question["type"] = Question["type"]> = {
  question: Extract<Question, { type: T }>;
  value: unknown;
  onChange: (value: unknown) => void;
  /** Id for the control a <label> points at (single-control questions). */
  inputId: string;
  /** Id of the question's label, for controls and groups named by it. */
  labelId: string;
  /** Ids of the help text and error message, for aria-describedby. */
  describedBy: string | undefined;
  invalid: boolean;
  upload?: Upload;
  imageUrl?: (imageId: string) => string;
  /**
   * An answer not kept yet, as a signature just drawn: `save` keeps it, before the page is left,
   * and says whether it could. Null when there is nothing left to keep.
   */
  onUnsaved?: (save: (() => Promise<boolean>) | null) => void;
};
