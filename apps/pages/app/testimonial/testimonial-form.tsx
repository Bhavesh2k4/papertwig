"use client";

import {
  AVATAR_MAX_BYTES,
  AVATAR_TYPES,
  TESTIMONIAL_ERRORS,
  type TestimonialProblems,
} from "@papertwig/core/testimonial";
import {
  COLLECT_FIELD_LIMITS,
  type CollectPage,
  collectConsent,
  collectLook,
} from "@papertwig/core/testimonial-collect";
import { CollectEmail, type PageCodes } from "@papertwig/ui/collect-email";
import { CollectFields, CollectPaper, CollectSend, CollectWords } from "@papertwig/ui/collect-page";
import { type ReactNode, useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { codeCalls } from "@/lib/code-calls.ts";
import { tokenWait } from "../[formSlug]/token-wait";
import { Turnstile, TurnstileFrame } from "../[formSlug]/turnstile";

// The testimonial collection form (Phase 8 slice 1), in its owner's words and theme (Phase 10;
// drawn by packages/ui collect-page.tsx, as the dashboard's preview is). Posts multipart form data to
// /testimonial/submit (lib/testimonial-submit.ts), the avatar with it; the server decides
// the avatar's type from its bytes and removes its metadata, so the checks here only save
// a wasted upload and the human check's token. A key made once per page load means a retry is stored once.

const NOT_SENT = "Your testimonial could not be sent. Check your connection and try again.";
const WAIT = "Please wait for the check above to finish, then send again.";
/** How long a send waits for the check, which may ask the visitor to tick a box. */
const WAIT_MS = 30_000;
const CHECK = "Please check the highlighted fields.";

/** An invited customer, by the link in their email: it proves the address is theirs. */
export type Invited = { id: string; token: string; email: string };

type Reply = { ok?: unknown; message?: unknown; problems?: unknown };

export function TestimonialForm({
  projectName,
  page,
  logo,
  badge,
  asksEmail,
  invite,
  turnstileSiteKey,
  turnstileFrame,
}: {
  projectName: string;
  page: CollectPage;
  logo: string | null;
  badge: ReactNode;
  /** The project can check who paid, so the page asks for the email they paid with. */
  asksEmail: boolean;
  invite: Invited | null;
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
  const [message, setMessage] = useState<string | null>(null);
  const [problems, setProblems] = useState<TestimonialProblems>({});
  const [submitKey] = useState(() => crypto.randomUUID());
  const [check] = useState(tokenWait);
  const resetCheck = useRef<() => void>(() => {});
  const onReset = useCallback((reset: () => void) => {
    resetCheck.current = reset;
  }, []);
  const id = useId();
  const codes = useMemo<PageCodes>(() => {
    const calls = codeCalls({
      send: "/testimonial/code",
      check: "/testimonial/code/check",
      google: "/testimonial/google",
      token: () => check.get(WAIT_MS),
      onUsed: () => resetCheck.current(),
    });
    return {
      send: (email) => calls.send({ email }),
      check: (codeId, code) => calls.check({ id: codeId, code }),
      google: () => calls.google({}),
    };
  }, [check]);

  const look = collectLook(page.theme);
  const paper = { look, logo, badge, className: "flex-1" };

  if (sent) {
    return (
      <CollectPaper {...paper} middle>
        <div role="status">
          <CollectWords title={page.thanksTitle} text={page.thanks} />
        </div>
      </CollectPaper>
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
    if (form.get("emailUnproved")) local.email = TESTIMONIAL_ERRORS.emailCode;
    form.delete("emailUnproved");
    if (invite) {
      form.set("invite", invite.id);
      form.set("inviteToken", invite.token);
    }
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
    setSending(true);
    setMessage(null);
    setProblems({});
    const token = await check.get(WAIT_MS);
    if (!token) {
      setSending(false);
      setMessage(WAIT);
      return;
    }
    form.set("submitKey", submitKey);
    form.set("turnstileToken", token);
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

  return (
    <CollectPaper {...paper}>
      <CollectWords title={page.title} text={page.intro} />
      <form
        onSubmit={submit}
        noValidate
        aria-label="Your testimonial"
        className="grid w-full gap-7"
        data-testid="testimonial-form"
      >
        <CollectFields
          id={id}
          asks={page.asks}
          consent={collectConsent(projectName, page.asks)}
          limits={COLLECT_FIELD_LIMITS}
          problems={problems}
          email={
            asksEmail ? (
              <CollectEmail
                id={id}
                project={projectName}
                problem={problems.email}
                codes={codes}
                invited={invite?.email}
              />
            ) : null
          }
        />
        {/* The honeypot: off screen, out of the tab order and hidden from assistive
            technology, so only bots fill it. */}
        <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
          <label>
            Leave this empty
            <input name="website" type="text" tabIndex={-1} autoComplete="off" />
          </label>
        </div>
        {turnstileFrame ? (
          <TurnstileFrame src={turnstileFrame} onToken={check.set} onReset={onReset} />
        ) : (
          <Turnstile siteKey={turnstileSiteKey} onToken={check.set} onReset={onReset} />
        )}
        {message ? (
          <p role="alert" className="text-sm font-medium text-destructive">
            {message}
          </p>
        ) : null}
        <CollectSend look={look} type="submit" disabled={!ready || sending}>
          {sending ? "Sending…" : "Send testimonial"}
        </CollectSend>
      </form>
    </CollectPaper>
  );
}

function isProblems(value: unknown): value is TestimonialProblems {
  return (
    typeof value === "object" &&
    value !== null &&
    Object.values(value).every((v) => typeof v === "string")
  );
}
