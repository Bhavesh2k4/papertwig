"use client";

import {
  AVATAR_MAX_BYTES,
  AVATAR_TYPES,
  TESTIMONIAL_ERRORS,
  TESTIMONIAL_NAME_MAX,
  TESTIMONIAL_ROLE_MAX,
  TESTIMONIAL_TEXT_MAX,
  type TestimonialProblems,
} from "@papertwig/core/testimonial";
import { Button } from "@papertwig/ui/components/button";
import { Input } from "@papertwig/ui/components/input";
import { Label } from "@papertwig/ui/components/label";
import { Textarea } from "@papertwig/ui/components/textarea";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Turnstile, TurnstileFrame } from "../[formSlug]/turnstile";

// The testimonial collection form (Phase 8 slice 1). Posts multipart form data to
// /testimonial/submit (lib/testimonial-submit.ts), the avatar with it; the server decides
// the avatar's type from its bytes and removes its metadata, so the checks here only save
// a wasted upload and the human check's token. A key made once per page load means a retry is stored once.

const NOT_SENT = "Your testimonial could not be sent. Check your connection and try again.";
const WAIT = "Please wait for the check above to finish, then send again.";
const CHECK = "Please check the highlighted fields.";

type Field = keyof TestimonialProblems;
type Reply = { ok?: unknown; message?: unknown; problems?: unknown };

const star =
  "flex size-11 cursor-pointer items-center justify-center rounded-full border-2 border-input bg-card peer-checked:border-foreground peer-focus-visible:ring-3 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-background peer-aria-invalid:border-destructive";

export function TestimonialForm({
  projectName,
  turnstileSiteKey,
  turnstileFrame,
}: {
  projectName: string;
  turnstileSiteKey: string;
  /** On a custom domain: the challenge frame on the project's pages host (lib/challenge.ts). */
  turnstileFrame?: string | undefined;
}) {
  // Off until the script runs, as in FormRenderer: a click before that would send the form the
  // browser's way, which loses the testimonial and puts it in the address.
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [rating, setRating] = useState<number | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [problems, setProblems] = useState<TestimonialProblems>({});
  const [submitKey] = useState(() => crypto.randomUUID());
  const token = useRef<string | null>(null);
  const resetCheck = useRef<() => void>(() => {});
  const onToken = useCallback((t: string | null) => {
    token.current = t;
  }, []);
  const onReset = useCallback((reset: () => void) => {
    resetCheck.current = reset;
  }, []);
  const id = useId();

  if (sent) {
    return (
      <div role="status" className="grid gap-2 rounded-xl border border-border bg-card p-4 sm:p-6">
        <p className="font-medium">Thank you! Your testimonial is in.</p>
        <p className="text-sm text-muted-foreground">
          The {projectName} team will read it before it is shown anywhere.
        </p>
      </div>
    );
  }

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (sending) return;
    const form = new FormData(e.currentTarget);
    // Checked here too, before the human check's one-use token is spent; the server checks
    // them again whatever is sent.
    const local: TestimonialProblems = {};
    if (form.get("consent") !== "yes") local.consent = TESTIMONIAL_ERRORS.consent;
    const file = form.get("avatar");
    if (file instanceof File && file.size > 0) {
      if (file.size > AVATAR_MAX_BYTES) local.avatar = TESTIMONIAL_ERRORS.avatarSize;
      else if (!(AVATAR_TYPES as readonly string[]).includes(file.type)) {
        local.avatar = TESTIMONIAL_ERRORS.avatarType;
      }
    }
    if (Object.keys(local).length > 0) {
      setProblems(local);
      setMessage(CHECK);
      return;
    }
    if (!token.current) {
      setMessage(WAIT);
      return;
    }
    form.set("submitKey", submitKey);
    form.set("turnstileToken", token.current);
    setSending(true);
    setMessage(null);
    let body: Reply | null = null;
    try {
      const res = await fetch("/testimonial/submit", { method: "POST", body: form });
      body = (await res.json().catch(() => null)) as Reply | null;
    } catch {
      body = null;
    }
    setSending(false);
    if (body?.ok === true) {
      setSent(true);
      return;
    }
    // A token works once: get a fresh one before the visitor tries again.
    resetCheck.current();
    setMessage(typeof body?.message === "string" ? body.message : NOT_SENT);
    setProblems(isProblems(body?.problems) ? body.problems : {});
  };

  const fieldId = (f: Field) => `${id}-${f}`;
  const error = (f: Field) =>
    problems[f] ? (
      <p id={`${fieldId(f)}-error`} className="text-sm font-medium text-destructive">
        {problems[f]}
      </p>
    ) : null;
  const invalid = (f: Field) =>
    problems[f] ? { "aria-invalid": true, "aria-describedby": `${fieldId(f)}-error` } : {};
  const optional = <span className="font-normal text-muted-foreground">(optional)</span>;

  return (
    <form
      onSubmit={submit}
      noValidate
      aria-label="Your testimonial"
      className="grid gap-5 rounded-xl border border-border bg-card p-4 sm:p-6"
      data-testid="testimonial-form"
    >
      <fieldset className="grid gap-2">
        <legend className="mb-2 text-sm font-medium">Your rating</legend>
        <div className="flex flex-wrap gap-2">
          {[1, 2, 3, 4, 5].map((n) => (
            <label key={n} className="relative">
              <input
                type="radio"
                name="rating"
                value={n}
                checked={rating === n}
                onChange={() => setRating(n)}
                aria-label={`${n} of 5 stars`}
                className="peer absolute inset-0 size-full cursor-pointer opacity-0"
                {...invalid("rating")}
              />
              <span aria-hidden className={star}>
                <Star filled={rating !== null && n <= rating} />
              </span>
            </label>
          ))}
        </div>
        {error("rating")}
      </fieldset>
      <div className="grid gap-2">
        <Label htmlFor={fieldId("text")}>Your testimonial</Label>
        <Textarea
          id={fieldId("text")}
          name="text"
          required
          rows={5}
          maxLength={TESTIMONIAL_TEXT_MAX}
          {...invalid("text")}
        />
        {error("text")}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid content-start gap-2">
          <Label htmlFor={fieldId("name")}>Your name</Label>
          <Input
            id={fieldId("name")}
            name="name"
            required
            maxLength={TESTIMONIAL_NAME_MAX}
            autoComplete="name"
            {...invalid("name")}
          />
          {error("name")}
        </div>
        <div className="grid content-start gap-2">
          <Label htmlFor={fieldId("role")}>Role or company {optional}</Label>
          <Input
            id={fieldId("role")}
            name="role"
            maxLength={TESTIMONIAL_ROLE_MAX}
            autoComplete="organization-title"
            {...invalid("role")}
          />
          {error("role")}
        </div>
      </div>
      <div className="grid gap-2">
        <Label htmlFor={fieldId("avatar")}>Your photo {optional}</Label>
        <Input
          id={fieldId("avatar")}
          name="avatar"
          type="file"
          accept={AVATAR_TYPES.join(",")}
          className="h-auto py-2"
          aria-describedby={
            problems.avatar ? `${fieldId("avatar")}-error` : `${fieldId("avatar")}-hint`
          }
          aria-invalid={problems.avatar ? true : undefined}
        />
        <p id={`${fieldId("avatar")}-hint`} className="text-xs text-muted-foreground">
          PNG, JPEG or WebP, up to 1 MB. Its location and camera details are removed.
        </p>
        {error("avatar")}
      </div>
      <div className="grid gap-2">
        <Label htmlFor={fieldId("video")}>Video link {optional}</Label>
        <Input
          id={fieldId("video")}
          name="video"
          inputMode="url"
          autoComplete="off"
          spellCheck={false}
          placeholder="https://youtu.be/…"
          aria-describedby={
            problems.video ? `${fieldId("video")}-error` : `${fieldId("video")}-hint`
          }
          aria-invalid={problems.video ? true : undefined}
        />
        <p id={`${fieldId("video")}-hint`} className="text-xs text-muted-foreground">
          A YouTube or Loom link to a video of you. It plays only when someone presses play.
        </p>
        {error("video")}
      </div>
      <div className="grid gap-2">
        <label className="flex items-start gap-3 text-sm">
          <input
            type="checkbox"
            name="consent"
            value="yes"
            required
            className="mt-0.5 size-5 shrink-0 accent-foreground focus-visible:ring-3 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:outline-none"
            {...invalid("consent")}
          />
          <span>
            I agree to {projectName} publishing my testimonial with my name, role, photo and video.
          </span>
        </label>
        {error("consent")}
      </div>
      {/* The honeypot: off screen, out of the tab order and hidden from assistive
          technology, so only bots fill it. */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
        <label>
          Leave this empty
          <input name="website" type="text" tabIndex={-1} autoComplete="off" />
        </label>
      </div>
      {turnstileFrame ? (
        <TurnstileFrame src={turnstileFrame} onToken={onToken} onReset={onReset} />
      ) : (
        <Turnstile siteKey={turnstileSiteKey} onToken={onToken} onReset={onReset} />
      )}
      {message ? (
        <p role="alert" className="text-sm font-medium text-destructive">
          {message}
        </p>
      ) : null}
      <Button type="submit" size="lg" className="justify-self-start" disabled={!ready || sending}>
        {sending ? "Sending…" : "Send testimonial"}
      </Button>
    </form>
  );
}

function isProblems(value: unknown): value is TestimonialProblems {
  return (
    typeof value === "object" &&
    value !== null &&
    Object.values(value).every((v) => typeof v === "string")
  );
}

/** Lucide's star outline (ISC), drawn here: the pages app has no icon library. */
function Star({ filled }: { filled: boolean }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="size-5"
      fill={filled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth="2"
      strokeLinejoin="round"
    >
      <path d="M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z" />
    </svg>
  );
}
